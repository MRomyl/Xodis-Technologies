import type pg from 'pg'
import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { pool, transaction } from './db.js'
import type { Offer } from './catalog.js'

export type Observation = Pick<Offer,'component_id'|'supplier_id'|'sku'|'location'|'price'|'original_price'|'shipping'|'stock'|'product_url'> & { observed_at?: string; ships?: boolean|null }
export interface SupplierAdapter {
  supplierId: string
  read(offers: Observation[], signal: AbortSignal): Promise<Observation[]>
}

export async function recordObservation(db: pg.PoolClient, observation: Observation, source: Offer['source']) {
  const { rows: [offer] } = await db.query(
    `INSERT INTO offers(component_id,supplier_id,sku,location,price,original_price,shipping,stock,product_url,source,observed_at,ships)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11,now()),$12)
     ON CONFLICT(supplier_id,sku,location) DO UPDATE SET price=excluded.price, original_price=excluded.original_price,
     shipping=excluded.shipping, stock=excluded.stock, product_url=excluded.product_url,
     source=excluded.source, observed_at=excluded.observed_at,ships=excluded.ships
     WHERE offers.component_id=excluded.component_id RETURNING id`,
    [observation.component_id,observation.supplier_id,observation.sku,observation.location,observation.price,
      observation.original_price,observation.shipping,observation.stock,observation.product_url,source,observation.observed_at ?? null,observation.ships??null])
  if (!offer) throw Error('This supplier SKU is already mapped to a different component.')
  await db.query(`INSERT INTO offer_history(offer_id,price,shipping,stock,source,observed_at)
    SELECT id,price,shipping,stock,source,observed_at FROM offers WHERE id=$1 AND
    (price,shipping,stock,source) IS DISTINCT FROM
      (SELECT ROW(price,shipping,stock,source) FROM offer_history WHERE offer_id=$1 ORDER BY id DESC LIMIT 1)`, [offer.id])
}

export async function syncSupplier(adapter:SupplierAdapter,trigger:'scheduled'|'manual') {
  const started=new Date()
  let attempted=false
  try {
    return await transaction(async db=>{
      const lock=await db.query(`SELECT id FROM suppliers WHERE id=$1 AND ($2 OR last_attempt IS NULL OR
        last_attempt<now()-interval_minutes*interval '1 minute') FOR UPDATE SKIP LOCKED`,[adapter.supplierId,trigger==='manual'])
      if(!lock.rowCount) return false
      attempted=true
      await refreshSupplier(db,adapter)
      await db.query('UPDATE suppliers SET last_attempt=now(),last_success=now(),last_error=NULL WHERE id=$1',[adapter.supplierId])
      await db.query('INSERT INTO supplier_sync_runs(supplier_id,trigger,started_at) VALUES($1,$2,$3)',[adapter.supplierId,trigger,started])
      return true
    })
  } catch(error) {
    if(attempted) await transaction(async db=>{
      const message='Feed synchronization failed. Check the file format, timestamps and product IDs.'
      await db.query('UPDATE suppliers SET last_attempt=now(),last_error=$2 WHERE id=$1',[adapter.supplierId,message])
      await db.query('INSERT INTO supplier_sync_runs(supplier_id,trigger,started_at,error) VALUES($1,$2,$3,$4)',[adapter.supplierId,trigger,started,message])
    })
    throw error
  }
}
export function startSupplierSync(adapters: SupplierAdapter[]) {
  if (!adapters.length) return
  const run=async()=>{
    for(const adapter of adapters) await syncSupplier(adapter,'scheduled').catch(()=>console.error('Supplier synchronization failed:',adapter.supplierId))
  }
  void run()
  setInterval(()=>void run(),60000).unref()
}

const feedPrice = z.number().int().min(0).max(10000000)
const feedOffer = z.object({
  component_id: z.string().regex(/^[a-z0-9-]{1,80}$/),
  supplier_id: z.string().regex(/^[a-z0-9-]{1,80}$/),
  sku: z.string().min(1).max(160),
  location: z.string().max(160),
  price: feedPrice,
  original_price: feedPrice.nullable(),
  shipping: feedPrice,
  stock: z.number().int().min(0).max(100000),
  product_url: z.url().refine(value=>value.startsWith('https://')).nullable(),
  observed_at: z.iso.datetime(),
  ships:z.boolean().nullable().optional(),
}).refine(offer => offer.original_price === null || offer.original_price >= offer.price)

export function configuredAdapters(): SupplierAdapter[] {
  const files = z.partialRecord(z.enum(['micro-center','amazon','newegg','best-buy','ingram','td-synnex','dandh']),z.string().startsWith('/'))
    .parse(JSON.parse(process.env.AUTHORIZED_FEEDS || '{}'))
  return Object.entries(files).map(([supplierId,file])=>({
    supplierId,
    async read(_offers,signal) {
      const raw = await readFile(file,{encoding:'utf8',signal})
      if (raw.length>5000000) throw Error('Supplier feed exceeded the size limit.')
      const rows = z.array(feedOffer).max(10000).parse(JSON.parse(raw))
      const now = Date.now()
      if (rows.some(row=>row.supplier_id!==supplierId || (supplierId==='micro-center' && !row.location) ||
        Date.parse(row.observed_at)>now+60000)) throw Error('Supplier feed contains an invalid supplier, location or timestamp.')
      return rows
    },
  }))
}

export async function refreshSupplier(db: pg.PoolClient, adapter: SupplierAdapter) {
  const { rows: previous } = await db.query("SELECT * FROM offers WHERE supplier_id=$1 AND source='authorized'",[adapter.supplierId])
  const observed = await adapter.read(previous,AbortSignal.timeout(12000))
  const key = (offer:Observation) => JSON.stringify([offer.sku,offer.location])
  const received = new Set(observed.map(key))
  if (received.size !== observed.length || observed.some(offer=>offer.supplier_id!==adapter.supplierId)) {
    throw Error('Supplier feed contains duplicate or mismatched SKU mappings.')
  }
  for (const offer of observed) await recordObservation(db,offer,'authorized')
  for (const absent of previous.filter(offer=>!received.has(key(offer)))) {
    await recordObservation(db,{...absent,stock:0,observed_at:undefined},'authorized')
  }
}
