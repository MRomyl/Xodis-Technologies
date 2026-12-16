import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDown, ArrowRight, Box, Check, CircuitBoard, Cpu, Download, Fan, HardDrive, Layers, Menu, Microchip, Minus, Monitor, Moon, Power, Search, ShieldCheck, ShoppingBag, Sun, UserRound, Wrench, X, Zap } from 'lucide-react'
import { categories, presets, stages, type Category, type Component, type Selection,type SupplierBundle } from '../server/catalog.js'
import type { Quote } from '../server/pricing.js'
import { CatalogBrowser } from './catalog-browser.js'
import { ComponentImage } from './component-image.js'
import { Products } from './products.js'
import { PortfolioDashboard,ServiceHistory } from './portfolio.js'
import { api, downloadDocument, money, date, errorText } from './api.js'
import './style.css'

const Admin=lazy(()=>import('./admin.js').then(({Admin})=>({default:Admin})))
const Recommendations=lazy(()=>import('./recommendations.js').then(({Recommendations})=>({default:Recommendations})))

type Account = {id:string;email:string;role:'customer'|'admin'|'demo-admin'}
type Catalog = { components:Component[];bundles:SupplierBundle[];suppliers:{id:string;name:string}[];presets:typeof presets;demo:boolean;portfolio:boolean;localAdminLogin?:boolean;checkoutEnabled:boolean }
type Saved = { id:string;name:string;shared:boolean;parts:Selection }
type Order = { id:string;stage:number;total:number;created_at:string;paid_at?:string;payment_mode?:string;events:{stage:number;created_at:string}[] }
type View = 'home'|'builder'|'builds'|'components'|'repair'|'support'|'account'|'cart'|'admin'|'products'|'compare'|'not-found'
const icons = { cpu:Cpu,gpu:Microchip,motherboard:CircuitBoard,ram:Layers,nvme:HardDrive,sata:HardDrive,psu:Power,case:Box,air:Fan,aio:Fan,fan:Fan,os:Monitor,thermal:Fan,accessory:Box,network:CircuitBoard,monitor:Monitor,peripheral:Box }
const builderGroups: {id:string;name:string;categories:Category[];guidance:string}[] = [
  {id:'core',name:'Core Components',categories:['cpu','motherboard','ram','gpu','psu'],
    guidance:'Start with a processor, then choose a motherboard with the same socket and memory that matches the board. Add a graphics card if your build needs one, then use the PSU recommendation in the summary to choose a power supply.'},
  {id:'storage',name:'Storage',categories:['nvme','sata'],
    guidance:'Choose at least one drive for your operating system and files. An NVMe drive fits a supported M.2 slot. A SATA drive can be added if your board and case have room.'},
  {id:'case',name:'Case & Accessories',categories:['case','fan','accessory'],
    guidance:'Choose a case that fits your motherboard and graphics card. Check how many fans come with the case before adding extras. Case accessories are optional.'},
  {id:'cooling',name:'CPU Cooling',categories:['air','aio','thermal'],
    guidance:'Choose an air or liquid CPU cooler that supports your processor socket. Check the air cooler height or liquid radiator size against your case. Check whether the cooler already includes thermal paste.'},
  {id:'expansion',name:'Expansion & Networking',categories:['network'],
    guidance:'This step is optional. Add a network card if you need Wi-Fi or Ethernet that your motherboard does not already provide. Check for a free expansion slot.'},
  {id:'software',name:'Operating System & Peripherals',categories:['os','monitor','peripheral'],
    guidance:'Add an operating system license, monitor, keyboard, or other peripherals if you need them. You can skip this step if you already have what you need.'},
]
const repeatableCategories: Category[] = ['nvme','sata','fan','ram','thermal','accessory','network','monitor','peripheral']
const landingCategories: Category[] = ['cpu','gpu','motherboard','ram']
const views: View[] = ['home','builder','builds','components','repair','support','account','cart','admin','products','compare']
const currentView=()=> {
  const [segment,id,...rest]=location.pathname.split('/').filter(Boolean)
  if(!segment) return 'home'
  if(segment==='contact'&&!id) return 'support'
  if(segment==='products'&&id&&!rest.length) return 'products'
  return !id&&segment!=='products'&&views.includes(segment as View)?segment as View:'not-found'
}
function localParts(key:string):Selection {
  try {
    const items: unknown=JSON.parse(localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(items)) return []
    return items.filter(item=>item && typeof item.component_id==='string' && Number.isInteger(item.quantity) && item.quantity>=1 && item.quantity<=8)
  } catch { return [] }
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
  const [productIds,setProductIds]=useState<string[]>(()=>location.pathname.startsWith('/products/')?[location.pathname.split('/')[2]].filter(Boolean):[])
  const [compareIds,setCompareIds]=useState<string[]>(()=>{
    const ids=(new URLSearchParams(location.search).get('ids')??sessionStorage.getItem('xodis_compare')??'').split(',')
    return [...new Set(ids.filter(id=>/^[a-z0-9-]{1,80}$/.test(id)))].slice(0,4)
  })
  useEffect(()=>{sessionStorage.setItem('xodis_compare',compareIds.join(','))},[compareIds])
  const [filter,setFilter]=useState<Category|'all'>('all')
  const [catalog,setCatalog]=useState<Catalog>()
  const [loading,setLoading]=useState(true)
  const [loadError,setLoadError]=useState('')
  const [account,setAccount]=useState<Account|null>(null)
  const [parts,setParts]=useState(()=>localParts('xodis_build'))
  const [cart,setCart]=useState(()=>localParts('xodis_cart'))
  const [saved,setSaved]=useState<Saved>()
  const [picker,setPicker]=useState<{category:Category;original?:Selection[number];inStock?:boolean}|null>(null)
  const [guidedBuild,setGuidedBuild]=useState(()=>localStorage.getItem('xodis_builder_guidance')==='true')
  const [guidanceStep,setGuidanceStep]=useState(0)
  const guidanceHeading=useRef<HTMLHeadingElement>(null)
  const currentGroup=builderGroups[guidanceStep]
  const visibleGroups=guidedBuild?(currentGroup?[currentGroup]:[]):builderGroups
  useEffect(()=>{localStorage.setItem('xodis_builder_guidance',String(guidedBuild))},[guidedBuild])
  useEffect(()=>{
    if(view==='builder'&&guidedBuild) guidanceHeading.current?.focus()
  },[view,guidedBuild,guidanceStep])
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
  const selectedIds=[...new Set([...parts,...cart].map(item=>item.component_id))].sort().join(',')
  const reloadCatalog=()=>api<Catalog>('/catalog?ids='+encodeURIComponent(selectedIds)).then(setCatalog)
  useEffect(()=>{
    if(!selectedIds) return
    let active=true
    void api<Catalog>('/catalog?ids='+encodeURIComponent(selectedIds)).then(result=>{
      if(active) setCatalog(previous=>previous?{...result,components:[...previous.components.filter(part=>!result.components.some(entry=>entry.id===part.id)),...result.components]}:result)
    }).catch(error=>{if(active)setNotice(errorText(error))})
    return ()=>{active=false}
  },[selectedIds])
  function load() {
    setLoading(true);setLoadError('')
    Promise.all([reloadCatalog(),api<Account|null>('/account').then(setAccount)]).catch(error=>setLoadError(errorText(error))).finally(()=>setLoading(false))
  }
  function navigate(next:View,path=next==='home'?'/':'/'+next) {
    history.pushState(null,'',path)
    setView(next);setMenu(false);setPicker(null);setNotice('');if(next!==view){setQuote(undefined);setQuoteError('')}
    window.scrollTo(0,0)
  }
  useEffect(()=>{
    load()
    const update=()=>{
      setView(currentView());setMenu(false);setPicker(null);setNotice('')
      if(currentView()==='products')setProductIds([location.pathname.split('/')[2]].filter(Boolean))
      if(currentView()==='compare')setCompareIds([...new Set((new URLSearchParams(location.search).get('ids')??'').split(',').filter(id=>/^[a-z0-9-]{1,80}$/.test(id)))].slice(0,4))
    }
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
    if(view!=='account'||!account||account.role==='demo-admin') return
    void Promise.all([api<Saved[]>('/builds').then(setBuilds),api<Order[]>('/orders').then(setOrders)]).catch(error=>setNotice(errorText(error)))
  },[view,account])
  function browse(category:Category|'all'='all') {setFilter(category);navigate('components')}
  function remember(part:Component) {
    setCatalog(previous=>previous&&{...previous,components:[...previous.components.filter(item=>item.id!==part.id),part]})
  }
  function conflictingCooler(category:Category,selection=parts) {
    const opposite=category==='air'?'aio':category==='aio'?'air':null
    return opposite?catalog?.components.find(part=>part.category===opposite&&selection.some(item=>item.component_id===part.id)):undefined
  }
  function add(part:Component) {
    if(conflictingCooler(part.category)) return
    remember(part)
    setParts(previous=>{
      if(conflictingCooler(part.category,previous)) return previous
      const repeatable=repeatableCategories.includes(part.category)
      const existing=previous.find(item=>item.component_id===part.id)
      if(existing) return repeatable ? previous.map(item=>item===existing?{...item,quantity:Math.min(8,item.quantity+1)}:item):previous
      const retained = repeatable ? previous : previous.filter(item => {
        const category = catalog?.components.find(component => component.id === item.component_id)?.category
        return category!==part.category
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
      const result=await api<Saved>('/builds','POST',{id:(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='duplicate'?undefined:saved?.id,name:data.get('name'),shared:data.has('shared'),parts})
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
  function compare(part:Component) {
    if(compareIds.length===4&&!compareIds.includes(part.id)){setNotice('You can compare up to four components.');return}
    const updated=compareIds.includes(part.id)?compareIds.filter(id=>id!==part.id):[...compareIds,part.id]
    setCompareIds(updated)
    if(view==='compare') history.replaceState(null,'','/compare?ids='+updated.join(','))
  }
  function simulateCheckout() {
    void run(async()=>{
      if(!quote) return
      const result=await api<{id:string}>('/checkout/simulate','POST',{parts:cart,code:applied,expectedTotal:quote.total,requestId:crypto.randomUUID()})
      setOrderId(result.id);navigate('account','/account?checkout=simulation')
    })
  }
  function service(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form=event.currentTarget,data=new FormData(form), preferred=data.get('preferred_at')
    void run(async()=>{
      await api('/service','POST',{kind:view,email:data.get('email'),message:data.get('message'),preferred_at:preferred?new Date(String(preferred)).toISOString():undefined})
      form.reset();setNotice(view==='repair'?'Repair request received. Your time is pending confirmation.':'Support request received.')
    })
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
  const title={home:'',builder:'PC configurator',builds:'Prebuilt PCs',components:'Components',repair:'PC repair',support:'Contact Us',account:'Your account',cart:'Shopping cart',admin:'Administration',products:'Product details',compare:'Compare components','not-found':'Page not found'}
  const nav:[View,string][]=[['builder','PC Builder'],['builds','Prebuilt PCs'],['components','Components'],['repair','Repair Services']]
  return <>
    <a href="#main-content" className="skip-link">Skip to content</a>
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
    {loading?<main id="main-content" tabIndex={-1} className="wrap page"><Empty><span className="spinner"/> Loading the Xodis catalog…</Empty></main>:loadError?<main id="main-content" tabIndex={-1} className="wrap page"><Empty><p>{loadError}</p><button className="button" onClick={load}>Retry</button></Empty></main>:view==='home'?<main id="main-content" tabIndex={-1}>
      <section className="hero"><div className="wrap hero-inner"><div className="hero-copy"><div className="hero-kicker"><span/> CUSTOM PC SYSTEMS</div>
        <h1>Built around<br/> <em>your performance.</em></h1>
        <p>From competitive gaming to demanding creative work, configure a PC around the hardware you want and the way you work.</p>
        <div className="actions"><button className="button primary" onClick={()=>navigate('builder')}>Start your build <ArrowRight size={18}/></button><button className="button secondary" onClick={()=>navigate('builds')}>Find a build by budget</button></div>
      </div><div className="hero-art" role="img" aria-label="Custom black desktop PC with blue illuminated cooling fans"></div></div></section>
      <div className="feature-strip"><div className="wrap features"><span><ShieldCheck/> Compatibility checked</span><span><CircuitBoard/> Hand-picked components</span><span><Wrench/> Assembly &amp; support</span><span><Zap/> Power draw estimates</span></div></div>
      <section className="wrap home-section"><h2>Shop PCs and services</h2><div className="product-grid home-options">
        {([['Gaming PCs','Browse configurations for gaming at 1080p, 1440p, and 4K.','builds','/builds?workload=gaming'],['Workstations','Explore configurations for development and content creation.','builds','/builds?workload=creation'],['Custom builds','Choose your own parts and check fit, power, and cost.','builder','/builder'],['Repair services','Request diagnostics, hardware upgrades, or repairs.','repair','/repair']] as const).map(([name,description,target,path])=>
          <article className="panel" key={name}><h3>{name}</h3><p>{description}</p><a className="text-link" href={path} onClick={event=>{event.preventDefault();navigate(target,path)}}>Explore {name.toLowerCase()} <ArrowRight size={15}/></a></article>)}
      </div></section>
      <section className="wrap home-section"><div className="section-heading"><div><span className="overline">HARDWARE CATALOG</span><h2>Shop components</h2></div><button className="text-link" onClick={()=>browse()}>View all components <ArrowRight size={16}/></button></div>
        <div className="category-grid">{landingCategories.map(category=>{const Icon=icons[category];return <button key={category} className="category-card" onClick={()=>browse(category)}><Icon size={31} strokeWidth={1.4}/><span>{category==='ram'?'Memory':categories[category]+'s'}</span><ArrowRight size={16}/></button>})}</div>
      </section>
      <section className="wrap home-section end"><div className="repair-banner"><div><span className="overline">SERVICE &amp; SUPPORT</span><h2>Get your PC back in shape.</h2><p>Request diagnostics, a repair or a hardware upgrade.</p></div><button className="button secondary" onClick={()=>navigate('repair')}>Request a repair <ArrowRight size={16}/></button></div></section>
    </main>:<main id="main-content" tabIndex={-1} className="wrap page"><div className="page-heading"><div className="overline">XODIS TECHNOLOGIES</div><h1>{title[view]}</h1></div>
      {notice&&<p className="notice" role="status">{notice}</p>}
      {view==='not-found'&&<Empty><p>That page is unavailable.</p><button className="button primary" onClick={()=>navigate('home')}>Return to homepage</button></Empty>}
      {(view==='components'||view==='products')&&compareIds.length>0&&<div className="compare-summary">
        <button className="button secondary" onClick={()=>navigate('compare','/compare?ids='+compareIds.join(','))}>Compare {compareIds.length} of 4 selected</button>
      </div>}
      {(view==='products'||view==='compare')&&<Products ids={view==='products'?productIds:compareIds} comparison={view==='compare'}
        onCompare={compare} onAdd={add} canAdd={part=>!conflictingCooler(part.category)}/>}
      {view==='components'&&<CatalogBrowser key={filter} category={filter==='all'?undefined:filter} suppliers={catalog?.suppliers??[]} action={item=>{
        const conflict=conflictingCooler(item.category)
        return <div className="product-actions"><button className="button secondary small" disabled={Boolean(conflict)} title={conflict?'Remove '+conflict.name+' first.':undefined}
          onClick={()=>add(item)}>{conflict?'Remove current cooler first':'Add to Build'}</button>
          <button className="button secondary small" aria-pressed={compareIds.includes(item.id)} onClick={()=>compare(item)}>Compare</button>
          <a href={'/products/'+item.id} className="text-link" onClick={event=>{event.preventDefault();setProductIds([item.id]);navigate('products','/products/'+item.id)}}>Product page</a></div>
      }}/>}
      {view==='builds'&&<><p className="lead">Start with a complete configuration and customize any component.</p><div className="preset-grid">{catalog?.presets.map(preset=><article className="panel preset" key={preset.name}><div className="preset-art" aria-hidden="true"></div><span className="overline">{preset.kind}</span><h2>{preset.name}</h2><p>{preset.description}</p><button className="button primary" onClick={()=>{setParts(preset.ids.map(component_id=>({component_id,quantity:1})));setSaved(undefined);navigate('builder')}}>Configure {preset.name} <ArrowRight size={16}/></button></article>)}</div>{!catalog?.presets.length&&<Empty>No prebuilt configurations are available.</Empty>}</>}
      {view==='builds'&&<Suspense fallback={<p className="muted" role="status">Loading the recommendation wizard…</p>}>
        <Recommendations key={location.search} onBuild={selection=>{setParts(selection);setSaved(undefined);navigate('builder')}}/>
      </Suspense>}
      {(view==='builder'||view==='cart')&&<div className="split"><div>
        {view==='builder'?<>
          <div className="builder-mode">
            <p className="lead">Choose your parts. Compatibility and price update as you go.</p>
            <label className="checkbox"><input type="checkbox" checked={guidedBuild}
              onChange={event=>setGuidedBuild(event.target.checked)}/> Guided build</label>
          </div>
          {guidedBuild&&<div className="panel builder-guidance">
            <div className="builder-guidance-progress"><span>Step {guidanceStep+1} of {builderGroups.length+1}</span>
              <progress aria-label="Build guide progress" value={guidanceStep+1} max={builderGroups.length+1}/></div>
            <h2 id="builder-guidance-heading" ref={guidanceHeading} tabIndex={-1}>{currentGroup?.name??'Review your build'}</h2>
            <p>{currentGroup?.guidance??'Check the parts, estimated total, and compatibility notes in your build summary before adding it to the cart.'}</p>
            {!currentGroup&&<a className="text-link" href="#build-summary">Go to build summary <ArrowRight size={15}/></a>}
          </div>}
          {catalog?.bundles?.length?<section className="panel" aria-label="Micro Center bundle options"><h2>Micro Center bundles</h2>{catalog.bundles.map(bundle=>{
            const ids=[bundle.cpu_id,bundle.motherboard_id,bundle.ram_id]
            return <article className="admin-record" key={bundle.id}><div><strong>{bundle.label}</strong>
              <p>{bundle.location} · {money(bundle.price)} supplier price · {bundle.source==='manual'?'Manual observation':'Authorized observation'} · {date(bundle.observed_at)}</p>
              <small>{ids.map(id=>catalog.components.find(part=>part.id===id)?.name??id).join(' + ')}</small></div>
              <button className="button secondary small" onClick={()=>setParts(previous=>[
                ...previous.filter(item=>!catalog.components.some(part=>part.id===item.component_id&&['cpu','motherboard','ram'].includes(part.category))),
                ...ids.map(component_id=>({component_id,quantity:1})),
              ])}>Use bundle components</button></article>
          })}<p className="muted">Quotes apply the combined price when it lowers the parts cost or supplies an otherwise unavailable component.</p></section>:null}
          {visibleGroups.map(group=><section className="build-group" key={group.id} aria-labelledby={guidedBuild?'builder-guidance-heading':'build-group-'+group.id}>
          {!guidedBuild&&<h2 id={'build-group-'+group.id}>{group.name}</h2>}
          {group.categories.map(key=>{
            const Icon=icons[key]
            const conflict=conflictingCooler(key)
            const selected=(catalog?.components ?? []).filter(part=>part.category===key)
              .flatMap(part=>parts.filter(item=>item.component_id===part.id).map(item=>({part,item})))
            return <section className="build-section" key={key}>
              <div className="build-category"><Icon size={20}/><div className="build-category-copy"><h3>{categories[key]}</h3>
                {conflict&&<small id={'cooler-conflict-'+key}>Remove the {categories[conflict.category].toLowerCase()} to choose this cooler type.</small>}</div>
                {(!selected.length||repeatableCategories.includes(key))&&<button className="button secondary small"
                  aria-label={'Choose '+categories[key].toLowerCase()} aria-haspopup="dialog" disabled={Boolean(conflict)}
                  aria-describedby={conflict?'cooler-conflict-'+key:undefined} onClick={()=>setPicker({category:key})}>Choose</button>}
              </div>
              {selected.map(({part,item})=>{
                const line=quote?.lines.find(line=>line.id===part.id&&line.quantity===item.quantity)
                return <div className="build-selection" key={part.id}>
                  <ComponentImage part={part} thumbnail/>
                  <div className="build-selection-details">
                    <span>{part.name}{item.quantity>1&&' × '+item.quantity}</span>
                    {line?.offer?<strong>{money(line.amount)}{line.offer.source==='demo'&&<small> · Demo</small>}</strong>:
                      <small>{line||quoteError?'Price unavailable':'Calculating price…'}</small>}
                  </div>
                  <button className="button secondary small" disabled={Boolean(conflict)} aria-haspopup="dialog" aria-label={'Replace '+part.name}
                    onClick={()=>setPicker({category:key,original:item})}>Replace</button>
                  <button className="icon" aria-label={'Remove one '+part.name} onClick={()=>remove(part.id)}><Minus size={16}/></button>
                </div>
              })}
            </section>
          })}
        </section>)}
          {guidedBuild&&<div className="actions builder-guidance-nav" role="group" aria-label="Build guide steps">
            <button className="button secondary" type="button" disabled={guidanceStep===0} onClick={()=>setGuidanceStep(step=>step-1)}>Back</button>
            {currentGroup&&<button className="button primary" type="button" onClick={()=>setGuidanceStep(step=>step+1)}>Next <ArrowRight size={16}/></button>}
          </div>}
          <div className="actions builder-tools">{parts.length>0&&<button className="button secondary" onClick={()=>exportBuild(parts,saved?.name??'Custom PC')}><Download size={17}/> Export build</button>}</div>
          {parts.length>0&&(account?<form className="panel save-form" key={saved?.id??'new'} onSubmit={save}><h2>Save configuration</h2><label>Build name<input name="name" maxLength={160} required defaultValue={saved?.name ?? 'My Xodis build'}/></label><label className="checkbox"><input type="checkbox" name="shared" defaultChecked={saved?.shared}/> Create a public share link</label><div className="actions"><button className="button secondary" disabled={busy}>Save build</button>{saved&&<button className="button secondary" value="duplicate" disabled={busy}>Save as a copy</button>}</div>{saved?.shared&&<label>Share link<input readOnly value={location.origin+'/builder?share='+saved.id} onFocus={e=>e.currentTarget.select()}/></label>}</form>:<button className="text-link" onClick={()=>navigate('account')}>Sign in to save and share your build <ArrowRight size={16}/></button>)}
        </>:cart.length?<>{cart.map(item=>{const part=catalog?.components.find(p=>p.id===item.component_id);return <div className="panel cart-row" key={item.component_id}><div><h3>{part?.name ?? item.component_id}</h3><small>Quantity {item.quantity}</small></div><button className="icon" aria-label={'Remove one '+(part?.name??item.component_id)} onClick={()=>remove(item.component_id)}><Minus size={19}/></button></div>})}<button className="text-link" onClick={()=>{setParts(cart);setSaved(undefined);navigate('builder')}}>Edit configuration <ArrowRight size={16}/></button></>:<Empty><p>Your cart is empty.</p><button className="button primary" onClick={()=>navigate('builder')}>Build a PC <ArrowRight size={16}/></button></Empty>}
      </div><aside id="build-summary" className="panel summary"><h2>{view==='cart'?'Order summary':'Build summary'}</h2>
        {quoteError?<p className="notice">{quoteError}</p>:quote?<><div className="power"><Zap size={17}/> {quote.validation.watts} W estimated <span>·</span> {quote.validation.recommended} W PSU suggested</div>
          {quote.lines.length>0&&<ul className="summary-parts">{quote.lines.map(line=><li key={line.id}><span>{line.name} × {line.quantity}</span><strong>{line.offer?money(line.amount):'Unpriced'}</strong></li>)}</ul>}
          <dl className="totals"><div><dt>{quote.available?'Component cost':'Priced components'}</dt><dd>{money(quote.merchandise-quote.markup)}</dd></div><div><dt>Business markup</dt><dd>{money(quote.markup)}</dd></div><div><dt>Assembly</dt><dd>{money(quote.assembly)}</dd></div><div><dt>Shipping</dt><dd>{money(quote.shipping)}</dd></div><div><dt>Tax estimate</dt><dd>{money(quote.tax)}</dd></div>{quote.discount>0&&<div><dt>Discount</dt><dd>−{money(quote.discount)}</dd></div>}<div className="total"><dt>Estimated total</dt><dd>{money(quote.total)}</dd></div></dl>
          {quote.validation.missing.length>0&&<p className="muted">Still needed: {quote.validation.missing.map(key=>categories[key]).join(', ')}.</p>}
          {quote.validation.critical.map(message=><p className="issue" key={message}>{message}</p>)}
          {quote.validation.unknown?.map(message=><p className="warning" key={message}>{message}</p>)}
          {quote.validation.warnings.map(message=><p className="warning" key={message}>{message}</p>)}
          {quote.lines.length>0&&<details className="quote-sources"><summary>Price sources</summary>{quote.lines.filter(line=>line.offer).map(line=><p className="muted" key={line.id}>{line.name} · {line.offer!.supplier} · {line.offer!.source==='demo'?'Demo':line.offer!.source==='manual'?'Manually recorded':'Supplier-reported'} · {date(line.offer!.observed_at)}</p>)}</details>}
          {quote.lines.filter(line=>!line.offer||line.enabled===false).map(line=><div className="issue" key={line.id}><strong>{line.name} is unavailable.</strong><button className="text-link alternative" onClick={()=>{
            if(view==='cart'){setParts(cart);setSaved(undefined);navigate('builder')}
            setPicker({category:line.category,original:{component_id:line.id,quantity:line.quantity},inStock:true})
          }}>Find a replacement</button></div>)}
          {quote.checkout&&<p className="success"><Check size={16}/> Configuration passed compatibility and stock checks.</p>}
          {quote.available&&!quote.sufficientMargin&&!quote.validation.missing.length&&<p className="issue">Current pricing cannot support this order.</p>}
        </>:<p className="muted">Calculating estimate…</p>}
        {quote?.bundle&&<p className="success">Combined Micro Center purchase: {quote.bundle.label} · {quote.bundle.location}</p>}
        {quote&&activeParts.length>0&&<button className="button secondary wide quote-download" disabled={busy}
          onClick={()=>void run(()=>downloadDocument('/quote/document','xodis-quote.pdf',{parts:activeParts,code:view==='cart'?applied:undefined}))}>Download quote</button>}
        {view==='builder'?<button className="button primary wide" disabled={!quote?.checkout} onClick={()=>{setCart(parts);setApplied('');setDiscount('');navigate('cart')}}>Add configuration to cart <ArrowRight size={17}/></button>:<>
          <form className="discount" onSubmit={e=>{e.preventDefault();setApplied(discount.trim())}}><input aria-label="Discount code" placeholder="Discount code" value={discount} onChange={e=>setDiscount(e.target.value)} maxLength={32}/><button className="button secondary small">Apply</button></form>
          {!account&&(catalog?.portfolio||catalog?.checkoutEnabled)?<button className="button primary wide" onClick={()=>navigate('account')}>Sign in to check out</button>:null}
          {account?.role!=='demo-admin'&&account&&catalog?.checkoutEnabled&&<button className="button primary wide" disabled={busy||!quote?.checkout} onClick={checkout}>Continue to Stripe test checkout</button>}
          {account?.role!=='demo-admin'&&account&&catalog?.portfolio&&<button className="button secondary wide" disabled={busy||!quote?.checkout} onClick={simulateCheckout}>Simulate checkout</button>}
          {!catalog?.checkoutEnabled&&!catalog?.portfolio&&<p className="muted">Stripe test checkout is unavailable on this instance.</p>}
        </>}
      </aside></div>}
      {(view==='repair'||view==='support')&&<form className="panel form" onSubmit={service}><h2>{view==='repair'?'Request an appointment':'Send a support request'}</h2><p className="muted">{view==='repair'?'Choose a preferred time in your local timezone and describe the issue.':'Tell us how we can help.'}</p><label>Email<input name="email" type="email" required defaultValue={account?.email}/></label>{view==='repair'&&<label>Preferred date and time<input name="preferred_at" type="datetime-local" required/></label>}<label>{view==='repair'?'Describe your PC issue':'Message'}<textarea name="message" rows={5} minLength={10} maxLength={3000} required/></label><button className="button primary" disabled={busy}>Submit request <ArrowRight size={17}/></button></form>}
      {view==='cart'&&catalog?.portfolio&&<p className="muted">Simulation creates a test order. It does not submit a payment or notify a supplier.</p>}
      {view==='account'&&catalog?.portfolio&&!account&&<div className="panel portfolio-login"><p>Explore the recruiter dashboard with a read-only demo account.</p>
        <button className="button secondary" disabled={busy} onClick={()=>void run(async()=>{setAccount(await api<Account>('/demo/login','POST'));navigate('admin')})}>Open recruiter demo</button></div>}
      {view==='account'&&(!account?<form className="panel form" onSubmit={authenticate}><h2>{register?'Create an account':'Sign in'}</h2><label>{register||!catalog?.localAdminLogin?'Email':'Email or username'}<input name="email" type={register||!catalog?.localAdminLogin?'email':'text'} autoComplete={register?'email':'username'} autoCapitalize="none" required/></label><label>Password<input name="password" type="password" minLength={register?12:undefined} maxLength={128} autoComplete={register?'new-password':'current-password'} required/></label><button className="button primary" disabled={busy}>{register?'Register':'Sign in'} <ArrowRight size={17}/></button><button type="button" className="text-link" onClick={()=>setRegister(!register)}>{register?'Already registered? Sign in':'Create an account'}</button></form>:<>
        {location.search.includes('checkout=success')&&<p className="notice">Stripe returned you to Xodis. Payment confirmation appears here after webhook processing.</p>}
        {location.search.includes('checkout=simulation')&&<p className="notice" role="status">Simulated checkout complete. No payment was taken.</p>}
        <div className="panel account-bar"><strong>{account.email}</strong><div className="actions">{cart.length>0&&<button className="button secondary small" onClick={()=>navigate('cart')}>Return to cart</button>}{account.role!=='customer'&&<button className="button secondary small" onClick={()=>navigate('admin')}>Admin dashboard</button>}<button className="button secondary small" onClick={()=>void run(async()=>{await api('/logout','POST');setAccount(null);setOrders([]);setBuilds([])})}>Sign out</button></div></div>
        {account.role!=='demo-admin'&&<><div className="split"><section className="panel"><h2>Order history</h2>{orders.length?orders.map(order=><button className="list-row" key={order.id} onClick={()=>setOrderId(order.id)}><span>{date(order.created_at)}<small>{order.payment_mode==='simulation'?'Simulated checkout':stages[order.stage]}</small></span><strong>{money(order.total)}</strong><ArrowRight size={15}/></button>):<p className="muted">No orders yet.</p>}
          {activeOrder?.paid_at&&<button className="button secondary small" onClick={()=>void run(()=>downloadDocument('/orders/'+activeOrder.id+'/invoice','xodis-invoice.pdf'))}>Download invoice</button>}
          {activeOrder&&<ol className="timeline">{stages.map((stage,index)=><li className={index<=activeOrder.stage?'done':''} key={stage}>{stage}{activeOrder.events.find(event=>event.stage===index)&&<small>{date(activeOrder.events.find(event=>event.stage===index)!.created_at)}</small>}</li>)}</ol>}
        </section><section className="panel"><h2>Saved builds</h2>{builds.length?builds.map(build=><button className="list-row" key={build.id} onClick={()=>void run(async()=>{const result=await api<Saved>('/builds/'+build.id);setSaved(result);setParts(result.parts);navigate('builder')})}>{build.name}<ArrowRight size={15}/></button>):<p className="muted">No saved builds yet.</p>}</section></div><ServiceHistory/></>}
      </>)}
      {view==='admin'&&(account?.role==='demo-admin'?<PortfolioDashboard onExit={()=>void run(async()=>{await api('/logout','POST');setAccount(null);navigate('account')})}/>:account?.role==='admin'?<Suspense fallback={<p className="muted" role="status">Loading administration…</p>}><Admin onCatalogChange={reloadCatalog}/></Suspense>:<Empty><p>Administrator sign-in required.</p><button className="button secondary" onClick={()=>navigate('account')}>Go to account</button></Empty>)}
    </main>}
    {view==='builder'&&quote&&parts.length>0&&<a className="mobile-build-total" href="#build-summary">
      <span>Build summary · {parts.length} {parts.length===1?'part':'parts'}</span><strong>{money(quote.total)}</strong>
    </a>}
    {view==='builder'&&picker&&<PartPicker title={(picker.original?'Replace ':'Choose ')+categories[picker.category].toLowerCase()} onClose={()=>setPicker(null)}>
      <CatalogBrowser category={picker.category} suppliers={catalog?.suppliers??[]} parts={parts} replace={picker.original?.component_id} stockOnly={picker.inStock} action={item=>{
        const conflict=conflictingCooler(item.category)
        const count=(parts.find(part=>part.component_id===item.id)?.quantity??0)+(picker.original?.quantity??1)
        if(item.id===picker.original?.component_id) return <small>Selected part</small>
        return <button className="button secondary small" disabled={count>8||Boolean(conflict)}
          aria-label={(picker.original?'Replace with ':'Choose ')+item.name}
          onClick={event=>{
            event.currentTarget.closest('dialog')?.close()
            if(picker.original){remember(item);replacePart(picker.original.component_id,item.id)}
            else add(item)
          }}>{conflict?'Remove current cooler first':count>8?'Quantity limit':picker.original?'Replace with this part':'Add to Build'}</button>
      }}/>
    </PartPicker>}
    <footer><div className="wrap footer-inner"><Logo/><small>© {new Date().getFullYear()} Xodis Technologies</small><button className="text-link" onClick={()=>navigate('support','/contact')}>Contact Us <ArrowRight size={15}/></button><button className="icon" aria-label="Scroll to top" onClick={()=>window.scrollTo({top:0,behavior:'smooth'})}><ArrowDown className="up" size={19}/></button></div></footer>
  </>
}
createRoot(document.getElementById('root')!).render(<App/>)
