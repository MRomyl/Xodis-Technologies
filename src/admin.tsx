import { useEffect, useState, type FormEvent } from 'react'
import { api, date, downloadDocument, errorText, money } from './api.js'
import { stages, type Component, type Settings, type SupplierBundle } from '../server/catalog.js'

type AdminData = {
  settings:Settings
  analytics:{ revenue:string;profit:string;paid_orders:number }
  orders:{id:string;stage:number;email:string;paid_at:string|null;approved_at:string|null;total:number;profit:number;procurement:number;assembly_cost:number|null;actual_procurement:number|null;actual_assembly:number|null;updated_profit:number;payment_mode:string}[]
  customers:{id:string;email:string;role:string;created_at:string}[]
  services:{id:string;kind:string;email:string;message:string;status:string;preferred_at:string|null;created_at:string;events:{status:string;note:string;created_at:string}[]}[]
  suppliers:{id:string;name:string;interval_minutes:number;last_success:string|null;last_error:string|null}[]
  logs:{id:string;action:string;record:string;created_at:string}[]
  discounts:{code:string;bps:number;active:boolean}[]
}
type History = {id:string;offer_id:string;override_price:number|null;price:number;stock:number;supplier:string;sku:string;location:string;source:string;observed_at:string}
const sections=['Orders','Catalog','Suppliers','Pricing','Service','Contact Messages','Bundles','Customers','Audit'] as const
export function Admin({onCatalogChange}:{onCatalogChange:()=>Promise<void>}) {
  const [data,setData]=useState<AdminData>()
  const [tab,setTab]=useState<typeof sections[number]>('Orders')
  const [status,setStatus]=useState('')
  const [busy,setBusy]=useState(false)
  const [bundles,setBundles]=useState<(SupplierBundle&{enabled:boolean})[]>([])
  const [bundleId,setBundleId]=useState('')
  const loadBundles=()=>api<typeof bundles>('/admin/bundles').then(setBundles)
  useEffect(()=>{if(tab==='Bundles') void loadBundles().catch(error=>setStatus(errorText(error)))},[tab])
  const [component,setComponent]=useState('')
  const [history,setHistory]=useState<History[]>([])
  const [overrideOffer,setOverrideOffer]=useState('')
  const [overridePrice,setOverridePrice]=useState('')
  const [components,setComponents]=useState<Component[]>([])
  const [catalogSearch,setCatalogSearch]=useState('')
  const [catalogPage,setCatalogPage]=useState(1)
  const [catalogMore,setCatalogMore]=useState(false)
  const [stats,setStats]=useState<{category:string;total:number;enabled:number;sourced:number}[]>([])
  const [syncLog,setSyncLog]=useState<{configured:string[];runs:{id:string;supplier:string;trigger:string;finished_at:string;error:string|null}[]}>({configured:[],runs:[]})
  const loadSyncLog=()=>api<typeof syncLog>('/admin/supplier-runs').then(setSyncLog)
  useEffect(()=>{if(tab==='Suppliers') void loadSyncLog().catch(error=>setStatus(errorText(error)))},[tab])
  const [bulk,setBulk]=useState('')
  const [offerFormat,setOfferFormat]=useState('json')
  const [editing,setEditing]=useState('')
  const editRecord=components.find(part=>part.id===editing)
  const [offerText,setOfferText]=useState(JSON.stringify([{ component_id:'r7600',supplier_id:'micro-center',sku:'example',location:'Set your store',price:17900,shipping:0,stock:0 }],null,2))
  const loadComponents=async()=>{
    const result=await api<{items:Component[];more:boolean}>('/admin/components?q='+encodeURIComponent(catalogSearch)+'&page='+catalogPage)
    setComponents(result.items);setCatalogMore(result.more)
    setStats(await api('/admin/catalog-stats'))
  }
  useEffect(()=>{
    if(tab!=='Catalog') return
    const timer=setTimeout(()=>void loadComponents().catch(error=>setStatus(errorText(error))),180)
    return ()=>clearTimeout(timer)
  },[tab,catalogSearch,catalogPage])
  const reload=()=>api<AdminData>('/admin').then(setData)
  useEffect(()=>{void reload().catch(error=>setStatus(errorText(error)))},[])
  async function action(work:()=>Promise<unknown>,message='Saved.') {
    setBusy(true);setStatus('')
    try {await work();await reload();setStatus(message)}catch(error){setStatus(errorText(error))}finally{setBusy(false)}
  }
  function submitSettings(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    const numeric=(key:string)=>Number(form.get(key))
    void action(async()=>{
      await api('/admin/settings','PUT',{markup_bps:numeric('markup_bps'),assembly:numeric('assembly'),assembly_cost:numeric('assembly_cost'),shipping:numeric('shipping'),tax_bps:numeric('tax_bps'),minimum_margin_bps:numeric('minimum_margin_bps'),micro_center_location:form.get('micro_center_location')})
      await onCatalogChange()
    })
  }
  function saveComponent(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value=new FormData(event.currentTarget).get('json')
    void action(async()=>{await api('/admin/components','PUT',JSON.parse(String(value)));await onCatalogChange();await loadComponents()})
  }
  function showHistory(id:string) {
    setComponent(id);setHistory([]);setOverrideOffer('');setOverridePrice('');setStatus('')
    if(id) void api<History[]>('/admin/history/'+id).then(setHistory).catch(error=>setStatus(errorText(error)))
  }
  const selectedHistory=history.length?history.filter(row=>[row.supplier,row.sku,row.location].join('|')===[history[0].supplier,history[0].sku,history[0].location].join('|')).reverse():[]
  const low=Math.min(...selectedHistory.map(item=>item.price))
  const range=Math.max(...selectedHistory.map(item=>item.price))-low || 1
  return <div className="admin">
    {status&&<p className="notice" role="status">{status}</p>}
    {!data?<p className="muted">{status?'Dashboard unavailable.':'Loading dashboard…'}</p>:<>
    <div className="metrics"><div className="panel"><small>Test revenue</small><h2>{money(Number(data.analytics.revenue))}</h2></div><div className="panel"><small>Estimated test profit</small><h2>{money(Number(data.analytics.profit))}</h2></div><div className="panel"><small>Paid test orders</small><h2>{data.analytics.paid_orders}</h2></div></div>
    <div className="tabs" aria-label="Dashboard sections">{sections.map(name=><button className={name===tab?'active':''} key={name} onClick={()=>{setTab(name);setStatus('')}}>{name}</button>)}</div>
    {tab==='Orders'&&<section className="panel"><h2>Orders</h2>{data.orders.length?data.orders.map(order=><article className="admin-record business-order" key={order.id}>
      <div><strong>{order.email}</strong><p>{order.id} · {money(order.total)} · {order.payment_mode==='simulation'?'Simulation':stages[order.stage]}</p>
        <p>Parts {money(order.procurement??0)} · Assembly cost {money(order.assembly_cost??0)} · Estimated profit {money(order.profit??0)}</p>
        {(order.actual_procurement!==null||order.actual_assembly!==null)&&<p>Recorded parts: {order.actual_procurement===null?'Pending':money(order.actual_procurement)} · Recorded assembly: {order.actual_assembly===null?'Pending':money(order.actual_assembly)} · Updated estimated profit: {money(order.updated_profit)}</p>}
        {order.approved_at&&<small>Test procurement approved {date(order.approved_at)}</small>}</div>
      <div className="actions">
        {order.payment_mode!=='simulation'&&order.paid_at&&order.stage===1&&!order.approved_at&&<button className="button secondary small" disabled={busy}
          onClick={()=>void action(()=>api('/admin/orders/'+order.id+'/approve','POST'),'Test procurement approved.')}>Approve test procurement</button>}
        {order.payment_mode!=='simulation'&&order.paid_at&&order.stage<9&&(order.stage>1||order.approved_at)&&<button className="button secondary small" disabled={busy}
          onClick={()=>void action(()=>api('/admin/orders/'+order.id+'/advance','POST',{stage:order.stage}))}>Mark {stages[order.stage+1].toLowerCase()}</button>}
        {order.paid_at&&<button className="button secondary small" onClick={()=>void action(()=>downloadDocument('/orders/'+order.id+'/invoice','xodis-invoice.pdf'),'Invoice downloaded.')}>Download invoice</button>}
      </div>
      {order.paid_at&&<details><summary>Record procurement and assembly costs</summary><form className="form" onSubmit={event=>{
        event.preventDefault()
        const fields=new FormData(event.currentTarget)
        const amount=(key:string)=>fields.get(key)===''?null:Number(fields.get(key))
        void action(()=>api('/admin/orders/'+order.id+'/costs','PUT',{procurement:amount('procurement'),assembly:amount('assembly')}),'Order costs saved.')
      }}><label>Recorded parts cost in cents<input name="procurement" type="number" min={0} defaultValue={order.actual_procurement??''}/></label>
        <label>Recorded assembly cost in cents<input name="assembly" type="number" min={0} defaultValue={order.actual_assembly??''}/></label>
        <button className="button secondary small" disabled={busy}>Save order costs</button></form></details>}
      {order.paid_at&&<details><summary>Record warranty coverage</summary><form className="form" onSubmit={event=>{
        event.preventDefault()
        const fields=new FormData(event.currentTarget)
        void action(()=>api('/admin/orders/'+order.id+'/warranty','POST',Object.fromEntries(fields)),'Warranty recorded.')
      }}><label>Coverage<textarea name="coverage" required maxLength={1000}/></label><label>Coverage expires<input name="expires_on" type="date" required/></label>
        <button className="button secondary small" disabled={busy}>Save warranty</button></form></details>}
    </article>):<p className="muted">No orders yet.</p>}</section>}
    {tab==='Pricing'&&<div className="admin-grid"><form className="panel form" onSubmit={submitSettings}><h2>Pricing settings</h2>{([['markup_bps','Markup (basis points)'],['assembly','Assembly fee (cents)'],['assembly_cost','Estimated assembly cost (cents)'],['shipping','Shipping (cents)'],['tax_bps','Estimated tax (basis points)'],['minimum_margin_bps','Minimum margin (basis points)']] as const).map(([key,label])=><label key={key}>{label}<input name={key} type="number" min={0} required defaultValue={data.settings[key]}/></label>)}<label>Preferred Micro Center location<input name="micro_center_location" maxLength={160} defaultValue={data.settings.micro_center_location}/></label><button className="button primary" disabled={busy}>Save settings</button></form><form className="panel form" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);void action(()=>api('/admin/discounts','PUT',{code:String(form.get('code')).toUpperCase(),bps:Number(form.get('bps')),active:form.has('active')}))}}><h2>Discount codes</h2>{data.discounts.map(code=><p key={code.code}>{code.code} · {code.bps/100}% · {code.active?'Active':'Inactive'}</p>)}<label>Code<input name="code" required maxLength={32}/></label><label>Discount (basis points)<input name="bps" type="number" min={1} max={5000} required/></label><label className="checkbox"><input name="active" type="checkbox" defaultChecked/>Active</label><button className="button secondary" disabled={busy}>Save discount</button></form></div>}
    {tab==='Catalog'&&<><section className="panel">
      <h2>Catalog statistics</h2><p className="muted">{stats.map(row=>row.category+': '+row.enabled+' enabled / '+row.total+' total ('+row.sourced+' sourced)').join(' · ')}</p>
      <div className="toolbar"><label>Find a component<input value={catalogSearch} onChange={e=>{setCatalogSearch(e.target.value);setCatalogPage(1);setEditing('')}}/></label>
        <button className="button secondary small" disabled={catalogPage===1} onClick={()=>{setEditing('');setCatalogPage(catalogPage-1)}}>Previous</button>
        <button className="button secondary small" disabled={!catalogMore} onClick={()=>{setEditing('');setCatalogPage(catalogPage+1)}}>Next</button></div>
      <form className="form" onSubmit={e=>{e.preventDefault();void action(async()=>{await api('/admin/components','PUT',{csv:bulk});await loadComponents();await onCatalogChange()},'Components imported.')}}>
        <h2>Bulk import components</h2><label>Component CSV<textarea rows={4} required placeholder="id,category,manufacturer,model,sku,name,specs" value={bulk} onChange={e=>setBulk(e.target.value)}/></label>
        <button className="button secondary small" disabled={busy}>Import CSV</button>
      </form></section><div className="admin-grid"><form className="panel form" onSubmit={saveComponent}><h2>Component catalog</h2><label>Component<select value={editing} onChange={e=>setEditing(e.target.value)}><option value="">New component</option>{components.map(part=><option value={part.id} key={part.id}>{part.name}</option>)}</select></label><label>Component JSON<textarea key={editing} name="json" rows={13} required defaultValue={JSON.stringify(editRecord??{id:'new-part',category:'fan',manufacturer:'Manufacturer',model:'Model',name:'Component name',sku:'SKU',specs:{size:120,watts:3}},null,2)}/></label><button className="button primary" disabled={busy}>Save component</button>
      {editRecord&&<button type="button" className="button secondary" disabled={busy} onClick={()=>void action(async()=>{
        await api('/admin/components/'+editRecord.id,'PATCH',{enabled:editRecord.enabled===false})
        await loadComponents();await onCatalogChange()
      })}>{editRecord.enabled===false?'Enable product':'Remove from storefront'}</button>}</form>
      <section className="panel form"><h2>Price and stock history</h2><label>Component<select value={component} onChange={event=>showHistory(event.target.value)}><option value="">Choose component</option>{components.map(part=><option key={part.id} value={part.id}>{part.name}</option>)}</select></label>{component&&(history.length?<><div className="bars" aria-label={'Observed prices for '+history[0].supplier}>{selectedHistory.slice(-20).map(row=><span key={row.id} style={{height:(12+(row.price-low)/range*88)+'%'}} title={money(row.price)+' on '+date(row.observed_at)}/>)}</div>{history.slice(0,20).map(row=><p key={row.id}>{row.supplier} · {money(row.price)} · Stock {row.stock} · {row.source} <small>{date(row.observed_at)}</small></p>)}</>:<p>No observations loaded.</p>)} {history.length>0&&<form className="form" onSubmit={e=>{
        e.preventDefault()
        void action(async()=>{
          await api('/admin/offer-price/'+overrideOffer,'PUT',{price:overridePrice===''?null:Number(overridePrice)})
          await onCatalogChange();showHistory(component)
        },'Price override updated.')
      }}><h3>Offer price override</h3><label>Offer<select value={overrideOffer} required onChange={e=>{
        setOverrideOffer(e.target.value);setOverridePrice(String(history.find(item=>item.offer_id===e.target.value)?.override_price??''))
      }}><option value="">Choose an offer</option>{[...new Map(history.map(item=>[item.offer_id,item])).values()].map(item=><option key={item.offer_id} value={item.offer_id}>{item.supplier} · {item.sku} {item.location}</option>)}</select></label>
        <label>Price in cents (blank clears override)<input type="number" min={0} value={overridePrice} onChange={e=>setOverridePrice(e.target.value)}/></label>
        <button className="button secondary small" disabled={busy}>Save price override</button>
      </form>}</section></div></>}
    {tab==='Suppliers'&&<div className="admin-grid"><section className="panel"><h2>Supplier health</h2>{data.suppliers.map(supplier=><form className="admin-record supplier-row" key={supplier.id} onSubmit={e=>{e.preventDefault();const interval=Number(new FormData(e.currentTarget).get('interval'));void action(()=>api('/admin/suppliers/'+supplier.id,'PUT',{interval_minutes:interval}))}}><div><strong>{supplier.name}</strong><p>{supplier.last_error??(supplier.last_success?'Synced '+date(supplier.last_success):'No authorized sync recorded')}</p></div><label>Minutes<input name="interval" type="number" min={5} max={1440} defaultValue={supplier.interval_minutes} required/></label><button className="button secondary small" disabled={busy}>Save</button><button type="button" className="button secondary small" disabled={busy||!syncLog.configured.includes(supplier.id)} onClick={()=>void action(async()=>{
        try {await api('/admin/suppliers/'+supplier.id+'/sync','POST');await onCatalogChange()}
        finally {await loadSyncLog()}
      },'Supplier synchronized.')}>Sync now</button></form>)}
      <h3>Recent sync activity</h3>{syncLog.runs.length?syncLog.runs.map(run=><p className="admin-record" key={run.id}>
        {run.supplier} · {run.trigger} · {date(run.finished_at)} · {run.error??'Succeeded'}
      </p>):<p className="muted">No authorized sync activity.</p>}</section>
    <form className="panel form" onSubmit={e=>{e.preventDefault();void action(async()=>{await api('/admin/offers','PUT',offerFormat==='csv'?{csv:offerText}:JSON.parse(offerText));await onCatalogChange()},'Manual offers imported.')}}><h2>Import manual offers</h2><p className="muted">Provide CSV or a JSON array. Prices and shipping use cents. Reuse the supplier, SKU and location to update an offer.</p><label>Format<select value={offerFormat} onChange={e=>{setOfferFormat(e.target.value);setOfferText('')}}><option value="json">JSON</option><option value="csv">CSV</option></select></label><label>Offer data<textarea rows={14} required value={offerText} onChange={e=>setOfferText(e.target.value)}/></label><button className="button primary" disabled={busy}>Import offers</button></form></div>}
    {tab==='Bundles'&&<form className="panel form" onSubmit={event=>{
      event.preventDefault()
      const fields=new FormData(event.currentTarget), observed=String(fields.get('observed_at'))
      void action(async()=>{
        await api('/admin/bundles','PUT',{...Object.fromEntries(fields),price:Number(fields.get('price')),stock:Number(fields.get('stock')),
          enabled:fields.has('enabled'),observed_at:new Date(observed).toISOString()})
        await loadBundles()
      },'Bundle observation saved.')
    }}><h2>Micro Center bundles</h2><p className="muted">Record observed pricing and stock for the preferred store. Quotes consider the combined purchase for 24 hours.</p>
      <label>Bundle<select value={bundleId} onChange={event=>setBundleId(event.target.value)}><option value="">New bundle</option>
        {bundles.map(bundle=><option key={bundle.id} value={bundle.id}>{bundle.label} · {bundle.location}</option>)}</select></label>
      <fieldset className="bundle-fields" key={bundleId}><legend>Bundle observation</legend>
        {([['id','Bundle ID'],['label','Bundle title'],['location','Exact store location'],['sku','Retailer SKU'],['cpu_id','CPU catalog ID'],['motherboard_id','Motherboard catalog ID'],['ram_id','RAM catalog ID'],['product_url','Micro Center product URL']] as const).map(([key,label])=><label key={key}>{label}
          <input name={key} required type={key==='product_url'?'url':'text'} defaultValue={bundles.find(bundle=>bundle.id===bundleId)?.[key]??''}/></label>)}
        <label>Price in cents<input name="price" required type="number" min={1} defaultValue={bundles.find(bundle=>bundle.id===bundleId)?.price}/></label>
        <label>Stock<input name="stock" required type="number" min={0} defaultValue={bundles.find(bundle=>bundle.id===bundleId)?.stock}/></label>
        <label>Observation (local date and time)<input name="observed_at" required type="datetime-local"/></label>
        <label className="checkbox"><input type="checkbox" name="enabled" defaultChecked={bundles.find(bundle=>bundle.id===bundleId)?.enabled??true}/> Enabled</label>
      </fieldset><button className="button primary" disabled={busy}>Save bundle</button></form>}
    {(tab==='Service'||tab==='Contact Messages')&&<section className="panel">
      <h2>{tab==='Service'?'Repair tickets':'Contact messages'}</h2>
      {!data.services.some(item=>item.kind===(tab==='Service'?'repair':'support'))&&<p className="muted">{tab==='Service'?'No repair tickets yet.':'No contact messages yet.'}</p>}
      {data.services.filter(item=>item.kind===(tab==='Service'?'repair':'support')).map(item=><article className="admin-record business-order" key={item.id}>
      <div><strong>{item.email}</strong><p className="contact-message-body">{item.message}</p><small>Received {date(item.created_at)} · Ticket {item.id}{item.preferred_at&&' · Requested '+date(item.preferred_at)}</small></div>
      <details><summary>Updates ({item.events.length}) · {item.status}</summary><ul>{item.events.map((event,index)=><li key={index}>{event.status} · {date(event.created_at)}{event.note&&' · '+event.note}</li>)}</ul>
        <form className="form" onSubmit={event=>{
          event.preventDefault()
          const fields=new FormData(event.currentTarget)
          void action(()=>api('/admin/service/'+item.id,'PUT',Object.fromEntries(fields)),'Ticket updated.')
        }}><label>Status<select name="status" defaultValue={item.status}>{(item.kind==='repair'?['new','confirmed','diagnosing','awaiting-parts','ready','closed']:['new','confirmed','closed']).map(status=><option key={status} value={status}>{status}</option>)}</select></label>
          <label>Customer-visible update<textarea name="note" maxLength={1000}/></label>
          <button className="button secondary small" disabled={busy}>Update ticket</button></form></details>
    </article>)}</section>}
    {tab==='Customers'&&<section className="panel"><h2>Customers and staff</h2>{data.customers.map(customer=><div className="admin-record" key={customer.id}><strong>{customer.email}</strong><span>{customer.role} · {date(customer.created_at)}</span></div>)}</section>}
    {tab==='Audit'&&<section className="panel"><h2>Audit log</h2>{data.logs.length?data.logs.map(log=><div className="admin-record" key={log.id}><div><strong>{log.action}</strong><p>{log.record}</p></div><small>{date(log.created_at)}</small></div>):<p className="muted">No administrative changes recorded.</p>}</section>}
    </>}
  </div>
}
