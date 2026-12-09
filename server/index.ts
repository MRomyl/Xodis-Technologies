import express, { type Request, type Response } from 'express'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import { randomBytes, createHash } from 'node:crypto'
import { hash, verify } from 'argon2'
import { z } from 'zod'
import Stripe from 'stripe'
import nodemailer from 'nodemailer'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type pg from 'pg'
import { pool, transaction } from './db.js'
import { categories, presets, stages, type Settings } from './catalog.js'
import { browseCatalog,browseInput,catalogFilterOptions,componentInput,parseImport,upsertComponent } from './inventory.js'
import { compatibility, quote } from './pricing.js'
import { budgetTiers,recommend,recommendationInput } from './recommendations.js'
import { sendDocument } from './documents.js'
import { configuredAdapters, recordObservation, refreshSupplier, startSupplierSync, syncSupplier } from './suppliers.js'

const app = express()
const port = Number(process.env.PORT ?? 3000)
const bindHost = process.env.BIND_HOST ?? '127.0.0.1'
const production = process.env.NODE_ENV === 'production'
const demo = process.env.DEMO_MODE !== 'false'
const portfolio=demo&&process.env.PORTFOLIO_DEMO==='true'
const adapters = configuredAdapters()
const origin = new URL(process.env.PUBLIC_URL ?? 'http://localhost:5173').origin
const localAdminLogin=portfolio&&['127.0.0.1','::1'].includes(bindHost)&&
  ['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname)
const stripeKey = process.env.STRIPE_SECRET_KEY
if (stripeKey && !stripeKey.startsWith('sk_test_')) throw Error('Stripe test credentials are required.')
const stripe = stripeKey ? new Stripe(stripeKey,{ timeout: 15000, maxNetworkRetries: 1 }) : undefined
const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
const smtp = process.env.SMTP_URL ? nodemailer.createTransport(process.env.SMTP_URL) : undefined
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex')
const fail = (status: number, message: string): never => { throw Object.assign(new Error(message),{ status }) }
const uuid = z.uuid()
const componentId = z.string().regex(/^[a-z0-9-]{1,80}$/)
const text = z.string().trim().min(1).max(160)
const cents = z.number().int().min(0).max(10000000)
const rate = z.number().int().min(0).max(10000)
const email = z.email().max(254).transform(value => value.toLowerCase())
const selection = z.array(z.object({ component_id: componentId, quantity: z.number().int().min(1).max(8) })).max(30)
  .refine(items => new Set(items.map(item => item.component_id)).size === items.length,'Duplicate component')
const quoteInput = z.object({ parts: selection, code: z.string().trim().max(32).optional() })
const credentials = z.object({ email, password: z.string().min(12).max(128) })
const httpsUrl = z.url().refine(value=>new URL(value).protocol==='https:')
const adminSettings = z.object({ markup_bps: rate, assembly: cents, assembly_cost:cents.optional(), shipping: cents, tax_bps: rate, minimum_margin_bps: rate, micro_center_location: z.string().trim().max(160) })
const offerInput = z.object({ component_id: componentId, supplier_id: componentId, sku: text, location: z.string().trim().max(160).default(''),
  price: cents, original_price: cents.nullable().default(null), shipping: cents.default(0), stock: z.number().int().min(0).max(100000),
  product_url: httpsUrl.nullable().default(null), ships:z.boolean().nullable().default(null) })
type Account = { id: string; email: string; role: 'customer'|'admin'|'demo-admin' }
const cookieToken = (req: Request) => /(?:^|;\s*)xodis_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1]
function canUseLocalAdmin(req:Request) {
  return localAdminLogin&&!req.headers['x-forwarded-for']&&!req.headers.forwarded&&
    ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress??'')
}
async function account(req: Request): Promise<Account | null> {
  const token = cookieToken(req)
  if (!token) return null
  const { rows } = await pool.query('SELECT a.id,a.email,a.role FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.expires_at>now() AND (a.username IS NULL OR $2)',[tokenHash(token),canUseLocalAdmin(req)])
  return rows[0] ?? null
}
async function user(req: Request, admin = false) {
  const current = await account(req) ?? fail(401,'Sign in first.')
  if(current.role==='demo-admin') fail(403,'The portfolio dashboard account is read only.')
  if (admin && current.role !== 'admin') fail(403,'Administrator access required.')
  return current
}
const cookieOptions = { httpOnly:true, sameSite:'lax' as const, secure:origin.startsWith('https:'), path:'/' }
async function login(req: Request, res: Response, current: Account) {
  const token = randomBytes(32).toString('hex')
  await transaction(async db => {
    const previous = cookieToken(req)
    if (previous) await db.query('DELETE FROM sessions WHERE token_hash=$1',[tokenHash(previous)])
    await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '7 days')",[tokenHash(token),current.id])
  })
  res.cookie('xodis_session',token,{ ...cookieOptions,maxAge:604800000 }).json(current)
}
async function audit(db: pg.Pool | pg.PoolClient, actor: string, action: string, record: string) {
  await db.query('INSERT INTO audit_log(actor,action,record) VALUES($1,$2,$3)',[actor,action,record])
}

async function catalogOffers(db:pg.Pool|pg.PoolClient,ids:string[]|null,includeStale=false) {
  return db.query(`SELECT o.*,s.name supplier,
    ((o.source='authorized' AND o.observed_at<now()-s.interval_minutes*interval '2 minutes') OR
      (o.source='manual' AND o.observed_at<now()-interval '7 days')) stale
    FROM catalog_offers o JOIN suppliers s ON s.id=o.supplier_id
    WHERE ($1::text[] IS NULL OR o.component_id=ANY($1)) AND ($2 OR o.source<>'demo')
      AND (o.supplier_id<>'micro-center' OR o.location=(SELECT micro_center_location FROM store_settings))
      AND ($3 OR ((o.source<>'authorized' OR o.observed_at>=now()-s.interval_minutes*interval '2 minutes')
      AND (o.source<>'manual' OR o.observed_at>=now()-interval '7 days')))`,[ids,demo,includeStale])
}
async function availableBundles(db:pg.Pool|pg.PoolClient) {
  const {rows}=await db.query(`SELECT * FROM supplier_bundles WHERE enabled AND stock>0 AND
    location=(SELECT micro_center_location FROM store_settings) AND observed_at>=now()-interval '24 hours'
      AND (SELECT COUNT(*) FROM components c WHERE c.enabled AND c.id IN (cpu_id,motherboard_id,ram_id))=3`)
  return rows
}

