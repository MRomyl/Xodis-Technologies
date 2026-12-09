import { useEffect,useState } from 'react'
import { categories,facets,type Component,type Offer } from '../server/catalog.js'
import { ComponentImage } from './component-image.js'
import { api,date,errorText,money } from './api.js'

type ProductRecord={part:Component;offers:Offer[]}
export function OfferPrice({offer}:{offer:Offer}) {
  return <div className="catalog-price"><strong>{money(offer.price)}</strong>
    {offer.original_price!==null&&offer.original_price>offer.price&&<small><s>{money(offer.original_price)}</s> · {Math.round((1-offer.price/offer.original_price)*100)}% off</small>}
    <small>{offer.supplier}{offer.location&&' · '+offer.location} · {offer.stale?'Availability unconfirmed':offer.stock>0?'In stock':'Out of stock'}</small>
    <small>{offer.stale?'Outdated observation · ':''}{offer.price_overridden?'Admin price override':offer.source==='demo'?'Simulated offer':offer.source==='authorized'?'Authorized supplier report':'Manually entered'} · {date(offer.observed_at)}</small>
    {offer.product_url&&<a className="text-link" href={offer.product_url} target="_blank" rel="noreferrer">Supplier listing</a>}
  </div>
}
function specLabel(part:Component,key:string) { return facets[part.category]?.[key]??key }
function specValue(value:unknown) {
  if(value===undefined) return 'Not documented'
  if(Array.isArray(value)) return value.join(', ')
  if(typeof value==='object'&&value) return Object.entries(value).map(([key,val])=>key+' '+val).join(', ')
  if(typeof value==='boolean') return value?'Yes':'No'
  return String(value)
}
export function Products({ids,comparison,onCompare,onAdd,canAdd}:{ids:string[];comparison:boolean;onCompare:(part:Component)=>void;onAdd:(part:Component)=>void;canAdd:(part:Component)=>boolean}) {
  const key=ids.join(',')
  const [result,setResult]=useState<ProductRecord[]>()
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true
    setResult(undefined);setError('')
    void Promise.all(key.split(',').filter(Boolean).map(id=>api<ProductRecord>('/products/'+encodeURIComponent(id))))
      .then(values=>{if(active)setResult(values)}).catch(error=>{if(active)setError(errorText(error))})
    return ()=>{active=false}
  },[key])
  useEffect(()=>{
    if(comparison||!result?.[0]) return
    const previous=document.title
    document.title=result[0].part.name+' | Xodis Technologies'
    return ()=>{document.title=previous}
  },[comparison,result])
  if(error) return <p className="notice" role="alert">{error}</p>
  if(!result) return <p className="muted" role="status">Loading component information…</p>
  if(!result.length) return <div className="empty">Select up to four components in the <a className="text-link" href="/components">component catalog</a>.</div>
  if(comparison) {
    const fields=[...new Set(result.flatMap(({part})=>Object.keys(part.specs)))]
    return <div className="catalog-table comparison-table"><table>
      <caption>Side-by-side component specifications and offers</caption>
      <thead><tr><th scope="col">Component</th>{result.map(({part})=><th scope="col" key={part.id}><ComponentImage part={part}/><a className="text-link" href={'/products/'+part.id}>{part.name}</a><button className="button secondary small" onClick={()=>onCompare(part)}>Remove</button></th>)}</tr></thead>
      <tbody><tr><th scope="row">Listed offer</th>{result.map(({part,offers})=>{const offer=offers.find(offer=>!offer.stale&&offer.stock>0);return <td key={part.id}>{offer?<OfferPrice offer={offer}/>:<span className="muted">No current in-stock offer</span>}</td>})}</tr>
      {fields.map(key=><tr key={key}><th scope="row">{specLabel(result[0].part,key)}</th>{result.map(({part})=><td key={part.id}>{specValue(part.specs[key])}</td>)}</tr>)}</tbody>
    </table></div>
  }
  const {part,offers}=result[0]
  return <div className="split product-details">
    <section className="panel"><ComponentImage part={part}/><span className="overline">{categories[part.category]}</span><h2>{part.name}</h2>
      <p>{part.manufacturer} · Model {part.model} · Catalog ID {part.sku}</p>
      <p>{part.description||'See the documented specifications and supplier observations below.'}</p>
      {part.image_credit&&<p className="muted">{part.image_credit}</p>}
      <div className="actions"><button className="button primary" disabled={!canAdd(part)} onClick={()=>onAdd(part)}>{canAdd(part)?'Add to Build':'Remove current cooler first'}</button><button className="button secondary" onClick={()=>onCompare(part)}>Toggle comparison</button></div>
      <h3>Specifications and fit</h3>
      <dl className="product-specs">{Object.entries(part.specs).map(([key,value])=><div key={key}><dt>{specLabel(part,key)}</dt><dd>{specValue(value)}</dd></div>)}</dl>
      <p className="muted">Add this component to the builder to check fit against your selections. Missing specifications can prevent a compatibility determination.</p>
      {part.source_url&&<a className="text-link" href={part.source_url} target="_blank" rel="noreferrer">{part.source_name||'Specification source'}</a>}
      {part.warranty&&<p>Manufacturer warranty: {part.warranty}</p>}
    </section>
    <section className="panel"><h2>Supplier offers</h2>{offers.length?offers.map(offer=><article className="admin-record" key={offer.id}><OfferPrice offer={offer}/></article>):<p className="muted">No price or availability observation is listed.</p>}</section>
  </div>
}
