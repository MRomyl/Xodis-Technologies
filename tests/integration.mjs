import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import pg from 'pg'
import Stripe from 'stripe'
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'

const origin = process.env.XODIS_TEST_ORIGIN ?? 'http://127.0.0.1:3105'
const signingSecret = 'whsec_xodis_ci_only'
const feedDirectory = process.env.XODIS_TEST_ORIGIN ? null : await mkdtemp(join(tmpdir(),'xodis-feed-'))
const feedFile = feedDirectory ? join(feedDirectory,'best-buy.json') : null
const feedSku = 'TEST-'+randomUUID()
if (feedFile) {
  const db = new pg.Client({connectionString:process.env.DATABASE_URL})
  await db.connect()
  try { await db.query("UPDATE suppliers SET last_attempt=NULL WHERE id='best-buy'") }
  finally { await db.end() }
  await writeFile(feedFile,JSON.stringify([{
  supplier_id:'best-buy',component_id:'p12',sku:feedSku,location:'',price:1350,original_price:null,
  shipping:0,stock:2,product_url:null,observed_at:new Date().toISOString(),
  }]))
}
const processUnderTest = process.env.XODIS_TEST_ORIGIN ? null : spawn(process.execPath,['--import','tsx','server/index.ts'],{
  env:{...process.env,NODE_ENV:'production',PORT:'3105',PUBLIC_URL:origin,STRIPE_SECRET_KEY:'sk_test_xodis_ci_only',STRIPE_WEBHOOK_SECRET:signingSecret,AUTHORIZED_FEEDS:JSON.stringify({'best-buy':feedFile})},
  stdio:'inherit',
})
async function request(path,{ method='GET',body,cookie,status=200 }={}) {
  const response = await fetch(origin+'/api'+path,{ method,headers:{ Origin:origin,
    ...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),
  },body:body===undefined?undefined:JSON.stringify(body) })
  const raw = await response.text()
  assert.equal(response.status,status,path+' '+raw)
  return { body:raw?JSON.parse(raw):undefined,cookie:response.headers.get('set-cookie')?.split(';')[0] }
}
try {
  for (let attempt=0;attempt<50;attempt++) {
    try { await request('/health');break } catch (error) { if(attempt===49) throw error;await pause(100) }
  }
  const { body:catalog }=await request('/catalog')
  assert.equal(catalog.demo,true)
  if (feedFile) {
    let synced
    for (let attempt=0;attempt<30&&!synced;attempt++) {
      synced=(await request('/catalog/search',{method:'POST',body:{category:'fan',supplier:'best-buy'}})).body.items.map(item=>item.offer).find(offer=>offer?.sku===feedSku)
      if (!synced) await pause(100)
    }
    assert.equal(synced?.source,'authorized')
    assert.equal(synced?.price,1350)
  }
  assert.ok(catalog.presets.length)
  const cpuPage=(await request('/catalog/search',{method:'POST',body:{category:'cpu',sort:'spec',specSort:'cores'}})).body
  assert.ok(cpuPage.total>=100)
  assert.equal(cpuPage.items.length,24)
  const am5Filters=(await request('/catalog/filter-options',{method:'POST',body:{category:'cpu',specs:{socket:['AM5']}}})).body
  assert.ok(am5Filters.manufacturer.includes('AMD'))
  assert.ok(!am5Filters.manufacturer.includes('Intel'))
  assert.ok(am5Filters.socket.includes('LGA1700'))
  const intelFilters=(await request('/catalog/filter-options',{method:'POST',body:{category:'cpu',manufacturer:['Intel']}})).body
  assert.ok(intelFilters.socket.includes('LGA1700'))
  assert.ok(!intelFilters.socket.includes('AM5'))
  const ramFilters=(await request('/catalog/filter-options?category=ram')).body
  assert.deepEqual(ramFilters.memory,['DDR4','DDR5'])
  const checklist=(await request('/catalog/search',{method:'POST',body:{category:'ram',manufacturer:['Corsair','G.Skill'],
    specs:{memory:['DDR4','DDR5'],capacity:['32']},priceBands:['50to100','100to250'],supplier:['demo','best-buy']}})).body
  assert.deepEqual(new Set(checklist.items.map(item=>item.specs.memory)),new Set(['DDR4','DDR5']))
  assert.ok(checklist.items.every(item=>item.specs.capacity===32&&item.offer.price>=5000&&item.offer.price<25000))
  const compatible=(await request('/catalog/search',{method:'POST',body:{category:'ram',parts:[{component_id:'b650',quantity:1}],compatible:true,stock:true}})).body
  assert.ok(compatible.items.length)
  assert.ok(compatible.items.every(item=>item.specs.memory==='DDR5'&&item.fit.status==='compatible'))
  const allRam=(await request('/catalog/search',{method:'POST',body:{category:'ram',parts:[{component_id:'b650',quantity:1}],stock:true}})).body
  assert.ok(allRam.items.some(item=>item.specs.memory==='DDR4'&&item.fit.status==='incompatible'))
  const parts=catalog.presets[0].ids.map(component_id=>({component_id,quantity:1}))
  const {body:quote}=await request('/quote',{method:'POST',body:{parts,code:'XODIS5',total:1}})
  assert.equal(quote.checkout,true)
  assert.ok(quote.total>100000)
  assert.ok(quote.discount>0)
  const {body:invalid}=await request('/quote',{method:'POST',body:{parts:parts.map(part=>part.component_id==='ddr5'?{...part,component_id:'ddr4'}:part)}})
  assert.equal(invalid.checkout,false)
  const email='test-'+randomUUID()+'@example.test'
  const {cookie}=await request('/register',{method:'POST',body:{email,password:'xodis-local-test-password'}})
  assert.ok(cookie)
  await request('/admin',{cookie,status:403})
  const {body:build}=await request('/builds',{method:'POST',cookie,body:{name:'Smoke build',shared:false,parts}})
  await request('/builds/'+build.id,{status:404})
  await request('/builds',{method:'POST',cookie,body:{id:build.id,name:'Revised build',shared:true,parts}})
  const {body:shared}=await request('/builds/'+build.id)
  assert.equal(shared.name,'Revised build')
  assert.equal(shared.parts.length,parts.length)
  const {body:repair}=await request('/service',{method:'POST',cookie,status:201,body:{kind:'repair',email,message:'PC powers on but the display stays blank.',preferred_at:new Date(Date.now()+86400000).toISOString()}})
  await request('/checkout',{method:'POST',cookie,status:processUnderTest?409:503,body:{parts,requestId:randomUUID(),expectedTotal:1}})
  const {cookie:admin}=await request('/login',{method:'POST',body:{email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD}})
  assert.ok(admin)
  const {body:dashboard}=await request('/admin',{cookie:admin})
  assert.ok(dashboard.services.some(item=>item.id===repair.id))
  await request('/admin/service/'+repair.id,{method:'PUT',cookie:admin,status:204,body:{status:'confirmed',note:'Diagnostic appointment confirmed.'}})
  const service=(await request('/service-history',{cookie})).body
  assert.ok(service.tickets.find(item=>item.id===repair.id).events.some(event=>event.note==='Diagnostic appointment confirmed.'))
  const sku='TEST-'+randomUUID()
  const manual={supplier_id:'micro-center',component_id:'r7600',sku,location:'Smoke Test Store',price:19900,stock:3}
  await request('/admin/offers',{method:'PUT',cookie:admin,status:204,body:[manual]})
  await request('/admin/offers',{method:'PUT',cookie:admin,status:204,body:[{...manual,price:18900,stock:0}]})
  const {body:history}=await request('/admin/history/r7600',{cookie:admin})
  assert.deepEqual(history.filter(row=>row.sku===sku).map(row=>[row.price,row.stock]),[[18900,0],[19900,3]])

  const bundleId='fixture-'+randomUUID()
  const location='Integration fixture '+bundleId
  await request('/admin/settings',{method:'PUT',cookie:admin,body:{...dashboard.settings,micro_center_location:location}})
  try {
    const bundle={id:bundleId,label:'Integration test bundle',location,sku:bundleId,cpu_id:'r7600',motherboard_id:'b650',ram_id:'ddr5',
      price:25001,stock:1,observed_at:new Date().toISOString(),product_url:'https://www.microcenter.com/site/content/bundle-and-save.aspx'}
    await request('/admin/bundles',{method:'PUT',cookie:admin,body:bundle,status:204})
    const bundled=(await request('/quote',{method:'POST',body:{parts,code:'XODIS5'}})).body
    assert.equal(bundled.bundle.id,bundleId)
    assert.ok(bundled.total<quote.total)
    assert.equal(bundled.lines.filter(line=>line.offer?.bundle_label).reduce((sum,line)=>sum+line.offer.price,0),25001)
    assert.ok((await request('/catalog')).body.bundles.some(item=>item.id===bundleId))
  } finally {
    await request('/admin/settings',{method:'PUT',cookie:admin,body:dashboard.settings})
  }

  const bulkId='integration-'+randomUUID()
  const validCsv='id,category,manufacturer,model,sku,name,specs\n'+bulkId+',network,Xodis Test,'+bulkId+','+bulkId+',Integration Test NIC,"{""speed"":2500}"'
  await request('/admin/components',{method:'PUT',cookie:admin,status:400,body:{csv:validCsv+'\nbad-id,invalid,Xodis,Bad,Bad,Bad,{}'}})
  assert.equal((await request('/catalog/search',{method:'POST',body:{q:bulkId}})).body.total,0)
  await request('/admin/components',{method:'PUT',cookie:admin,status:204,body:{csv:validCsv}})
  const offerCsv='component_id,supplier_id,sku,price,stock,ships\n'+bulkId+',newegg,'+bulkId+',2999,3,true'
  await request('/admin/offers',{method:'PUT',cookie:admin,status:204,body:{csv:offerCsv}})
  const loadOffer=async()=> (await request('/catalog/search',{method:'POST',body:{q:bulkId,supplier:'newegg'}})).body.items[0]?.offer
  const importedOffer=await loadOffer()
  assert.equal(importedOffer.price,2999)
  assert.equal(importedOffer.ships,true)
  await request('/admin/offer-price/'+importedOffer.id,{method:'PUT',cookie:admin,status:204,body:{price:3499}})
  await request('/admin/offers',{method:'PUT',cookie:admin,status:204,body:{csv:offerCsv.replace('2999','2599')}})
  assert.equal((await loadOffer()).price,3499)
  await request('/admin/offer-price/'+importedOffer.id,{method:'PUT',cookie:admin,status:204,body:{price:null}})
  assert.equal((await loadOffer()).price,2599)
  await request('/admin/components/'+bulkId,{method:'PATCH',cookie:admin,status:204,body:{enabled:false}})
  assert.equal(await loadOffer(),undefined)
  if(feedFile) {
    await request('/admin/suppliers/best-buy/sync',{method:'POST',cookie:admin,status:204})
    const originalFeed=await import('node:fs/promises').then(fs=>fs.readFile(feedFile,'utf8'))
    await writeFile(feedFile,'invalid JSON')
    await request('/admin/suppliers/best-buy/sync',{method:'POST',cookie:admin,status:502})
    const activity=(await request('/admin/supplier-runs',{cookie:admin})).body.runs
    assert.ok(activity.some(run=>run.supplier_id==='best-buy'&&run.trigger==='manual'&&run.error))
    await writeFile(feedFile,originalFeed)
  }
  if (processUnderTest) {
    await writeFile(feedFile,'[]')
    await request('/checkout',{method:'POST',cookie,status:409,body:{parts,requestId:randomUUID(),expectedTotal:1}})
    // A rejected checkout rolls back its snapshot refresh.
    const db = new pg.Client({connectionString:process.env.DATABASE_URL})
    await db.connect()
    try {
      const checkoutSession = 'cs_test_'+randomUUID()
      const {rows:[customer]} = await db.query('SELECT id FROM accounts WHERE email=$1',[email])
      const {rows:[order]} = await db.query(
        'INSERT INTO orders(account_id,request_id,quote,checkout_session) VALUES($1,$2,$3,$4) RETURNING id',
        [customer.id,randomUUID(),JSON.stringify({...quote,procurement:quote.lines.reduce((total,line)=>total+line.offer.price*line.quantity+line.offer.shipping,0),fee:Math.ceil(quote.total*0.029)+30}),checkoutSession])
      await db.query('INSERT INTO order_events(order_id,stage) VALUES($1,0)',[order.id])
      await request('/admin/orders/'+order.id+'/approve',{method:'POST',cookie:admin,status:409})
      const stripe = new Stripe('sk_test_xodis_ci_only')
      const payload = JSON.stringify({id:'evt_'+randomUUID(),type:'checkout.session.completed',livemode:false,data:{object:{
        id:checkoutSession,payment_status:'paid',amount_total:quote.total,currency:'usd',metadata:{orderId:order.id},
      }}})
      const signature = stripe.webhooks.generateTestHeaderString({payload,secret:signingSecret})
      const send = value => fetch(origin+'/api/stripe/webhook',{method:'POST',headers:{
        'Content-Type':'application/json','Stripe-Signature':value,
      },body:payload})
      assert.equal((await send('invalid')).status,400)
      assert.equal((await send(signature)).status,200)
      assert.equal((await send(signature)).status,200)
      const {body:orders} = await request('/orders',{cookie})
      assert.equal(orders[0].stage,1)
      assert.equal(orders[0].events.length,2)
      await request('/admin/orders/'+order.id+'/approve',{method:'POST',cookie:admin,status:204})
      await request('/admin/orders/'+order.id+'/approve',{method:'POST',cookie:admin,status:409})
      await request('/admin/orders/'+order.id+'/advance',{method:'POST',cookie:admin,status:204,body:{stage:1}})
      await request('/admin/orders/'+order.id+'/warranty',{method:'POST',cookie:admin,status:204,
        body:{coverage:'Integration fixture coverage',expires_on:'2032-01-01'}})
      assert.ok((await request('/service-history',{cookie})).body.warranties.some(item=>item.order_id===order.id))
      await request('/admin/orders/'+order.id+'/costs',{method:'PUT',cookie:admin,status:204,body:{procurement:90000,assembly:8000}})
      const updatedOrder=(await request('/admin',{cookie:admin})).body.orders.find(item=>item.id===order.id)
      assert.equal(updatedOrder.actual_procurement,90000)
      assert.equal(updatedOrder.actual_assembly,8000)
      const file=await fetch(origin+'/api/orders/'+order.id+'/invoice',{headers:{Cookie:cookie}})
      assert.equal(file.headers.get('content-type'),'application/pdf')
      assert.ok((await file.text()).startsWith('%PDF'))
      const {rows:[messages]}=await db.query('SELECT count(*)::int queued FROM mail_outbox WHERE recipient=$1',[email])
      assert.equal(messages.queued,2)
    } finally {await db.end()}
  }
  await request('/logout',{method:'POST',cookie})
  assert.equal((await request('/account',{cookie})).body,null)
  console.log('API integration checks passed.')
} finally {
  if (processUnderTest && processUnderTest.exitCode===null) {
    processUnderTest.kill('SIGTERM')
    await once(processUnderTest,'exit')
  }
  if (feedFile) { await unlink(feedFile); await rmdir(feedDirectory) }
}