async function makeQuote(input: z.infer<typeof quoteInput>, db: pg.Pool | pg.PoolClient = pool) {
  const ids = input.parts.map(part=>part.component_id)
  const { rows: components } = await db.query('SELECT * FROM components WHERE id=ANY($1::text[])',[ids])
  if (components.length !== ids.length) fail(400,'A selected component is no longer in the catalog.')
  const {rows:offers}=await catalogOffers(db,ids)
  const {rows:[settings]}=await db.query('SELECT * FROM store_settings')
  const bundles=await availableBundles(db)
  const code = input.code?.toUpperCase()
  const discount = code ? (await db.query('SELECT bps FROM discounts WHERE code=$1 AND active',[code])).rows[0]?.bps : 0
  if (code && discount === undefined) fail(400,'Discount code is invalid or inactive.')
  const parts = input.parts.map(item=>({ ...components.find(part=>part.id===item.component_id),quantity:item.quantity }))
  return quote(parts,offers,settings,discount,bundles)
}

app.disable('x-powered-by')
if (production) app.set('trust proxy',1)
const httpsOrigin=origin.startsWith('https:')
app.use(helmet({
  strictTransportSecurity:httpsOrigin,
  contentSecurityPolicy:{directives:{
    imgSrc:["'self'",'https:','data:'],
    styleSrc:["'self'","'unsafe-inline'"],
    upgradeInsecureRequests:httpsOrigin?[]:null,
  }},
}))
app.get('/api/health', async (_req,res) => {
  await pool.query('SELECT 1')
  res.json({ status:'ok' })
})
app.post('/api/stripe/webhook',express.raw({ type:'application/json',limit:'256kb' }),async (req,res) => {
  if (!stripe || !webhookSecret) return res.sendStatus(503)
  let event: Stripe.Event
  try { event = stripe.webhooks.constructEvent(req.body,req.get('stripe-signature') ?? '',webhookSecret) }
  catch { return res.sendStatus(400) }
  if (event.livemode) return res.sendStatus(400)
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const session = event.data.object
    const id = uuid.safeParse(session.metadata?.orderId)
    if (session.payment_status === 'paid' && id.success) {
      await transaction(async db => {
        const inserted = await db.query('INSERT INTO stripe_events(id) VALUES($1) ON CONFLICT DO NOTHING RETURNING id',[event.id])
        if (!inserted.rowCount) return
        const { rows:[order] } = await db.query('SELECT o.*,a.email FROM orders o JOIN accounts a ON a.id=o.account_id WHERE o.id=$1 FOR UPDATE OF o',[id.data])
        if (!order || order.checkout_session !== session.id || order.quote.total !== session.amount_total || session.currency !== 'usd') fail(409,'Checkout reconciliation failed.')
        if (order.paid_at) return
        await db.query('UPDATE orders SET paid_at=now(),stage=1 WHERE id=$1',[id.data])
        await db.query('INSERT INTO order_events(order_id,stage) VALUES($1,1)',[id.data])
        await db.query('INSERT INTO mail_outbox(recipient,subject,body) VALUES($1,$2,$3)',[order.email,'Xodis test order confirmed','Payment confirmed for test order '+id.data+'.'])
      })
    }
  }
  res.sendStatus(200)
})
app.use('/api',(_req,res,next)=>{res.set('Cache-Control','no-store');next()})
app.use('/api',rateLimit({ windowMs:60000,limit:160 }),express.json({ limit:'128kb' }))
app.use('/api',(req,_res,next) => {
  if (!['GET','HEAD','OPTIONS'].includes(req.method)) {
    const requestOrigin = req.get('origin')
    if (requestOrigin && requestOrigin !== origin) fail(403,'Request origin is not allowed.')
    if (req.get('sec-fetch-site') === 'cross-site') fail(403,'Cross-site request rejected.')
  }
  next()
})
const authLimit = rateLimit({ windowMs:600000,limit:20,message:{ error:'Try again in a few minutes.' } })
app.get('/api/account',async (req,res)=>res.json(await account(req)))
app.post('/api/register',authLimit,async (req,res)=>{
  const input=credentials.parse(req.body)
  if(['portfolio-admin@example.invalid','local-admin@example.invalid'].includes(input.email)) fail(409,'This email is reserved.')
  const { rows:[current] } = await pool.query('INSERT INTO accounts(email,password_hash) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id,email,role',[input.email,await hash(input.password)])
  if (!current) fail(409,'This email is already registered.')
  await login(req,res,current)
})
const fallbackHash = hash(randomBytes(32))
app.post('/api/login',authLimit,async (req,res)=>{
  const input=z.object({email:z.string().trim().min(1).max(254).transform(value=>value.toLowerCase()),password:z.string().min(1).max(128)}).parse(req.body)
  const username=canUseLocalAdmin(req)&&/^[a-z0-9][a-z0-9_-]{2,31}$/.test(input.email)
  const accountQuery=username
    ?"SELECT * FROM accounts WHERE username=$1 AND role='admin'"
    :"SELECT * FROM accounts WHERE email=$1 AND username IS NULL"
  const { rows:[found] }=await pool.query(accountQuery,[input.email])
  if(!await verify(found?.password_hash??await fallbackHash,input.password)||!found||found.role==='demo-admin') {
    fail(401,'Check your sign-in details.')
  }
  await login(req,res,{ id:found.id,email:found.email,role:found.role })
})
app.post('/api/demo/login',authLimit,async(req,res)=>{
  if(!portfolio) fail(404,'Portfolio demonstration is disabled.')
  const email='portfolio-admin@example.invalid'
  const {rows:[current]}=await pool.query(`INSERT INTO accounts(email,password_hash,role) VALUES($1,$2,'demo-admin')
    ON CONFLICT(email) DO UPDATE SET email=excluded.email WHERE accounts.role='demo-admin' RETURNING id,email,role`,[email,await hash(randomBytes(32))])
  if(!current) fail(409,'The portfolio account could not be initialized.')
  await login(req,res,current)
})
app.get('/api/demo/dashboard',async(req,res)=>{
  if(!portfolio||(await account(req))?.role!=='demo-admin') fail(403,'Portfolio demo sign-in required.')
  const {rows}=await pool.query('SELECT category,COUNT(*)::int total FROM components WHERE enabled GROUP BY category ORDER BY category')
  res.json({catalog:rows,example:{revenue:150000,procurement:99000,assembly:7000,otherCosts:9000,profit:35000},
    ticket:{status:'confirmed',description:'Example repair ticket: intermittent system shutdowns.'}})
})
app.post('/api/logout',async (req,res)=>{
  const token=cookieToken(req)
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash=$1',[tokenHash(token)])
  res.clearCookie('xodis_session',cookieOptions).json(null)
})
app.get('/api/catalog',async (req,res)=>{
  const ids=z.string().max(6000).optional().parse(req.query.ids)?.split(',').filter(Boolean).map(id=>componentId.parse(id))??[]
  const bundles=await availableBundles(pool)
  const allIds=[...new Set([...ids,...presets.flatMap(preset=>preset.ids),...bundles.flatMap(bundle=>[bundle.cpu_id,bundle.motherboard_id,bundle.ram_id])])]
  const { rows:components }=await pool.query('SELECT * FROM components WHERE id=ANY($1::text[]) ORDER BY category,name',[allIds])
  const {rows:suppliers}=await pool.query("SELECT id,name FROM suppliers WHERE ($1 OR id<>'demo') ORDER BY name",[demo])
  res.json({components,suppliers,bundles,categories,presets:presets.filter(preset=>preset.ids.every(id=>components.some(part=>part.id===id&&part.enabled))),demo,portfolio,localAdminLogin,
    checkoutEnabled:Boolean(stripe && webhookSecret && demo),stages })
})
const catalogCache=new Map<string,{expires:number;result:Awaited<ReturnType<typeof browseCatalog>>}>()
app.get('/api/catalog/filter-options',async(req,res)=>{
  const category=componentInput.shape.category.optional().parse(req.query.category)
  res.set('Cache-Control','public, max-age=30').json(await catalogFilterOptions({category}))
})
app.post('/api/catalog/filter-options',async(req,res)=>{
  const input=browseInput.parse(req.body)
  res.json(await catalogFilterOptions(input))
})
app.post('/api/catalog/search',async (req,res)=>{
  const input=browseInput.parse(req.body)
  const key=JSON.stringify(input),cached=catalogCache.get(key)
  if(cached&&cached.expires>Date.now()) return res.json(cached.result)
  const result=await browseCatalog(input,demo)
  if(catalogCache.size>=150) catalogCache.delete(catalogCache.keys().next().value!)
  catalogCache.set(key,{expires:Date.now()+10000,result})
  res.json(result)
})
app.get('/api/products/:id',async(req,res)=>{
  const id=componentId.parse(req.params.id)
  const [{rows:[part]},{rows:offers}]=await Promise.all([
    pool.query('SELECT id,category,name,manufacturer,model,sku,specs,description,warranty,image_url,image_credit,source_url,source_name,released_on FROM components WHERE enabled AND id=$1',[id]),
    catalogOffers(pool,[id],true),
  ])
  if(!part) fail(404,'Product not found.')
  res.json({part,offers})
})
app.post('/api/recommendations',rateLimit({windowMs:60000,limit:25,message:{error:'Try recommendations again in a minute.'}}),async(req,res)=>{
  const input=recommendationInput.parse(req.body)
  const [{rows:offers},{rows:[settings]},bundles]=await Promise.all([
    catalogOffers(pool,null),pool.query('SELECT * FROM store_settings'),availableBundles(pool),
  ])
  const ids=[...new Set([...offers.map(offer=>offer.component_id),...bundles.flatMap(bundle=>[bundle.cpu_id,bundle.motherboard_id,bundle.ram_id])])]
  const {rows:components}=await pool.query('SELECT * FROM components WHERE enabled AND id=ANY($1::text[])',[ids])
  const inventory=components.map(part=>({...part,quantity:1}))
  const options=Object.fromEntries(budgetTiers.map(budget=>[budget,recommend(inventory,offers,settings,bundles,{...input,budget}).recommendation]))
  res.json({ ...recommend(inventory,offers,settings,bundles,input),tiers:options })
})
app.post('/api/quote/document',async(req,res)=>{
  sendDocument(res,'Quote',await makeQuote(quoteInput.parse(req.body)),'Generated '+new Date().toISOString().slice(0,10))
})
app.post('/api/quote',async (req,res)=>{
  const { profit,procurement,fee,assemblyCost,lines,...publicQuote }=await makeQuote(quoteInput.parse(req.body))
  res.json({ ...publicQuote,lines:lines.map(({cost,...line})=>line) })
})
app.get('/api/builds',async (req,res)=>{
  const current=await user(req)
  res.json((await pool.query('SELECT id,name,shared,updated_at FROM builds WHERE account_id=$1 ORDER BY updated_at DESC',[current.id])).rows)
})
app.get('/api/builds/:id',async (req,res)=>{
  const current=await account(req)
  const id=uuid.parse(req.params.id)
  const { rows:[build] }=await pool.query('SELECT id,name,shared FROM builds WHERE id=$1 AND (shared OR account_id=$2)',[id,current?.id ?? null])
  if (!build) fail(404,'Build not found.')
  const { rows:parts }=await pool.query('SELECT component_id,quantity FROM build_parts WHERE build_id=$1',[id])
  res.json({ ...build,parts })
})
app.post('/api/builds',async (req,res)=>{
  const current=await user(req)
  const input=z.object({ id:uuid.optional(),name:text,shared:z.boolean(),parts:selection.min(1) }).parse(req.body)
  const build=await transaction(async db=>{
    const { rows:[row] }= input.id
      ? await db.query('UPDATE builds SET name=$1,shared=$2,updated_at=now() WHERE id=$3 AND account_id=$4 RETURNING id,name,shared',[input.name,input.shared,input.id,current.id])
      : await db.query('INSERT INTO builds(account_id,name,shared) VALUES($1,$2,$3) RETURNING id,name,shared',[current.id,input.name,input.shared])
    if (!row) fail(404,'Build not found.')
    await db.query('DELETE FROM build_parts WHERE build_id=$1',[row.id])
    for (const part of input.parts) await db.query('INSERT INTO build_parts VALUES($1,$2,$3)',[row.id,part.component_id,part.quantity])
    return row
  })
  res.json(build)
})
app.post('/api/service',authLimit,async (req,res)=>{
  const input=z.object({ kind:z.enum(['repair','support']),email,message:z.string().trim().min(10).max(3000),preferred_at:z.iso.datetime().optional() }).parse(req.body)
  if (input.kind==='repair' && (!input.preferred_at || new Date(input.preferred_at).getTime()<=Date.now())) fail(400,'Choose a future appointment time.')
  const current=await account(req)
  if(current?.role==='demo-admin') fail(403,'The portfolio dashboard account is read only.')
  const request=await transaction(async db=>{
    const {rows:[ticket]}=await db.query('INSERT INTO service_requests(email,kind,message,preferred_at,account_id) VALUES($1,$2,$3,$4,$5) RETURNING id',
      [input.email,input.kind,input.message,input.kind==='repair'?input.preferred_at:null,current?.email===input.email?current.id:null])
    await db.query("INSERT INTO repair_events(ticket_id,status) VALUES($1,'new')",[ticket.id])
    return ticket
  })
  res.status(201).json(request)
})
app.post('/api/checkout',authLimit,async (req,res)=>{
  const current=await user(req)
  const client=stripe ?? fail(503,'Stripe test checkout is unavailable.')
  if (!demo || !webhookSecret) fail(503,'Test checkout requires demo mode and webhook configuration.')
  const input=quoteInput.extend({ requestId:uuid,expectedTotal:z.number().int().min(1).max(3000000000) }).parse(req.body)
  const order=await transaction(async db=>{
    for (const adapter of [...adapters].sort((a,b)=>a.supplierId.localeCompare(b.supplierId))) {
      await db.query('SELECT id FROM suppliers WHERE id=$1 FOR UPDATE',[adapter.supplierId])
      try { await refreshSupplier(db,adapter) }
      catch { fail(503,'An authorized supplier feed could not be verified. Try again after the feed is refreshed.') }
    }
    const updated=await makeQuote(input,db)
    if (updated.lines.some(line=>line.offer?.source==='authorized' && Date.now()-Date.parse(line.offer.observed_at)>300000)) {
      fail(409,'Supplier verification requires an observation less than five minutes old.')
    }
    if (updated.total!==input.expectedTotal) fail(409,'The total changed. Review the updated cart before checking out.')
    if (!updated.checkout) fail(409,'This configuration cannot be checked out. Review compatibility, stock and pricing.')
    const { rows:[existing] }=await db.query('SELECT * FROM orders WHERE account_id=$1 AND request_id=$2',[current.id,input.requestId])
    if (existing) {
      const previous=existing.quote.lines.map((line:{id:string;quantity:number})=>({component_id:line.id,quantity:line.quantity}))
      if (existing.paid_at || existing.quote.total!==updated.total || JSON.stringify(previous)!==JSON.stringify(input.parts)) fail(409,'This checkout has changed. Return to the cart and start a new checkout.')
      return existing
    }
    const { rows:[created] }=await db.query('INSERT INTO orders(account_id,request_id,quote) VALUES($1,$2,$3) RETURNING *',[current.id,input.requestId,JSON.stringify(updated)])
    await db.query('INSERT INTO order_events(order_id,stage) VALUES($1,0)',[created.id])
    return created
  })
  const session=order.checkout_session
    ? await client.checkout.sessions.retrieve(order.checkout_session)
    : await client.checkout.sessions.create({
        mode:'payment',customer_email:current.email,metadata:{ orderId:order.id },
        line_items:[{ quantity:1,price_data:{ currency:'usd',unit_amount:order.quote.total,product_data:{ name:'Xodis custom PC — test order' } } }],
        success_url:origin+'/account?checkout=success',cancel_url:origin+'/cart',
      },{ idempotencyKey:'checkout-'+order.id })
  if (session.status!=='open' || !session.url) fail(409,'This test checkout has closed.')
  await pool.query('UPDATE orders SET checkout_session=$1 WHERE id=$2 AND checkout_session IS NULL',[session.id,order.id])
  res.json({ url:session.url })
})
app.post('/api/checkout/simulate',authLimit,async(req,res)=>{
  if(!portfolio) fail(404,'Simulated checkout is disabled.')
  const current=await user(req)
  const input=quoteInput.extend({requestId:uuid,expectedTotal:z.number().int().positive()}).parse(req.body)
  const order=await transaction(async db=>{
    const snapshot=await makeQuote(input,db)
    if(!snapshot.checkout||snapshot.total!==input.expectedTotal) fail(409,'Review the updated price and compatibility before submitting.')
    const {rows:[created]}=await db.query(`INSERT INTO orders(account_id,request_id,quote,payment_mode,stage,paid_at)
      VALUES($1,$2,$3,'simulation',1,now()) ON CONFLICT(account_id,request_id) DO NOTHING RETURNING id`,
      [current.id,input.requestId,JSON.stringify(snapshot)])
    if(!created) {
      const {rows:[previous]}=await db.query('SELECT id,payment_mode,quote FROM orders WHERE account_id=$1 AND request_id=$2',[current.id,input.requestId])
      if(previous?.payment_mode!=='simulation'||previous.quote.total!==snapshot.total||
        JSON.stringify(previous.quote.lines.map((line:{id:string;quantity:number})=>[line.id,line.quantity]))!==
        JSON.stringify(snapshot.lines.map(line=>[line.id,line.quantity]))) fail(409,'This checkout request has already been used.')
      return previous
    }
    await db.query('INSERT INTO order_events(order_id,stage) VALUES($1,0),($1,1)',[created.id])
    return created
  })
  res.json({id:order.id})
})
app.get('/api/orders/:id/invoice',async(req,res)=>{
  const current=await user(req),id=uuid.parse(req.params.id)
  const {rows:[order]}=await pool.query('SELECT quote FROM orders WHERE id=$1 AND (account_id=$2 OR $3) AND paid_at IS NOT NULL',[id,current.id,current.role==='admin'])
  if(!order) fail(404,'Paid order not found.')
  sendDocument(res,'Invoice',order.quote,'Order '+id)
})
app.get('/api/service-history',async(req,res)=>{
  const current=await user(req)
  const [tickets,warranties]=await Promise.all([
    pool.query(`SELECT id,kind,message,status,created_at,(SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'status',e.status,'note',e.note,'created_at',e.created_at) ORDER BY e.id),'[]') FROM repair_events e WHERE e.ticket_id=t.id) events
      FROM service_requests t WHERE account_id=$1 ORDER BY created_at DESC LIMIT 100`,[current.id]),
    pool.query(`SELECT w.id,w.order_id,w.coverage,w.expires_on FROM warranties w JOIN orders o ON o.id=w.order_id
      WHERE o.account_id=$1 ORDER BY w.created_at DESC LIMIT 100`,[current.id]),
  ])
  res.json({tickets:tickets.rows,warranties:warranties.rows})
})
app.get('/api/orders',async (req,res)=>{
  const current=await user(req)
  res.json((await pool.query(`SELECT id,stage,quote->'total' total,created_at,paid_at,payment_mode,
    (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.stage) FROM order_events e WHERE e.order_id=orders.id) events
    FROM orders WHERE account_id=$1 ORDER BY created_at DESC`,[current.id])).rows)
})

