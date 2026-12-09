import pg from 'pg'
import { z } from 'zod'
import { parse } from 'csv-parse/sync'
import { categories, facets, priceBands, type Category, type Part } from './catalog.js'
import { compatibility } from './pricing.js'
import { pool } from './db.js'

const label=z.string().trim().min(1).max(160)
const url=z.url().refine(value=>new URL(value).protocol==='https:')
export const catalogId=z.string().regex(/^[a-z0-9-]{1,80}$/)
const spec=z.union([z.string(),z.number().nonnegative(),z.boolean(),z.array(z.string()),z.record(z.string(),z.union([z.number().nonnegative(),z.string()]))])
export const componentInput=z.object({
  id:catalogId,category:z.enum(Object.keys(categories) as [Category,...Category[]]),
  manufacturer:label,model:label,sku:label,name:label,
  description:z.string().max(2000).default(''),warranty:z.string().max(400).default(''),
  specs:z.record(z.string(),spec),image_url:url.nullable().default(null),image_credit:label.nullable().default(null),
  source_url:url.nullable().default(null),source_name:label.nullable().default(null),released_on:z.iso.date().nullable().default(null),
}).refine(row=>Boolean(row.image_url)===Boolean(row.image_credit),'Image and credit must be provided together')
  .refine(row=>Boolean(row.source_url)===Boolean(row.source_name),'Source name and URL must be provided together')

export function parseImport(body:unknown,kind:'components'|'offers') {
  if(body && typeof body==='object' && 'csv' in body) body=body.csv
  if (typeof body!=='string') return body
  const rows=parse(body,{columns:true,skip_empty_lines:true,bom:true,trim:true,max_record_size:16000}) as Record<string,string>[]
  return rows.map(row=>Object.fromEntries(Object.entries(row).filter(([,value])=>value!=='').map(([key,value])=>{
    if(kind==='components'&&key==='specs') return [key,JSON.parse(value)]
    if(kind==='offers'&&['price','original_price','shipping','stock'].includes(key)) return [key,/^\d+$/.test(value)?Number(value):value]
    if(kind==='offers'&&key==='ships') return [key,value==='true'?true:value==='false'?false:value]
    return [key,value]
  })))
}
export async function upsertComponent(db:pg.PoolClient,row:z.infer<typeof componentInput>,overwrite:boolean) {
  const update=overwrite?`ON CONFLICT(id) DO UPDATE SET category=excluded.category, manufacturer=excluded.manufacturer,model=excluded.model,
    sku=excluded.sku,name=excluded.name,description=excluded.description,warranty=excluded.warranty,specs=excluded.specs,
    image_url=excluded.image_url,image_credit=excluded.image_credit,source_url=excluded.source_url,
    source_name=excluded.source_name,released_on=excluded.released_on`:'ON CONFLICT DO NOTHING'
  return db.query(`INSERT INTO components(id,category,manufacturer,model,sku,name,description,warranty,specs,image_url,image_credit,source_url,source_name,released_on)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ${update}`,
  [row.id,row.category,row.manufacturer,row.model,row.sku,row.name,row.description,row.warranty,JSON.stringify(row.specs),row.image_url,row.image_credit,row.source_url,row.source_name,row.released_on])
}

const multiSelect=<T extends z.ZodType>(value:T)=>z.union([value,z.array(value).max(250)])
const selectedValues=<T>(input:T|T[]|undefined):T[]=>input===undefined?[]:Array.isArray(input)?input:[input]

type AttributeFilters=Pick<BrowseInput,'category'|'manufacturer'|'specs'>

function selectedAttributes({category,manufacturer,specs}:AttributeFilters) {
  const fields=category?facets[category]??{}:{}
  return Object.fromEntries(Object.entries({...specs,manufacturer}).flatMap(([key,value])=>{
    if(key!=='manufacturer'&&!Object.hasOwn(fields,key)) return []
    const selected=selectedValues(value).filter(Boolean).map(entry=>entry.toLowerCase())
    return selected.length?[[key,selected]]:[]
  })) as Record<string,string[]>
}

