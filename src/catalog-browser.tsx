import { useEffect, useState, type ReactNode } from 'react'
import { categories,facets,priceBands,type Category,type Component,type Offer,type Selection } from '../server/catalog.js'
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
function Checklist<T extends string>({label,options,selected,available,updating,onChange}:{
  label:string;options:{value:T;label:string}[];selected?:T|T[];available?:string[];updating?:boolean;onChange:(values:T[])=>void
}) {
  const values=Array.isArray(selected)?selected:selected===undefined?[]:[selected]
  if(!options.length) return null
  return <fieldset className="catalog-checklist">
    <legend>{label}</legend>
    <div className="catalog-checklist-options">{options.map(option=>{
      const checked=values.includes(option.value)
      const unavailable=available!==undefined&&!available.some(value=>value.toLowerCase()===option.value.toLowerCase())
      return <label className={'checkbox'+(unavailable&&!checked?' unavailable':'')} key={option.value}
        title={unavailable&&!checked?'No products match this option with your other selections.':undefined}>
        <input type="checkbox" checked={checked} disabled={!checked&&(updating||unavailable)} onChange={event=>onChange(
          event.target.checked?[...values,option.value]:values.filter(value=>value!==option.value)
        )}/>{option.label}
      </label>
    })}</div>
  </fieldset>
}
const checklistOptions=(values:string[]=[])=>values.map(value=>({value,label:value==='true'?'Yes':value==='false'?'No':value}))
const priceOptions=Object.entries(priceBands).map(([value,band])=>({value:value as keyof typeof priceBands,label:band.label}))

export function CatalogBrowser({category,suppliers,parts,replace,action}:{category?:Category;suppliers:{id:string;name:string}[];parts?:Selection;replace?:string;action:(item:Listing)=>ReactNode}) {
  const [query,setQuery]=useState<BrowseInput>({q:'',page:1,sort:'name',compatible:Boolean(parts)})
  const [mode,setMode]=useState<'grid'|'table'>('grid')
  const [selectedCategory,setSelectedCategory]=useState<Category|undefined>(category)
  const [result,setResult]=useState<Results>()
  const [error,setError]=useState('')
  const [options,setOptions]=useState<Record<string,string[]>>({})
  const [optionsError,setOptionsError]=useState('')
  const [optionsLoading,setOptionsLoading]=useState(true)
  const [availability,setAvailability]=useState<{request:string;options:Record<string,string[]>|null}>()
  const apply=(update:Partial<BrowseInput>)=>setQuery(previous=>({...previous,page:1,...update}))
  const selected=category??selectedCategory
  const request=JSON.stringify({...query,category:selected,parts,replace})
  const filters=selected?facets[selected]??{}:{}
  useEffect(()=>{
    let current=true
    setOptions({});setOptionsLoading(true);setOptionsError('')
    void api<Record<string,string[]>>('/catalog/filter-options'+(selected?'?category='+encodeURIComponent(selected):''))
      .then(value=>{if(current)setOptions(value)})
      .catch(error=>{if(current)setOptionsError(errorText(error))})
      .finally(()=>{if(current)setOptionsLoading(false)})
    return ()=>{current=false}
  },[selected])
  const activeFilters=JSON.stringify({
    category:selected,
    manufacturer:query.manufacturer,
    specs:Object.fromEntries(Object.entries(query.specs??{}).filter(([,values])=>values.length)),
  })
  const hasAttributeFilters=Boolean(query.manufacturer?.length||Object.values(query.specs??{}).some(values=>values.length))
  const available=hasAttributeFilters&&availability?.request===activeFilters?availability.options:undefined
  const updating=hasAttributeFilters&&available===undefined
  useEffect(()=>{
    if(!hasAttributeFilters) return
    let current=true
    void api<Record<string,string[]>>('/catalog/filter-options','POST',JSON.parse(activeFilters))
      .then(options=>{if(current)setAvailability({request:activeFilters,options})})
      .catch(()=>{if(current)setAvailability({request:activeFilters,options:null})})
    return ()=>{current=false}
  },[activeFilters,hasAttributeFilters])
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
      {!category&&<label>Category<select value={selected??''} onChange={e=>{setSelectedCategory((e.target.value||undefined) as Category|undefined);apply({manufacturer:[],specs:{},specSort:undefined,sort:query.sort==='spec'?'name':query.sort})}}><option value="">All categories</option>{Object.entries(categories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}
      <label>Sort by<select value={query.sort==='spec'?'spec:'+query.specSort:query.sort} onChange={e=>{
        const [sort,specSort]=e.target.value.split(':');apply({sort:sort as BrowseInput['sort'],specSort})
      }}><option value="name">Product name</option><option value="price">Price low to high</option><option value="price-desc">Price high to low</option><option value="manufacturer">Manufacturer</option><option value="availability">Availability</option><option value="newest">Newest listed release</option>{Object.entries(filters).map(([key,label])=><option key={key} value={'spec:'+key}>{label}</option>)}</select></label>
    </div>
    <div className="catalog-controls">
      <label className="checkbox"><input type="checkbox" checked={query.stock??false} onChange={e=>apply({stock:e.target.checked})}/> In stock only</label>
      {parts&&<label className="checkbox"><input type="checkbox" checked={query.compatible??false} onChange={e=>apply({compatible:e.target.checked})}/> Compatible parts only</label>}
      <div className="actions" aria-label="Catalog view">{(['grid','table'] as const).map(view=><button key={view} className="button secondary small" aria-pressed={mode===view} onClick={()=>setMode(view)}>{view==='grid'?'Grid':'Table'}</button>)}</div>
    </div>
    <details className="catalog-facets"><summary>Product filters</summary>{optionsError&&<p className="issue" role="alert">{optionsError}</p>}<div className="catalog-filters">
      <Checklist label="Manufacturer" options={checklistOptions(options.manufacturer)} selected={query.manufacturer} available={available?available.manufacturer??[]:undefined} updating={updating} onChange={manufacturer=>apply({manufacturer})}/>
      <Checklist label="Supplier" options={suppliers.map(supplier=>({value:supplier.id,label:supplier.name}))} selected={query.supplier} onChange={supplier=>apply({supplier})}/>
      <Checklist label="Price" options={priceOptions} selected={query.priceBands} onChange={priceBands=>apply({priceBands})}/>
    </div></details>
    {Object.keys(filters).length>0&&<details className="catalog-facets"><summary>Technical filters</summary>
      {optionsLoading?<p className="muted">Loading filter options…</p>:optionsError?<p className="issue" role="alert">{optionsError}</p>:
        Object.keys(filters).some(key=>options[key]?.length)?<div className="catalog-filters">
          {Object.entries(filters).map(([key,label])=><Checklist key={key} label={label} options={checklistOptions(options[key])}
            selected={query.specs?.[key]} available={available?available[key]??[]:undefined} updating={updating} onChange={values=>apply({specs:{...query.specs,[key]:values}})}/>)}
        </div>:<p className="muted">No technical filter values are listed for this category.</p>}
    </details>}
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
