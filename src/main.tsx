import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDown, ArrowRight, Box, Check, CircuitBoard, Cpu, Download, Fan, HardDrive, Layers, Menu, Microchip, Minus, Monitor, Moon, Plus, Power, Search, ShieldCheck, ShoppingBag, Sun, UserRound, Wrench, X, Zap } from 'lucide-react'
import { categories, presets, stages, type Category, type Component, type Offer, type Selection } from '../server/catalog.js'
import { compatibility, type Quote } from '../server/pricing.js'
import { Admin } from './admin.js'
import { api, money, date, errorText } from './api.js'
import './style.css'

type Account = {id:string;email:string;role:'customer'|'admin'}
type Catalog = { components:Component[];offers:Offer[];presets:typeof presets;demo:boolean;checkoutEnabled:boolean }
type Saved = { id:string;name:string;shared:boolean;parts:Selection }
type Order = { id:string;stage:number;total:number;created_at:string;events:{stage:number;created_at:string}[] }
type View = 'home'|'builder'|'builds'|'components'|'repair'|'support'|'account'|'cart'|'admin'
const icons = { cpu:Cpu,gpu:Microchip,motherboard:CircuitBoard,ram:Layers,nvme:HardDrive,sata:HardDrive,psu:Power,case:Box,air:Fan,aio:Fan,fan:Fan,os:Monitor }
const builderCategories: Category[] = ['cpu','gpu','motherboard','ram','nvme','sata','case','psu','air','aio','fan','os']
const repeatableCategories: Category[] = ['nvme','sata','fan','ram']
const landingCategories: Category[] = ['cpu','gpu','motherboard','ram']
const views: View[] = ['home','builder','builds','components','repair','support','account','cart','admin']
const currentView=()=> {
  const segment = location.pathname.split('/')[1] as View
  return views.includes(segment) ? segment : 'home'
}
function localParts(key:string):Selection {
  try {
    const items: unknown=JSON.parse(localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(items)) return []
    return items.filter(item=>item && typeof item.component_id==='string' && Number.isInteger(item.quantity) && item.quantity>=1 && item.quantity<=8)
  } catch { return [] }
}
function partImage(part:Component) {
  return part.image_url??'/parts/'+part.category+'.webp'
}
function Logo() {
  return <span className="brand"><span className="logomark"><i/><i/></span><span>XODIS<small>TECHNOLOGIES</small></span></span>
}
function Empty({children}:{children:ReactNode}) { return <div className="empty">{children}</div> }
function PartPicker({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const element=dialog.current
    element?.showModal()
    return ()=>element?.close()
  },[])
  return <dialog ref={dialog} className="part-picker" aria-labelledby="part-picker-title" onClose={onClose}
    onClick={event=>{
      if(event.target!==event.currentTarget) return
      const bounds=event.currentTarget.getBoundingClientRect()
      if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom) event.currentTarget.close()
    }}>
    <header className="part-picker-header"><h2 id="part-picker-title">{title}</h2>
      <button className="icon" aria-label="Close parts picker" autoFocus onClick={()=>dialog.current?.close()}><X size={21}/></button>
    </header>
    <div className="part-picker-body">{children}</div>
  </dialog>
}
function exportBuild(parts:Selection,name:string) {
  const url=URL.createObjectURL(new Blob([JSON.stringify({name,parts},null,2)],{type:'application/json'}))
  const link=document.createElement('a')
  link.href=url;link.download='xodis-build.json';link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}