app.use('/api/admin',async (req,_res,next)=>{ await user(req,true);next() })
app.get('/api/admin',async (_req,res)=>{
  const [orders,customers,services,suppliers,logs,analytics,settings,discounts]=await Promise.all([
    pool.query(`SELECT o.id,o.stage,o.created_at,o.paid_at,o.quote->'total' total,o.quote->'profit' profit,o.quote->'procurement' procurement,o.quote->'assemblyCost' assembly_cost,o.actual_procurement,o.actual_assembly,
      (o.quote->>'profit')::integer + COALESCE((o.quote->>'procurement')::integer-o.actual_procurement,0)
      + COALESCE(COALESCE((o.quote->>'assemblyCost')::integer,0)-o.actual_assembly,0) updated_profit,o.payment_mode,a.email,p.approved_at
      FROM orders o JOIN accounts a ON a.id=o.account_id LEFT JOIN purchase_reviews p ON p.order_id=o.id ORDER BY o.created_at DESC LIMIT 100`),
    pool.query("SELECT id,email,role,created_at FROM accounts ORDER BY created_at DESC LIMIT 100"),
    pool.query(`SELECT t.*,(SELECT COALESCE(jsonb_agg(jsonb_build_object('status',e.status,'note',e.note,'created_at',e.created_at) ORDER BY e.id),'[]')
      FROM repair_events e WHERE e.ticket_id=t.id) events
      FROM ((SELECT * FROM service_requests WHERE kind='repair' ORDER BY created_at DESC,id LIMIT 100)
        UNION ALL (SELECT * FROM service_requests WHERE kind='support' ORDER BY created_at DESC,id LIMIT 100)) t
      ORDER BY t.created_at DESC,t.id`),
    pool.query('SELECT * FROM suppliers ORDER BY name'),
    pool.query('SELECT * FROM audit_log ORDER BY id DESC LIMIT 100'),
    pool.query(`SELECT COALESCE(sum((quote->>'total')::integer),0)::text revenue,
      COALESCE(sum((quote->>'profit')::integer),0)::text profit,count(*)::integer paid_orders FROM orders WHERE paid_at IS NOT NULL`),
    pool.query('SELECT * FROM store_settings'),
    pool.query('SELECT * FROM discounts ORDER BY code'),
  ])
  res.json({ orders:orders.rows,customers:customers.rows,services:services.rows,suppliers:suppliers.rows,logs:logs.rows,
    analytics:analytics.rows[0],settings:settings.rows[0],discounts:discounts.rows })
})
app.put('/api/admin/settings',async (req,res)=>{
  const current=await user(req,true), input:Settings=adminSettings.parse(req.body)
  await transaction(async db=>{
    await db.query(`UPDATE store_settings SET markup_bps=$1,assembly=$2,shipping=$3,tax_bps=$4,minimum_margin_bps=$5,micro_center_location=$6,assembly_cost=COALESCE($7,assembly_cost)`,
      [input.markup_bps,input.assembly,input.shipping,input.tax_bps,input.minimum_margin_bps,input.micro_center_location,input.assembly_cost??null])
    await audit(db,current.id,'settings.updated','store')
  })
  catalogCache.clear()
  res.json(input)
})
app.put('/api/admin/suppliers/:id',async (req,res)=>{
  const current=await user(req,true),id=componentId.parse(req.params.id)
  const { interval_minutes }=z.object({interval_minutes:z.number().int().min(5).max(1440)}).parse(req.body)
  await transaction(async db=>{
    if (!(await db.query('UPDATE suppliers SET interval_minutes=$1 WHERE id=$2',[interval_minutes,id])).rowCount) fail(404,'Supplier not found.')
    await audit(db,current.id,'supplier.updated',id)
  })
  res.sendStatus(204)
})
app.get('/api/admin/components',async(req,res)=>{
  const q=z.string().max(100).default('').parse(req.query.q)
  const page=z.coerce.number().int().min(1).max(1000).default(1).parse(req.query.page)
  const {rows}=await pool.query(`SELECT * FROM components WHERE strpos(lower(name||' '||id||' '||sku),lower($1))>0 OR $1='' ORDER BY name,id LIMIT 51 OFFSET $2`,[q,(page-1)*50])
  res.json({items:rows.slice(0,50),more:rows.length>50})
})
app.get('/api/admin/catalog-stats',async(_req,res)=>{
  res.json((await pool.query(`SELECT category,COUNT(*)::int total,COUNT(*) FILTER(WHERE enabled)::int enabled,
    COUNT(*) FILTER(WHERE source_url IS NOT NULL)::int sourced FROM components GROUP BY category ORDER BY category`)).rows)
})
function readImport(body:unknown,kind:'components'|'offers') {
  try {return parseImport(body,kind)}
  catch {return fail(400,'Invalid CSV or specification JSON. Check the header and rows.')}
}
app.put('/api/admin/components',async (req,res)=>{
  const current=await user(req,true)
  const payload=readImport(req.body,'components')
  const rows=z.array(componentInput).min(1).max(250).parse(Array.isArray(payload)?payload:[payload])
  if(new Set(rows.map(row=>row.id)).size!==rows.length) fail(400,'Duplicate component IDs in import.')
  await transaction(async db=>{
    for(const row of rows) await upsertComponent(db,row,true)
    await audit(db,current.id,'component.updated',rows.length+' catalog records')
  })
  catalogCache.clear()
  res.sendStatus(204)
})
app.patch('/api/admin/components/:id',async(req,res)=>{
  const current=await user(req,true),id=componentId.parse(req.params.id),{enabled}=z.object({enabled:z.boolean()}).parse(req.body)
  await transaction(async db=>{
    const result=await db.query('UPDATE components SET enabled=$1 WHERE id=$2',[enabled,id])
    if(!result.rowCount) fail(404,'Component not found.')
    await audit(db,current.id,enabled?'component.enabled':'component.disabled',id)
  })
  catalogCache.clear()
  res.sendStatus(204)
})
app.get('/api/admin/supplier-runs',async(_req,res)=>{
  const {rows}=await pool.query('SELECT r.*,s.name supplier FROM supplier_sync_runs r JOIN suppliers s ON s.id=r.supplier_id ORDER BY r.finished_at DESC,r.id DESC LIMIT 50')
  res.json({runs:rows,configured:adapters.map(adapter=>adapter.supplierId)})
})
app.post('/api/admin/suppliers/:id/sync',async(req,res)=>{
  const current=await user(req,true)
  const adapter=adapters.find(item=>item.supplierId===req.params.id)??fail(409,'This supplier has no configured authorized feed.')
  const completed=await syncSupplier(adapter,'manual').catch(()=>fail(502,'Synchronization failed. Check the supplier activity log.'))
  if(!completed) fail(409,'A synchronization is already running for this supplier.')
  await audit(pool,current.id,'supplier.synchronized',adapter.supplierId)
  catalogCache.clear()
  res.sendStatus(204)
})
app.put('/api/admin/offers',async (req,res)=>{
  const current=await user(req,true)
  const input=z.array(offerInput.refine(value=>value.original_price===null || value.original_price>=value.price)
    .refine(value=>value.supplier_id!=='demo' && (value.supplier_id!=='micro-center' || Boolean(value.location)),'Select a real supplier and include a Micro Center location.')).min(1).max(100).parse(readImport(req.body,'offers'))
  await transaction(async db=>{
    for (const offer of input) {
      await recordObservation(db,offer,'manual')
      await audit(db,current.id,'offer.manual',offer.supplier_id+'/'+offer.sku)
    }
  })
  catalogCache.clear()
  res.sendStatus(204)
})
app.put('/api/admin/offer-price/:id',async(req,res)=>{
  const current=await user(req,true)
  const id=z.string().regex(/^\d{1,18}$/).parse(req.params.id)
  const {price}=z.object({price:cents.nullable()}).parse(req.body)
  await transaction(async db=>{
    const result=await db.query('UPDATE offers SET override_price=$1,override_at=CASE WHEN $1::int IS NULL THEN NULL ELSE now() END WHERE id=$2',[price,id])
    if(!result.rowCount) fail(404,'Offer not found.')
    await audit(db,current.id,price===null?'offer.override-cleared':'offer.override-set',id)
  })
  catalogCache.clear()
  res.sendStatus(204)
})
app.get('/api/admin/history/:id',async (req,res)=>{
  const id=componentId.parse(req.params.id)
  res.json((await pool.query(`SELECT h.*,o.sku,o.location,o.override_price,s.name supplier FROM offer_history h JOIN offers o ON o.id=h.offer_id
    JOIN suppliers s ON s.id=o.supplier_id WHERE o.component_id=$1 ORDER BY h.observed_at DESC,h.id DESC LIMIT 200`,[id])).rows)
})
app.put('/api/admin/discounts',async (req,res)=>{
  const current=await user(req,true)
  const input=z.object({code:z.string().regex(/^[A-Z0-9-]{2,32}$/),bps:z.number().int().min(1).max(5000),active:z.boolean()}).parse(req.body)
  await transaction(async db=>{
    await db.query('INSERT INTO discounts VALUES($1,$2,$3) ON CONFLICT(code) DO UPDATE SET bps=excluded.bps,active=excluded.active',[input.code,input.bps,input.active])
    await audit(db,current.id,'discount.updated',input.code)
  })
  res.sendStatus(204)
})
app.put('/api/admin/service/:id',async (req,res)=>{
  const current=await user(req,true),id=uuid.parse(req.params.id)
  const {status,note}=z.object({status:z.enum(['new','confirmed','diagnosing','awaiting-parts','ready','closed']),note:z.string().trim().max(1000).default('')}).parse(req.body)
  await transaction(async db=>{
    if (!(await db.query('UPDATE service_requests SET status=$1 WHERE id=$2',[status,id])).rowCount) fail(404,'Request not found.')
    await db.query('INSERT INTO repair_events(ticket_id,status,note) VALUES($1,$2,$3)',[id,status,note])
    await audit(db,current.id,'service.'+status,id)
  })
  res.sendStatus(204)
})
app.put('/api/admin/orders/:id/costs',async(req,res)=>{
  const current=await user(req,true),id=uuid.parse(req.params.id)
  const input=z.object({procurement:cents.nullable(),assembly:cents.nullable()}).parse(req.body)
  await transaction(async db=>{
    const result=await db.query('UPDATE orders SET actual_procurement=$1,actual_assembly=$2 WHERE id=$3 AND paid_at IS NOT NULL',
      [input.procurement,input.assembly,id])
    if(!result.rowCount) fail(404,'Paid order not found.')
    await audit(db,current.id,'order.costs.updated',id)
  })
  res.sendStatus(204)
})
app.post('/api/admin/orders/:id/warranty',async(req,res)=>{
  const current=await user(req,true),id=uuid.parse(req.params.id)
  const input=z.object({coverage:z.string().trim().min(1).max(1000),expires_on:z.iso.date()}).parse(req.body)
  await transaction(async db=>{
    const {rowCount}=await db.query(`INSERT INTO warranties(order_id,coverage,expires_on)
      SELECT id,$2,$3 FROM orders WHERE id=$1 AND paid_at IS NOT NULL`,[id,input.coverage,input.expires_on])
    if(!rowCount) fail(404,'Paid order not found.')
    await audit(db,current.id,'warranty.added',id)
  })
  res.sendStatus(204)
})
app.get('/api/admin/bundles',async(_req,res)=>{
  res.json((await pool.query('SELECT * FROM supplier_bundles ORDER BY observed_at DESC LIMIT 100')).rows)
})
app.put('/api/admin/bundles',async(req,res)=>{
  const current=await user(req,true)
  const input=z.object({id:componentId,label:text,location:text,sku:text,cpu_id:componentId,motherboard_id:componentId,ram_id:componentId,
    price:cents.refine(value=>value>0),stock:z.number().int().min(0).max(100000),observed_at:z.iso.datetime(),
    product_url:httpsUrl.refine(value=>['microcenter.com','www.microcenter.com'].includes(new URL(value).hostname)),enabled:z.boolean().default(true),
  }).refine(row=>Date.parse(row.observed_at)<=Date.now(),'Observation cannot be in the future.').parse(req.body)
  await transaction(async db=>{
    const {rows}=await db.query('SELECT id,category FROM components WHERE id=ANY($1::text[])',[[input.cpu_id,input.motherboard_id,input.ram_id]])
    if(!(['cpu','motherboard','ram'] as const).every(category=>rows.some(row=>row.id===input[`${category}_id`]&&row.category===category))) fail(400,'Bundle requires a CPU, motherboard, and memory kit.')
    await db.query(`INSERT INTO supplier_bundles(id,label,location,sku,cpu_id,motherboard_id,ram_id,price,stock,source,observed_at,product_url,enabled)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'manual',$10,$11,$12)
      ON CONFLICT(id) DO UPDATE SET label=excluded.label,location=excluded.location,sku=excluded.sku,cpu_id=excluded.cpu_id,
        motherboard_id=excluded.motherboard_id,ram_id=excluded.ram_id,price=excluded.price,stock=excluded.stock,source='manual',
        observed_at=excluded.observed_at,product_url=excluded.product_url,enabled=excluded.enabled`,
      [input.id,input.label,input.location,input.sku,input.cpu_id,input.motherboard_id,input.ram_id,input.price,input.stock,input.observed_at,input.product_url,input.enabled])
    await audit(db,current.id,'bundle.updated',input.id)
  })
  res.sendStatus(204)
})
app.post('/api/admin/orders/:id/advance',async (req,res)=>{
  const current=await user(req,true),id=uuid.parse(req.params.id)
  const expected=z.number().int().min(1).max(8).parse(req.body.stage)
  await transaction(async db=>{
    const { rows:[order] }=await db.query(`SELECT o.*,a.email,(SELECT 1 FROM purchase_reviews WHERE order_id=o.id) approved
      FROM orders o JOIN accounts a ON a.id=o.account_id WHERE o.id=$1 FOR UPDATE OF o`,[id])
    if (!order) fail(404,'Order not found.')
    if (!order.paid_at || order.stage!==expected || (expected===1 && !order.approved)) fail(409,'Order stage changed or procurement approval is required.')
    const stage=expected+1
    await db.query('UPDATE orders SET stage=$1 WHERE id=$2',[stage,id])
    await db.query('INSERT INTO order_events(order_id,stage) VALUES($1,$2)',[id,stage])
    await db.query('INSERT INTO mail_outbox(recipient,subject,body) VALUES($1,$2,$3)',[order.email,'Xodis test order update',stages[stage]+' for test order '+id+'.'])
    await audit(db,current.id,'order.stage.'+stage,id)
  })
  res.sendStatus(204)
})
app.post('/api/admin/orders/:id/approve',async (req,res)=>{
  const current=await user(req,true),id=uuid.parse(req.params.id)
  await transaction(async db=>{
    const { rows:[order] }=await db.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE',[id])
    if (!order?.paid_at || order.stage!==1 || order.payment_mode==='simulation') fail(409,'Only paid orders awaiting procurement can be approved.')
    const parts=order.quote.lines.map((line:{ id:string;quantity:number })=>({ component_id:line.id,quantity:line.quantity }))
    const updated=await makeQuote({parts},db)
    const netProfit=order.quote.subtotal-updated.procurement-order.quote.shipping-order.quote.fee-(order.quote.assemblyCost??0)
    const {rows:[settings]}=await db.query('SELECT minimum_margin_bps FROM store_settings')
    if (!updated.available || updated.validation.critical.length || updated.validation.unknown.length || updated.procurement>order.quote.procurement ||
      netProfit*10000<order.quote.subtotal*settings.minimum_margin_bps) fail(409,'Review updated availability, cost or margin before approval.')
    const inserted=await db.query('INSERT INTO purchase_reviews(order_id,approved_by,procurement_snapshot) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING order_id',[id,current.id,JSON.stringify(updated.lines)])
    if (!inserted.rowCount) fail(409,'Procurement has already been approved.')
    await audit(db,current.id,'procurement.test-approved',id)
  })
  res.sendStatus(204)
})
app.use('/api',(_req,res)=>res.status(404).json({ error:'API endpoint not found.' }))
if (production) {
  const assets=fileURLToPath(new URL('../dist/',import.meta.url))
  if(portfolio) app.use((_req,res,next)=>{res.set('X-Robots-Tag','noindex, nofollow');next()})
  app.use(express.static(assets))
  const escapeHtml=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
  app.get('/robots.txt',(_req,res)=>res.type('text').send(portfolio?'User-agent: *\nDisallow: /\n':'User-agent: *\nDisallow: /admin\nDisallow: /account\nSitemap: '+origin+'/sitemap.xml\n'))
  app.get('/sitemap.xml',async(_req,res)=>{
    const {rows}=await pool.query('SELECT id FROM components WHERE enabled ORDER BY id LIMIT 49990')
    const paths=['/','/builds','/builder','/components','/repair',...rows.map(row=>'/products/'+row.id)]
    res.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
      paths.map(path=>'<url><loc>'+escapeHtml(origin+path)+'</loc></url>').join('')+'</urlset>')
  })
  app.get('/products/:id',async(req,res)=>{
    const id=componentId.safeParse(req.params.id)
    if(!id.success) return res.status(404).sendFile(assets+'index.html')
    const {rows:[part]}=await pool.query('SELECT name,manufacturer,description FROM components WHERE id=$1 AND enabled',[id.data])
    if(!part) return res.status(404).sendFile(assets+'index.html')
    const template=await readFile(assets+'index.html','utf8')
    const title=escapeHtml(part.name+' | Xodis Technologies')
    const description=escapeHtml((part.description||'Specifications, supplier offers and compatibility details for '+part.manufacturer+' '+part.name+'.').slice(0,160))
    res.type('html').send(template.replace(/<title>.*?<\/title>/,()=>'<title>'+title+'</title>')
      .replace(/<meta name="description" content="[^"]*">/,()=>'<meta name="description" content="'+description+'">')
      .replace('</head>',()=>'<link rel="canonical" href="'+escapeHtml(origin+'/products/'+id.data)+'"></head>'))
  })
  app.get(['/','/builder','/builds','/components','/repair','/support','/contact','/account','/cart','/admin','/compare'],(_req,res)=>res.sendFile(assets+'index.html'))
  app.get('/{*path}',(_req,res)=>res.status(404).sendFile(assets+'index.html'))
}
app.use((error:Error & { status?:number;code?:string },_req:Request,res:Response,_next:express.NextFunction)=>{
  if (error instanceof z.ZodError) { res.status(400).json({ error:error.issues.map(issue=>issue.path.join('.')+' '+issue.message).join('; ') }); return }
  if (error.code==='23505' || error.code==='23503' || error.code==='40001') {
    res.status(409).json({ error:'This update conflicts with another record. Refresh and retry.' }); return
  }
  const status=error.status && error.status>=400 && error.status<=599 ? error.status : 500
  if (status>=500) console.error(JSON.stringify({ event:'request_error',status,name:error.name,code:error.code }))
  res.status(status).json({ error:status===500?'The request could not be completed.':error.message })
})
if (smtp) {
  setInterval(()=>{
    void transaction(async db=>{
      const { rows:[mail] }=await db.query('SELECT * FROM mail_outbox WHERE sent_at IS NULL AND next_attempt<=now() ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED')
      if (!mail) return
      try {
        await smtp.sendMail({ from:process.env.SMTP_FROM,to:mail.recipient,subject:mail.subject,text:mail.body,messageId:'<xodis-'+mail.id+'@'+new URL(origin).hostname+'>' })
        await db.query('UPDATE mail_outbox SET sent_at=now() WHERE id=$1',[mail.id])
      } catch {
        await db.query("UPDATE mail_outbox SET next_attempt=now()+interval '5 minutes' WHERE id=$1",[mail.id])
      }
    }).catch(()=>console.error('Mail outbox unavailable'))
  },5000).unref()
}
startSupplierSync(adapters)
setInterval(()=>void pool.query('DELETE FROM sessions WHERE expires_at<=now()').catch(()=>console.error('Session cleanup unavailable')),3600000).unref()
const server=app.listen(port,bindHost,()=>console.log(JSON.stringify({event:'listening',port,demo})))
for (const signal of ['SIGINT','SIGTERM'] as const) process.on(signal,()=>server.close(()=>void pool.end().then(()=>process.exit(0))))
