import { useEffect, useState, type ReactNode } from 'react'
import { categories,facets,type Category,type Component,type Offer,type Selection } from '../server/catalog.js'
import type { BrowseInput,Fit } from '../server/inventory.js'
import { api,date,errorText,money } from './api.js'

export type Listing=Component & { offer:Offer|null;fit:Fit }
type Results={items:Listing[];total:number;pageSize:number}
const illustratedCategories=new Set(['cpu','gpu','motherboard','ram','nvme','sata','psu','case','air','aio','fan','os'])
export function partImage(part:Component) {
  return part.image_url??(illustratedCategories.has(part.category)?'/parts/'+part.category+'.webp':undefined)
}
function Specs({item}:{item:Listing}) {
  const fields=Object.entries(item.specs)
  return <details><summary>View details</summary><p>{item.description}</p>
    <dl className="product-specs">{fields.map(([key,value])=><div key={key}><dt>{facets[item.category]?.[key]??key}</dt><dd>{typeof value==='object'?JSON.stringify(value):String(value)}</dd></div>)}</dl>
    {item.warranty&&<p>Warranty {item.warranty}</p>}
    {item.source_url&&<a className="text-link" href={item.source_url} target="_blank" rel="noreferrer">{item.source_name}</a>}
  </details>
}
function Price({offer}:{offer:Offer|null}) {
  if(!offer) return <span className="muted">No price or stock observation</span>
  return <div className="catalog-price"><strong>{money(offer.price)}</strong>
    {offer.original_price!==null&&offer.original_price>offer.price&&<small><s>{money(offer.original_price)}</s> · {Math.round((1-offer.price/offer.original_price)*100)}% off</small>}
    {offer.price_overridden&&<small>Administrator price override{offer.override_at&&' · '+date(offer.override_at)}</small>}
    <small>Retailer product ID {offer.sku}</small>
    <small>{offer.stock>0?'In stock · '+offer.stock:'Out of stock'} · {offer.supplier}{offer.location&&' · '+offer.location}</small>
    <small>{offer.source==='demo'?'Demo offer':offer.source==='authorized'?'Authorized supplier report':'Manual observation'} · {date(offer.observed_at)}</small>
    <small>{offer.ships===true?'Shipping available':offer.ships===false?'Pickup only':'Shipping availability unconfirmed'}</small>
    {offer.product_url&&<a className="text-link" href={offer.product_url} target="_blank" rel="noreferrer">Supplier listing</a>}
  </div>
}
export function CatalogBrowser({category,suppliers,parts,replace,action}:{category?:Category;suppliers:{id:string;name:string}[];parts?:Selection;replace?:string;action:(item:Listing)=>ReactNode}) {
  const [query,setQuery]=useState<BrowseInput>({q:'',page:1,sort:'name',compatible:Boolean(parts)})
  const [mode,setMode]=useState<'grid'|'table'>('grid')
  const [selectedCategory,setSelectedCategory]=useState<Category|undefined>(category)
  const [result,setResult]=useState<Results>()
  const [error,setError]=useState('')
  const apply=(update:Partial<BrowseInput>)=>setQuery(previous=>({...previous,page:1,...update}))
  const selected=category??selectedCategory
  const request=JSON.stringify({...query,category:selected,parts,replace})
  const filters=selected?facets[selected]??{}:{}
  useEffect(()=>{
    let current=true
    setResult(undefined);setError('')
    const timer=setTimeout(()=>{
      void api<Results>('/catalog/search','POST',JSON.parse(request)).then(value=>{if(current)setResult(value)})
        .catch(error=>{if(current)setError(errorText(error))})
    },180)
    return ()=>{current=false;clearTimeout(timer)}
  },[request])
  const page=query.page??1
  const labels={compatible:'Compatible with checked parts',unknown:'Compatibility unverified',incompatible:'Incompatible'}
  function fit(item:Listing) {
    return parts&&<div className={'fit-label '+item.fit.status}><strong>{labels[item.fit.status]}</strong>{item.fit.reasons.map(reason=><small key={reason}>{reason}</small>)}</div>
  }
  function identity(item:Listing) {
    return <>{partImage(item)&&<img className="catalog-photo" src={partImage(item)} loading="lazy" alt={item.image_url?item.name:categories[item.category]+' illustration'}/>}
      <div><h3>{item.name}</h3><small>{item.manufacturer} · Model {item.model}</small><br/><small>{item.image_credit??(partImage(item)?'Category illustration':'')}</small></div></>
  }
  function keySpecs(item:Listing) {
    return <p className="muted catalog-key-specs">{Object.entries(facets[item.category]??{}).filter(([key])=>item.specs[key]!==undefined).slice(0,4)
      .map(([key,label])=>label+' '+String(item.specs[key])).join(' · ')}</p>
  }
  return <div className="catalog-browser">
    <div className="catalog-filters">
      <label>Search<input type="search" value={query.q??''} placeholder="Name, manufacturer or model" onChange={e=>apply({q:e.target.value})}/></label>
      {!category&&<label>Category<select value={selected??''} onChange={e=>{setSelectedCategory((e.target.value||undefined) as Category|undefined);apply({specs:{},specSort:undefined})}}><option value="">All categories</option>{Object.entries(categories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}
      <label>Manufacturer<input value={query.manufacturer??''} onChange={e=>apply({manufacturer:e.target.value||undefined})}/></label>
      <label>Supplier<select value={query.supplier??''} onChange={e=>apply({supplier:e.target.value||undefined})}><option value="">Any supplier</option>{suppliers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Min price ($)<input type="number" min="0" step=".01" onChange={e=>apply({min:e.target.value?Math.round(Number(e.target.value)*100):undefined})}/></label>
      <label>Max price ($)<input type="number" min="0" step=".01" onChange={e=>apply({max:e.target.value?Math.round(Number(e.target.value)*100):undefined})}/></label>
      <label>Sort by<select value={query.sort==='spec'?'spec:'+query.specSort:query.sort} onChange={e=>{
        const [sort,specSort]=e.target.value.split(':');apply({sort:sort as BrowseInput['sort'],specSort})
      }}><option value="name">Product name</option><option value="price">Price low to high</option><option value="price-desc">Price high to low</option><option value="manufacturer">Manufacturer</option><option value="availability">Availability</option><option value="newest">Newest listed release</option>{Object.entries(filters).map(([key,label])=><option key={key} value={'spec:'+key}>{label}</option>)}</select></label>
    </div>
    <div className="catalog-controls">
      <label className="checkbox"><input type="checkbox" checked={query.stock??false} onChange={e=>apply({stock:e.target.checked})}/> In stock only</label>
      {parts&&<label className="checkbox"><input type="checkbox" checked={query.compatible??false} onChange={e=>apply({compatible:e.target.checked})}/> Compatible parts only</label>}
      <div className="actions" aria-label="Catalog view">{(['grid','table'] as const).map(view=><button key={view} className="button secondary small" aria-pressed={mode===view} onClick={()=>setMode(view)}>{view==='grid'?'Grid':'Table'}</button>)}</div>
    </div>
    {Object.keys(filters).length>0&&<details className="catalog-facets"><summary>Technical filters</summary><div className="catalog-filters">
      {Object.entries(filters).map(([key,label])=><label key={key}>{label}<input value={query.specs?.[key]??''} onChange={e=>apply({specs:{...query.specs,[key]:e.target.value}})} /></label>)}
    </div></details>}
    {error?<p className="issue" role="alert">{error}</p>:!result?<p className="muted" role="status">Loading products…</p>:<>
      <p className="muted" role="status">{result.total.toLocaleString()} matching products</p>
      {mode==='grid'?<div className="product-grid">{result.items.map(item=><article className="product catalog-product" key={item.id}>
        {identity(item)}{keySpecs(item)}<Price offer={item.offer}/>{fit(item)}<Specs item={item}/>{action(item)}
      </article>)}</div>:<div className="catalog-table"><table><thead><tr><th>Product</th><th>Specifications</th><th>Price and availability</th>{parts&&<th>Compatibility</th>}<th>Build</th></tr></thead>
        <tbody>{result.items.map(item=><tr key={item.id}><td>{identity(item)}</td><td>{keySpecs(item)}<Specs item={item}/></td><td><Price offer={item.offer}/></td>{parts&&<td>{fit(item)}</td>}<td>{action(item)}</td></tr>)}</tbody></table></div>}
      {!result.items.length&&<p className="empty">No matching parts. Adjust the search or filters.</p>}
      {result.total>result.pageSize&&<div className="actions catalog-pager"><button className="button secondary small" disabled={page<=1} onClick={()=>apply({page:page-1})}>Previous</button><span>Page {page} of {Math.ceil(result.total/result.pageSize)}</span><button className="button secondary small" disabled={page*result.pageSize>=result.total} onClick={()=>apply({page:page+1})}>Next</button></div>}
    </>}
  </div>
}
