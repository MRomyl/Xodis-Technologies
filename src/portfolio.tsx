import { useEffect,useState } from 'react'
import { categories,type Category } from '../server/catalog.js'
import { api,date,errorText,money } from './api.js'
type Dashboard={
  catalog:{category:Category;total:number}[];
  example:{revenue:number;procurement:number;assembly:number;otherCosts:number;profit:number};
  ticket:{status:string;description:string}
}
export function PortfolioDashboard({onExit}:{onExit:()=>void}) {
  const [data,setData]=useState<Dashboard>()
  const [error,setError]=useState('')
  useEffect(()=>{void api<Dashboard>('/demo/dashboard').then(setData).catch(error=>setError(errorText(error)))},[])
  return <>
    <div className="section-heading"><p className="notice">Read-only recruiter demo. Financial and repair examples are fictional.</p>
      <button className="button secondary small" onClick={onExit}>Exit demo</button></div>
    {error?<p className="notice" role="alert">{error}</p>:!data?<p className="muted" role="status">Loading demo dashboard…</p>:<>
      <div className="metrics">{([['Order revenue','revenue'],['Parts cost','procurement'],['Assembly cost','assembly'],['Other costs','otherCosts'],['Estimated profit','profit']] as const).map(([name,key])=>
        <article className="panel" key={key}><small>{name}</small><h2>{money(data.example[key])}</h2></article>)}</div>
      <section className="panel"><h2>Catalog totals</h2><p>{data.catalog.map(row=>categories[row.category]+': '+row.total).join(' · ')}</p></section>
      <section className="panel"><h2>{data.ticket.description}</h2><p>Status: {data.ticket.status}</p></section>
    </>}
  </>
}
type History={
  tickets:{id:string;kind:string;message:string;status:string;created_at:string;events:{status:string;note:string;created_at:string}[]}[];
  warranties:{id:string;order_id:string;coverage:string;expires_on:string}[];
}
export function ServiceHistory() {
  const [data,setData]=useState<History>()
  const [error,setError]=useState('')
  useEffect(()=>{void api<History>('/service-history').then(setData).catch(error=>setError(errorText(error)))},[])
  return <section className="panel service-history"><h2>Service and warranty history</h2>
    {error?<p role="alert">{error}</p>:!data?<p className="muted" role="status">Loading history…</p>:<>
      <h3>Tickets</h3>{data.tickets.length?data.tickets.map(ticket=><details key={ticket.id}>
        <summary>{ticket.kind==='repair'?'Repair':'Support'} · {ticket.status} · {date(ticket.created_at)}</summary>
        <p>{ticket.message}</p><ul>{ticket.events.map((event,index)=><li key={index}>{event.status} · {date(event.created_at)}{event.note&&' · '+event.note}</li>)}</ul>
      </details>):<p className="muted">No linked service tickets.</p>}
      <h3>Warranty records</h3>{data.warranties.length?data.warranties.map(item=><article key={item.id}>
        <p>{item.coverage}</p><small>Order {item.order_id} · Expires {item.expires_on.slice(0,10)}</small>
      </article>):<p className="muted">No recorded warranty coverage.</p>}
    </>}
  </section>
}