function App() {
  const [view,setView]=useState(currentView)
  const [filter,setFilter]=useState<Category|'all'>('all')
  const [search,setSearch]=useState('')
  const [catalog,setCatalog]=useState<Catalog>()
  const [loading,setLoading]=useState(true)
  const [loadError,setLoadError]=useState('')
  const [account,setAccount]=useState<Account|null>(null)
  const [parts,setParts]=useState(()=>localParts('xodis_build'))
  const [cart,setCart]=useState(()=>localParts('xodis_cart'))
  const [saved,setSaved]=useState<Saved>()
  const [picker,setPicker]=useState<{category:Category;original?:Selection[number]}|null>(null)
  const [compatibilityFilter,setCompatibilityFilter]=useState(true)
  const [quote,setQuote]=useState<Quote>()
  const [quoteError,setQuoteError]=useState('')
  const [discount,setDiscount]=useState('')
  const [applied,setApplied]=useState('')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  const [menu,setMenu]=useState(false)
  const [light,setLight]=useState(()=>localStorage.getItem('xodis_theme')==='light')
  const [register,setRegister]=useState(false)
  const [builds,setBuilds]=useState<Saved[]>([])
  const [orders,setOrders]=useState<Order[]>([])
  const [orderId,setOrderId]=useState('')
  const activeParts=view==='cart'?cart:parts
  const activeOrder=orders.find(order=>order.id===orderId)
  const reloadCatalog=()=>api<Catalog>('/catalog').then(setCatalog)
  function load() {
    setLoading(true);setLoadError('')
    Promise.all([reloadCatalog(),api<Account|null>('/account').then(setAccount)]).catch(error=>setLoadError(errorText(error))).finally(()=>setLoading(false))
  }
  function navigate(next:View) {
    history.pushState(null,'',next==='home'?'/':'/'+next)
    setView(next);setMenu(false);setPicker(null);setNotice('');setQuote(undefined);setQuoteError('')
    window.scrollTo(0,0)
  }
  useEffect(()=>{
    load()
    const update=()=>{setView(currentView());setMenu(false);setPicker(null);setNotice('')}
    window.addEventListener('popstate',update)
    const share=new URL(location.href).searchParams.get('share')
    if(share) void api<Saved>('/builds/'+encodeURIComponent(share)).then(build=>{setParts(build.parts);setSaved(undefined);setView('builder')}).catch(error=>setNotice(errorText(error)))
    return ()=>window.removeEventListener('popstate',update)
  },[])
  useEffect(()=>{localStorage.setItem('xodis_build',JSON.stringify(parts))},[parts])
  useEffect(()=>{localStorage.setItem('xodis_cart',JSON.stringify(cart))},[cart])
  useEffect(()=>{document.documentElement.dataset.theme=light?'light':'dark';localStorage.setItem('xodis_theme',light?'light':'dark')},[light])
  useEffect(()=>{
    if(view!=='builder' && view!=='cart') return
    let active=true
    setQuote(undefined);setQuoteError('')
    api<Quote>('/quote','POST',{parts:activeParts,code:view==='cart'?applied:undefined})
      .then(result=>{if(active)setQuote(result)}).catch(error=>{if(active)setQuoteError(errorText(error))})
    return ()=>{active=false}
  },[view,activeParts,applied])
  useEffect(()=>{
    if(view!=='account'||!account) return
    void Promise.all([api<Saved[]>('/builds').then(setBuilds),api<Order[]>('/orders').then(setOrders)]).catch(error=>setNotice(errorText(error)))
  },[view,account])
  function browse(category:Category|'all'='all') {setFilter(category);setSearch('');navigate('components')}
  function add(part:Component) {
    setParts(previous=>{
      const repeatable=repeatableCategories.includes(part.category)
      const existing=previous.find(item=>item.component_id===part.id)
      if(existing) return repeatable ? previous.map(item=>item===existing?{...item,quantity:Math.min(8,item.quantity+1)}:item):previous
      const group = (category: Category | undefined) => category === 'air' || category === 'aio' ? 'cooler' : category
      const retained = repeatable ? previous : previous.filter(item => {
        const category = catalog?.components.find(component => component.id === item.component_id)?.category
        return group(category) !== group(part.category)
      })
      return [...retained,{component_id:part.id,quantity:1}]
    })
    if(view!=='builder') navigate('builder')
  }
  function remove(id:string) {
    const update=(previous:Selection)=>previous.flatMap(item=>item.component_id!==id?[item]:item.quantity>1?[{...item,quantity:item.quantity-1}]:[])
    if(view==='cart')setCart(update);else setParts(update)
  }
  async function run(operation:()=>Promise<void>) {
    setBusy(true);setNotice('')
    try {await operation()}catch(error){setNotice(errorText(error))}finally{setBusy(false)}
  }
  function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data=new FormData(event.currentTarget)
    void run(async()=>{
      const result=await api<Saved>('/builds','POST',{id:saved?.id,name:data.get('name'),shared:data.has('shared'),parts})
      setSaved(result);setNotice('Build saved.')
    })
  }
  function authenticate(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    void run(async()=>{setAccount(await api<Account>(register?'/register':'/login','POST',Object.fromEntries(form)));setNotice('Signed in.')})
  }
  function checkout() {
    void run(async()=>{
      const signature=JSON.stringify([cart,applied,quote?.total])
      let request=JSON.parse(sessionStorage.getItem('xodis_checkout') ?? 'null') as {signature:string;id:string}|null
      if(request?.signature!==signature) {
        request={signature,id:crypto.randomUUID()};sessionStorage.setItem('xodis_checkout',JSON.stringify(request))
      }
      const result=await api<{url:string}>('/checkout','POST',{requestId:request.id,parts:cart,code:applied,expectedTotal:quote?.total})
      location.assign(result.url)
    }).then(()=>{void api<Quote>('/quote','POST',{parts:cart,code:applied}).then(setQuote).catch(error=>setQuoteError(errorText(error)))})
  }
  function service(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form=event.currentTarget,data=new FormData(form), preferred=data.get('preferred_at')
    void run(async()=>{
      await api('/service','POST',{kind:view,email:data.get('email'),message:data.get('message'),preferred_at:preferred?new Date(String(preferred)).toISOString():undefined})
      form.reset();setNotice(view==='repair'?'Repair request received. Your time is pending confirmation.':'Support request received.')
    })
  }
  function offerFor(id:string,quantity=1) {
    return catalog?.offers.filter(offer=>offer.component_id===id&&offer.stock>=quantity)
      .sort((a,b)=>Number(a.source==='demo')-Number(b.source==='demo') || a.price+a.shipping-b.price-b.shipping)[0]
  }
  function alternatives(line:Quote['lines'][number]) {
    if (!quote || !catalog) return []
    const rest=quote.lines.filter(item=>item.id!==line.id)
    return catalog.components.filter(part=>part.category===line.category && part.id!==line.id &&
      catalog.offers.some(offer=>offer.component_id===part.id && offer.stock>=line.quantity) &&
      (rest.find(item=>item.id===part.id)?.quantity??0)+line.quantity<=8 &&
      compatibility([...rest.filter(item=>item.id!==part.id),{...part,quantity:(rest.find(item=>item.id===part.id)?.quantity??0)+line.quantity}]).critical.every(message=>quote.validation.critical.includes(message))
    ).sort((a,b)=>(offerFor(a.id)?.price??0)-(offerFor(b.id)?.price??0)).slice(0,3)
  }
  function replacePart(original:string,replacement:string) {
    const update=(previous:Selection)=>{
      const item=previous.find(entry=>entry.component_id===original)
      if (!item) return previous
      const existing=previous.find(entry=>entry.component_id===replacement)
      if (existing && existing.quantity+item.quantity>8) return previous
      if (existing) return previous.filter(entry=>entry.component_id!==original)
        .map(entry=>entry===existing?{...entry,quantity:entry.quantity+item.quantity}:entry)
      return previous.map(entry=>entry===item?{...entry,component_id:replacement}:entry)
    }
    if (view==='cart') setCart(update)
    else setParts(update)
  }
  function componentCard(part:Component,action?:ReactNode,quantity=1) {
    const offer=offerFor(part.id,quantity)
    return <article className="product" key={part.id}>
      <div className="product-art"><img src={partImage(part)} alt={part.image_url?part.name:categories[part.category]+' illustration'} loading="lazy"/></div>
      <div className="product-body"><span className="overline">{part.manufacturer} / {categories[part.category]}</span><h3>{part.name}</h3>
        <small>{part.image_url?part.image_credit:categories[part.category]+' illustration'}</small>
        <p>{part.description}</p><details><summary>Specifications</summary><dl>{Object.entries(part.specs).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{typeof value==='object'?JSON.stringify(value):String(value)}</dd></div>)}<div><dt>SKU</dt><dd>{part.sku}</dd></div>{part.warranty&&<div><dt>Warranty</dt><dd>{part.warranty}</dd></div>}</dl></details>
        {offer?<><strong>{money(offer.price)} {offer.original_price!==null&&offer.original_price>offer.price&&<small><s>{money(offer.original_price)}</s> · {Math.round((1-offer.price/offer.original_price)*100)}% off</small>}</strong>
          <small className="offer">{offer.supplier} · {offer.source==='demo'?'Demo price':offer.source==='manual'?'Manually recorded':'Supplier-reported'} · {date(offer.observed_at)} {offer.location&&' · '+offer.location}</small>
          {offer.product_url&&<a className="text-link" href={offer.product_url} target="_blank" rel="noreferrer">Supplier listing</a>}</>:<small className="offer">No available offer</small>}
      </div>
      {action ?? <button className="button secondary small" onClick={()=>add(part)}><Plus size={15}/> Add to build</button>}
    </article>
  }
  const pickerParts=(catalog?.components??[]).flatMap(part=>parts
    .filter(item=>item.component_id===part.id)
    .map(item=>({...part,quantity:item.quantity})))
  const pickerOptions=picker ? (catalog?.components ?? []).flatMap(part=>{
    if(part.category!==picker.category||part.id===picker.original?.component_id) return []
    const existing=pickerParts.find(item=>item.id===part.id)?.quantity??0
    const quantity=existing+(picker.original?.quantity??1)
    if(!offerFor(part.id,quantity)) return []
    if(compatibilityFilter) {
      const rest=pickerParts.filter(item=>item.id!==part.id&&item.id!==picker.original?.component_id&&
        !(part.category==='air'&&item.category==='aio')&&!(part.category==='aio'&&item.category==='air'))
      const baseline=compatibility(rest).critical
      const categoryContext=rest.filter(item=>item.category!==part.category)
      const candidate={...part,quantity}
      const newConflicts=compatibility([...rest,candidate]).critical.some(issue=>!baseline.includes(issue))
      const categoryBaseline=compatibility(categoryContext).critical
      const candidateConflicts=compatibility([...categoryContext,candidate]).critical.some(issue=>!categoryBaseline.includes(issue))
      if(newConflicts||candidateConflicts) return []
    }
    return [{part,quantity}]
  }) : []
  const title={home:'',builder:'PC configurator',builds:'Prebuilt PCs',components:'Components',repair:'PC repair',support:'Customer support',account:'Your account',cart:'Shopping cart',admin:'Administration'}
  const nav:[View,string][]=[['builder','PC Builder'],['builds','Prebuilt PCs'],['components','Components'],['repair','Repair Services']]
  return <>
    {catalog?.demo&&<div className="demo-banner"><span/> DEMONSTRATION STORE <i/> Sample pricing and availability <i/> Stripe test mode</div>}
    <header className="site-header"><div className="wrap header-inner">
      <a href="/" onClick={e=>{e.preventDefault();navigate('home')}} aria-label="Xodis Technologies home"><Logo/></a>
      <nav className={menu?'nav open':'nav'} aria-label="Main navigation">{nav.map(([key,label])=><a key={key} href={'/'+key} aria-current={view===key?'page':undefined} onClick={e=>{e.preventDefault();key==='components'?browse():navigate(key)}}>{label}</a>)}</nav>
      <div className="utilities">
        <button className="icon desktop-icon" aria-label="Search components" onClick={()=>browse()}><Search size={19}/></button>
        <button className="icon" aria-label="Toggle light and dark mode" onClick={()=>setLight(!light)}>{light?<Moon size={18}/>:<Sun size={18}/>}</button>
        <button className="icon" aria-label="Your account" onClick={()=>navigate('account')}><UserRound size={19}/></button>
        <button className="icon bag" aria-label={'Shopping cart, '+cart.length+' selections'} onClick={()=>navigate('cart')}><ShoppingBag size={19}/>{cart.length>0&&<b>{cart.length}</b>}</button>
        <button className="icon mobile-menu" aria-label={menu?'Close navigation':'Open navigation'} aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button>
      </div>
    </div></header>
    {loading?<main className="wrap page"><Empty><span className="spinner"/> Loading the Xodis catalog…</Empty></main>:loadError?<main className="wrap page"><Empty><p>{loadError}</p><button className="button" onClick={load}>Retry</button></Empty></main>:view==='home'?<main>
      <section className="hero"><div className="wrap hero-inner"><div className="hero-copy"><div className="hero-kicker"><span/> CUSTOM PC SYSTEMS</div>
        <h1>Built around<br/> <em>your performance.</em></h1>
        <p>From competitive gaming to demanding creative work, configure a PC around the hardware you want and the way you work.</p>
        <div className="actions"><button className="button primary" onClick={()=>navigate('builder')}>Start your build <ArrowRight size={18}/></button><button className="button secondary" onClick={()=>navigate('builds')}>Explore prebuilt PCs</button></div>
      </div><div className="hero-art" role="img" aria-label="Custom black desktop PC with blue illuminated cooling fans"></div></div></section>
      <div className="feature-strip"><div className="wrap features"><span><ShieldCheck/> Compatibility checked</span><span><CircuitBoard/> Hand-picked components</span><span><Wrench/> Assembly &amp; support</span><span><Zap/> Power draw estimates</span></div></div>
      <section className="wrap home-section"><div className="section-heading"><div><span className="overline">HARDWARE CATALOG</span><h2>Shop components</h2></div><button className="text-link" onClick={()=>browse()}>View all components <ArrowRight size={16}/></button></div>
        <div className="category-grid">{landingCategories.map(category=>{const Icon=icons[category];return <button key={category} className="category-card" onClick={()=>browse(category)}><Icon size={31} strokeWidth={1.4}/><span>{category==='ram'?'Memory':categories[category]+'s'}</span><ArrowRight size={16}/></button>})}</div>
      </section>
      <section className="wrap home-section end"><div className="repair-banner"><div><span className="overline">SERVICE &amp; SUPPORT</span><h2>Get your PC back in shape.</h2><p>Request diagnostics, a repair or a hardware upgrade.</p></div><button className="button secondary" onClick={()=>navigate('repair')}>Request a repair <ArrowRight size={16}/></button></div></section>
    </main>:<main className="wrap page"><div className="page-heading"><div className="overline">XODIS TECHNOLOGIES</div><h1>{title[view]}</h1></div>
      {notice&&<p className="notice" role="status">{notice}</p>}
      {view==='components'&&<><div className="toolbar"><label><Search size={18}/><input aria-label="Search components" type="search" value={search} placeholder="Search components" onChange={e=>setSearch(e.target.value)}/></label><select aria-label="Component category" value={filter} onChange={e=>setFilter(e.target.value as Category|'all')}><option value="all">All categories</option>{builderCategories.map(key=><option key={key} value={key}>{categories[key]}</option>)}</select></div><div className="product-grid">{catalog?.components.filter(part=>(filter==='all'||part.category===filter)&&[part.name,part.manufacturer,part.sku].join(' ').toLowerCase().includes(search.trim().toLowerCase())).map(part=>componentCard(part))}</div>{!catalog?.components.some(part=>(filter==='all'||part.category===filter)&&[part.name,part.manufacturer,part.sku].join(' ').toLowerCase().includes(search.trim().toLowerCase()))&&<Empty>No components match your search.</Empty>}</>}
      {view==='builds'&&<><p className="lead">Start with a complete configuration and customize any component.</p><div className="preset-grid">{catalog?.presets.map(preset=><article className="panel preset" key={preset.name}><div className="preset-art" aria-hidden="true"></div><span className="overline">{preset.kind}</span><h2>{preset.name}</h2><p>{preset.description}</p><button className="button primary" onClick={()=>{setParts(preset.ids.map(component_id=>({component_id,quantity:1})));setSaved(undefined);navigate('builder')}}>Configure {preset.name} <ArrowRight size={16}/></button></article>)}</div>{!catalog?.presets.length&&<Empty>No prebuilt configurations are available.</Empty>}</>}
      {(view==='builder'||view==='cart')&&<div className="split"><div>
        {view==='builder'?<><p className="lead">Choose your parts. Compatibility and price update as you go.</p>{builderCategories.map(key=>{
          const Icon=icons[key]
          const selected=(catalog?.components ?? []).filter(part=>part.category===key)
            .flatMap(part=>parts.filter(item=>item.component_id===part.id).map(item=>({part,item})))
          return <section className="build-section" key={key}>
            <div className="build-category"><Icon size={20}/><h2>{categories[key]}</h2>
              {(!selected.length||repeatableCategories.includes(key))&&<button className="button secondary small"
                aria-label={'Choose '+categories[key].toLowerCase()} aria-haspopup="dialog" onClick={()=>setPicker({category:key})}>Choose</button>}
            </div>
            {selected.map(({part,item})=><div className="build-selection" key={part.id}>
              <img src={partImage(part)} alt="" loading="lazy"/><span>{part.name}{item.quantity>1&&' × '+item.quantity}</span>
              <button className="button secondary small" aria-haspopup="dialog" aria-label={'Replace '+part.name}
                onClick={()=>setPicker({category:key,original:item})}>Replace</button>
              <button className="icon" aria-label={'Remove one '+part.name} onClick={()=>remove(part.id)}><Minus size={16}/></button>
            </div>)}
          </section>
        })}<div className="actions builder-tools">{parts.length>0&&<button className="button secondary" onClick={()=>exportBuild(parts,saved?.name??'Custom PC')}><Download size={17}/> Export build</button>}</div>
          {parts.length>0&&(account?<form className="panel save-form" key={saved?.id??'new'} onSubmit={save}><h2>Save configuration</h2><label>Build name<input name="name" maxLength={160} required defaultValue={saved?.name ?? 'My Xodis build'}/></label><label className="checkbox"><input type="checkbox" name="shared" defaultChecked={saved?.shared}/> Create a public share link</label><button className="button secondary" disabled={busy}>Save build</button>{saved?.shared&&<label>Share link<input readOnly value={location.origin+'/builder?share='+saved.id} onFocus={e=>e.currentTarget.select()}/></label>}</form>:<button className="text-link" onClick={()=>navigate('account')}>Sign in to save and share your build <ArrowRight size={16}/></button>)}
        </>:cart.length?<>{cart.map(item=>{const part=catalog?.components.find(p=>p.id===item.component_id);return <div className="panel cart-row" key={item.component_id}><div><h3>{part?.name ?? item.component_id}</h3><small>Quantity {item.quantity}</small></div><button className="icon" aria-label={'Remove one '+(part?.name??item.component_id)} onClick={()=>remove(item.component_id)}><Minus size={19}/></button></div>})}<button className="text-link" onClick={()=>{setParts(cart);setSaved(undefined);navigate('builder')}}>Edit configuration <ArrowRight size={16}/></button></>:<Empty><p>Your cart is empty.</p><button className="button primary" onClick={()=>navigate('builder')}>Build a PC <ArrowRight size={16}/></button></Empty>}
      </div><aside className="panel summary"><h2>{view==='cart'?'Order summary':'Build summary'}</h2>
        {quoteError?<p className="notice">{quoteError}</p>:quote?<><div className="power"><Zap size={17}/> {quote.validation.watts} W estimated <span>·</span> {quote.validation.recommended} W PSU suggested</div>
          <dl className="totals"><div><dt>Components</dt><dd>{money(quote.merchandise-quote.licensing)}</dd></div>{quote.licensing>0&&<div><dt>OS license</dt><dd>{money(quote.licensing)}</dd></div>}<div><dt>Assembly</dt><dd>{money(quote.assembly)}</dd></div><div><dt>Shipping</dt><dd>{money(quote.shipping)}</dd></div><div><dt>Tax estimate</dt><dd>{money(quote.tax)}</dd></div>{quote.discount>0&&<div><dt>Discount</dt><dd>−{money(quote.discount)}</dd></div>}<div className="total"><dt>Estimated total</dt><dd>{money(quote.total)}</dd></div></dl>
          {quote.validation.missing.length>0&&<p className="muted">Still needed: {quote.validation.missing.map(key=>categories[key]).join(', ')}.</p>}
          {quote.validation.critical.map(message=><p className="issue" key={message}>{message}</p>)}
          {quote.validation.warnings.map(message=><p className="warning" key={message}>{message}</p>)}
          {quote.lines.length>0&&<details className="quote-sources"><summary>Price sources</summary>{quote.lines.filter(line=>line.offer).map(line=><p className="muted" key={line.id}>{line.name} · {line.offer!.supplier} · {line.offer!.source==='demo'?'Demo':line.offer!.source==='manual'?'Manually recorded':'Supplier-reported'} · {date(line.offer!.observed_at)}</p>)}</details>}
          {quote.lines.filter(line=>!line.offer).map(line=><div className="issue" key={line.id}><strong>{line.name} is unavailable.</strong>{alternatives(line).map(part=><button className="text-link alternative" key={part.id} onClick={()=>replacePart(line.id,part.id)}>Replace with {part.name} <ArrowRight size={14}/></button>)}<button className="text-link alternative" onClick={()=>browse(line.category)}>Browse {categories[line.category].toLowerCase()} options</button></div>)}
          {quote.checkout&&<p className="success"><Check size={16}/> Configuration passed compatibility and stock checks.</p>}
          {quote.available&&!quote.sufficientMargin&&!quote.validation.missing.length&&<p className="issue">Current pricing cannot support this order.</p>}
        </>:<p className="muted">Calculating estimate…</p>}
        {view==='builder'?<button className="button primary wide" disabled={!quote?.checkout} onClick={()=>{setCart(parts);setApplied('');setDiscount('');navigate('cart')}}>Add configuration to cart <ArrowRight size={17}/></button>:<>
          <form className="discount" onSubmit={e=>{e.preventDefault();setApplied(discount.trim())}}><input aria-label="Discount code" placeholder="Discount code" value={discount} onChange={e=>setDiscount(e.target.value)} maxLength={32}/><button className="button secondary small">Apply</button></form>
          {!catalog?.checkoutEnabled?<p className="muted">Stripe test checkout is unavailable on this instance.</p>:!account?<button className="button primary wide" onClick={()=>navigate('account')}>Sign in to check out</button>:<button className="button primary wide" disabled={busy||!quote?.checkout} onClick={checkout}>Continue to Stripe test checkout</button>}
        </>}
      </aside></div>}
      {(view==='repair'||view==='support')&&<form className="panel form" onSubmit={service}><h2>{view==='repair'?'Request an appointment':'Send a support request'}</h2><p className="muted">{view==='repair'?'Choose a preferred time in your local timezone and describe the issue.':'Tell us how we can help.'}</p><label>Email<input name="email" type="email" required defaultValue={account?.email}/></label>{view==='repair'&&<label>Preferred date and time<input name="preferred_at" type="datetime-local" required/></label>}<label>{view==='repair'?'Describe your PC issue':'Message'}<textarea name="message" rows={5} minLength={10} maxLength={3000} required/></label><button className="button primary" disabled={busy}>Submit request <ArrowRight size={17}/></button></form>}
      {view==='account'&&(!account?<form className="panel form" onSubmit={authenticate}><h2>{register?'Create an account':'Sign in'}</h2><label>Email<input name="email" type="email" autoComplete="email" required/></label><label>Password<input name="password" type="password" minLength={12} maxLength={128} autoComplete={register?'new-password':'current-password'} required/></label><button className="button primary" disabled={busy}>{register?'Register':'Sign in'} <ArrowRight size={17}/></button><button type="button" className="text-link" onClick={()=>setRegister(!register)}>{register?'Already registered? Sign in':'Create an account'}</button></form>:<>
        {location.search.includes('checkout=success')&&<p className="notice">Stripe returned you to Xodis. Payment confirmation appears here after webhook processing.</p>}
        <div className="panel account-bar"><strong>{account.email}</strong><div className="actions">{cart.length>0&&<button className="button secondary small" onClick={()=>navigate('cart')}>Return to cart</button>}{account.role==='admin'&&<button className="button secondary small" onClick={()=>navigate('admin')}>Admin dashboard</button>}<button className="button secondary small" onClick={()=>void run(async()=>{await api('/logout','POST');setAccount(null);setOrders([]);setBuilds([])})}>Sign out</button></div></div>
        <div className="split"><section className="panel"><h2>Order history</h2>{orders.length?orders.map(order=><button className="list-row" key={order.id} onClick={()=>setOrderId(order.id)}><span>{date(order.created_at)}<small>{stages[order.stage]}</small></span><strong>{money(order.total)}</strong><ArrowRight size={15}/></button>):<p className="muted">No orders yet.</p>}
          {activeOrder&&<ol className="timeline">{stages.map((stage,index)=><li className={index<=activeOrder.stage?'done':''} key={stage}>{stage}{activeOrder.events.find(event=>event.stage===index)&&<small>{date(activeOrder.events.find(event=>event.stage===index)!.created_at)}</small>}</li>)}</ol>}
        </section><section className="panel"><h2>Saved builds</h2>{builds.length?builds.map(build=><button className="list-row" key={build.id} onClick={()=>void run(async()=>{const result=await api<Saved>('/builds/'+build.id);setSaved(result);setParts(result.parts);navigate('builder')})}>{build.name}<ArrowRight size={15}/></button>):<p className="muted">No saved builds yet.</p>}</section></div>
      </>)}
      {view==='admin'&&(account?.role==='admin'?<Admin components={catalog?.components??[]} onCatalogChange={reloadCatalog}/>:<Empty><p>Administrator sign-in required.</p><button className="button secondary" onClick={()=>navigate('account')}>Go to account</button></Empty>)}
    </main>}
    {view==='builder'&&picker&&<PartPicker title={(picker.original?'Replace ':'Choose ')+categories[picker.category].toLowerCase()} onClose={()=>setPicker(null)}>
      <div className="parts-filter"><label className="checkbox"><input type="checkbox" checked={compatibilityFilter}
        onChange={event=>setCompatibilityFilter(event.target.checked)}/> Show compatible parts only</label>
        <small>{compatibilityFilter?'Filtered against your selected hardware.':'Showing all available parts. Checkout still checks compatibility.'}</small>
      </div>
      {pickerOptions.length?<div className="product-grid">{pickerOptions.map(({part,quantity})=>componentCard(part,
        <button className="button secondary small" disabled={quantity>8}
          aria-label={(picker.original?'Replace with ':'Choose ')+part.name}
          onClick={event=>{
            event.currentTarget.closest('dialog')?.close()
            if(picker.original) replacePart(picker.original.component_id,part.id)
            else add(part)
          }}>{quantity>8?'Quantity limit':picker.original?'Replace with this part':'Choose this part'}</button>,
        quantity))}</div>:<Empty>{compatibilityFilter?'No compatible parts are available. Turn off the compatibility filter to see all options.':'No parts are currently available in this category.'}</Empty>}
    </PartPicker>}
    <footer><div className="wrap footer-inner"><Logo/><small>© {new Date().getFullYear()} Xodis Technologies</small><button className="text-link" onClick={()=>navigate('support')}>Contact support <ArrowRight size={15}/></button><button className="icon" aria-label="Scroll to top" onClick={()=>window.scrollTo({top:0,behavior:'smooth'})}><ArrowDown className="up" size={19}/></button></div></footer>
  </>
}
createRoot(document.getElementById('root')!).render(<App/>)