export async function catalogFilterOptions(input:AttributeFilters) {
  const {category}=input
  const filters=selectedAttributes(input)
  const keys=Object.keys(category?facets[category]??{}:{})
  const {rows}=await pool.query<{key:string;value:string}>(`WITH selections AS (
    SELECT key, ARRAY(SELECT jsonb_array_elements_text(value)) AS values
    FROM jsonb_each($3::jsonb)
  ) SELECT DISTINCT option.key,option.value
  FROM components c
  CROSS JOIN LATERAL (
    SELECT 'manufacturer' AS key,c.manufacturer AS value
    UNION ALL
    SELECT spec.key,spec.value #>> '{}' FROM jsonb_each(c.specs) spec
    WHERE spec.key=ANY($2::text[]) AND jsonb_typeof(spec.value) IN ('string','number','boolean')
  ) option
  WHERE c.enabled AND ($1::text IS NULL OR c.category=$1)
    AND length(trim(option.value)) BETWEEN 1 AND CASE WHEN option.key='manufacturer' THEN 160 ELSE 100 END
    AND NOT EXISTS (
      SELECT 1 FROM selections selection
      WHERE selection.key<>option.key
        AND (lower(CASE WHEN selection.key='manufacturer' THEN c.manufacturer ELSE c.specs->>selection.key END)=ANY(selection.values)) IS NOT TRUE
    )`,[category??null,keys,JSON.stringify(filters)])
  const collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'})
  const values=new Map<string,Map<string,string>>()
  for(const row of rows) {
    const options=values.get(row.key)??new Map<string,string>()
    options.set(row.value.toLowerCase(),row.value)
    values.set(row.key,options)
  }
  return Object.fromEntries([...values].map(([key,options])=>[key,[...options.values()].sort(collator.compare)]))
}

export const browseInput=z.object({
  category:componentInput.shape.category.optional(),q:z.string().trim().max(100).default(''),manufacturer:multiSelect(z.string().trim().min(1).max(160)).optional(),
  supplier:multiSelect(catalogId).optional(),priceBands:z.array(z.enum(Object.keys(priceBands) as [keyof typeof priceBands,...(keyof typeof priceBands)[]])).max(6).default([]),min:z.number().int().min(0).max(100000000).optional(),max:z.number().int().min(0).max(100000000).optional(),
  stock:z.boolean().default(false),sort:z.enum(['name','price','price-desc','manufacturer','availability','newest','spec']).default('name'),
  specSort:z.string().max(50).optional(),specs:z.record(z.string(),multiSelect(z.string().trim().max(100))).default({}),page:z.number().int().min(1).max(500).default(1),
  parts:z.array(z.object({component_id:catalogId,quantity:z.number().int().min(1).max(8)})).max(30).default([]),
  replace:catalogId.optional(),compatible:z.boolean().default(false),
}).refine(input=>input.min===undefined||input.max===undefined||input.min<=input.max,'Minimum price exceeds maximum')
export type BrowseInput=z.input<typeof browseInput>
export type Fit={status:'compatible'|'unknown'|'incompatible';reasons:string[]}

export async function browseCatalog(input:z.output<typeof browseInput>,demo:boolean) {
  const allowed=input.category?facets[input.category]??{}:{}
  const values:unknown[]=[demo]
  const param=(value:unknown)=>'$'+values.push(value)
  const where=['c.enabled']
  if(input.replace) where.push('c.id<>'+param(input.replace))
  if(/[\p{L}\p{N}]/u.test(input.q)) where.push(`c.search_document @@ to_tsquery('simple',
    (SELECT string_agg(quote_literal(term)||':*',' & ')
     FROM unnest(tsvector_to_array(to_tsvector('simple',${param(input.q)}))) term))`)
  if(input.category) where.push('c.category='+param(input.category))
  for(const [key,selected] of Object.entries(selectedAttributes(input))) {
    const field=key==='manufacturer'?'c.manufacturer':`c.specs->>${param(key)}`
    where.push(`lower(${field})=ANY(${param(selected)}::text[])`)
  }
  const offerWhere=["o.component_id=c.id","($1 OR o.source<>'demo')","(o.source<>'authorized' OR o.observed_at>=now()-s.interval_minutes*interval '2 minutes')","(o.source<>'manual' OR o.observed_at>=now()-interval '7 days')","(o.supplier_id<>'micro-center' OR o.location=(SELECT micro_center_location FROM store_settings))"]
  const suppliers=selectedValues(input.supplier)
  if(suppliers.length) offerWhere.push('o.supplier_id=ANY('+param(suppliers)+'::text[])')
  if(input.priceBands.length) {
    const ranges=input.priceBands.map(key=>{
      const {min,max}=priceBands[key]
      const lower='o.price>='+param(min)
      return max===null?lower:`(${lower} AND o.price<${param(max)})`
    })
    offerWhere.push('('+ranges.join(' OR ')+')')
  }
  if(input.min!==undefined) offerWhere.push('o.price>='+param(input.min))
  if(input.max!==undefined) offerWhere.push('o.price<='+param(input.max))
  if(input.stock) offerWhere.push('o.stock>0')
  if(suppliers.length||input.priceBands.length||input.min!==undefined||input.max!==undefined||input.stock) where.push('offer.id IS NOT NULL')
  const specKey=input.specSort&&Object.hasOwn(allowed,input.specSort)?param(input.specSort):null
  const sorting={name:'c.name',price:'offer.price ASC NULLS LAST','price-desc':'offer.price DESC NULLS LAST',manufacturer:'lower(c.manufacturer),c.name',availability:'offer.stock DESC NULLS LAST',newest:"COALESCE(c.released_on,CASE WHEN c.specs->>'launchYear' ~ '^[0-9]{4}$' THEN make_date((c.specs->>'launchYear')::int,1,1) END) DESC NULLS LAST",spec:specKey?`CASE WHEN jsonb_typeof(c.specs->${specKey}::text)='number' THEN (c.specs->>${specKey})::numeric END DESC NULLS LAST, c.specs->>${specKey} NULLS LAST`:'c.name'}
  const query=`FROM components c LEFT JOIN LATERAL (
     SELECT o.*,s.name supplier FROM catalog_offers o JOIN suppliers s ON s.id=o.supplier_id WHERE ${offerWhere.join(' AND ')}
     ORDER BY (o.stock>0) DESC, (o.source='demo'), o.price+o.shipping,o.id LIMIT 1
   ) offer ON true WHERE ${where.join(' AND ')}`
  const order=` ORDER BY ${sorting[input.sort]},c.id`
  const pageSize=24,offset=(input.page-1)*pageSize
  const ids=input.parts.map(item=>item.component_id)
  const {rows:selected}=ids.length?await pool.query('SELECT * FROM components WHERE id=ANY($1::text[])',[ids]):{rows:[]}
  const build:Part[]=selected.map(part=>({...part,quantity:input.parts.find(item=>item.component_id===part.id)!.quantity}))
  const fit=(candidate:Part):Fit=>{
    if(!input.category) return {status:'unknown',reasons:['Open the builder to check fit.']}
    const rest=build.filter(part=>part.id!==input.replace&&part.id!==candidate.id&&!(['air','aio'].includes(candidate.category)&&['air','aio'].includes(part.category)))
    const baseline=compatibility(rest)
    const next=compatibility([...rest,candidate])
    const critical=next.critical.filter(reason=>!baseline.critical.includes(reason))
    const unknown=next.unknown.filter(reason=>!baseline.unknown.includes(reason))
    if(candidate.category==='ram') {
      const withoutRam=rest.filter(part=>part.category!=='ram')
      const boardOnly=compatibility(withoutRam)
      const pair=compatibility([...withoutRam,candidate])
      critical.push(...pair.critical.filter(reason=>!boardOnly.critical.includes(reason)&&!critical.includes(reason)))
      unknown.push(...pair.unknown.filter(reason=>!boardOnly.unknown.includes(reason)&&!unknown.includes(reason)))
    }
    if(critical.length) return {status:'incompatible',reasons:critical}
    const related:Partial<Record<Category,Category[]>>={
      cpu:['motherboard','air','aio','psu'],gpu:['case','psu'],motherboard:['cpu','ram','case','psu','nvme','sata'],
      ram:['motherboard'],nvme:['motherboard'],sata:['motherboard','psu','case'],psu:['cpu','gpu','motherboard','case','sata'],
      case:['motherboard','gpu','air','aio','psu','sata','fan'],air:['cpu','case'],aio:['cpu','case'],fan:['case'],
    }
    if(!rest.some(part=>related[candidate.category]?.includes(part.category))||unknown.length) return {status:'unknown',reasons:unknown.length?unknown:['Choose other components to check fit.']}
    return {status:'compatible',reasons:[]}
  }
  const product=`SELECT c.id,c.category,c.manufacturer,c.model,c.sku,c.name,c.description,c.warranty,c.specs,c.image_url,c.image_credit,c.source_url,c.source_name,c.released_on,
    CASE WHEN offer.id IS NULL THEN NULL ELSE to_jsonb(offer) END offer`
  const addFit=(row:Part)=>{
    const existing=build.find(item=>item.id===row.id)?.quantity??0
    return {...row,fit:fit({...row,quantity:existing+(input.parts.find(item=>item.component_id===input.replace)?.quantity??1)})}
  }
  if(input.compatible&&build.length) {
    // Evaluate only the hardware fields before selecting page-sized product payloads.
    const {rows}=await pool.query(`SELECT c.id,c.category,c.specs ${query}${order}`,values)
    const matching=rows.map(addFit).filter(row=>row.fit.status==='compatible'||(row.fit.status==='unknown'&&row.fit.reasons[0]==='Choose other components to check fit.'))
    const page=matching.slice(offset,offset+pageSize)
    if(!page.length) return {items:[],total:matching.length,pageSize}
    const {rows:items}=await pool.query(`${product} ${query} AND c.id=ANY(${param(page.map(item=>item.id))}::text[])${order}`,values)
    return {items:items.map(addFit),total:matching.length,pageSize}
  }
  // Keep price filtering and count in the same statement snapshot.
  const {rows}=await pool.query(`SELECT
    (SELECT COUNT(*)::int ${query}) total,
    COALESCE((SELECT jsonb_agg(page) FROM (${product} ${query}${order} LIMIT ${param(pageSize)} OFFSET ${param(offset)}) page),'[]') items`,values)
  return {items:rows[0].items.map(addFit),total:rows[0].total,pageSize}
}
