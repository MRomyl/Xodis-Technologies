import { useEffect,useState,type FormEvent } from 'react'
import type { Selection } from '../server/catalog.js'
import type { Recommendation } from '../server/recommendations.js'
import { api,errorText,money } from './api.js'
const budgets=[750,1000,1500,2000,3000,5000]

type RecommendationResult={recommendation:Recommendation;tiers:Record<number,Recommendation>}
type Profile={budget:number;games:string;resolution:string;workload:string}
const startProfile=():Profile=>({budget:1500,games:'',resolution:'1080p',workload:new URLSearchParams(location.search).get('workload')==='creation'?'creation':'gaming'})

export function Recommendations({onBuild}:{onBuild:(parts:Selection)=>void}) {
  const [profile,setProfile]=useState(startProfile)
  const [submitted,setSubmitted]=useState(startProfile)
  const [result,setResult]=useState<RecommendationResult>()
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true
    setResult(undefined);setError('')
    void api<RecommendationResult>('/recommendations','POST',submitted)
      .then(value=>{if(active)setResult(value)}).catch(error=>{if(active)setError(errorText(error))})
    return ()=>{active=false}
  },[submitted])
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setSubmitted({...profile})
  }
  function show(candidate:Recommendation) {
    if(!candidate) return <p className="muted">No complete priced build is currently available.</p>
    return <><strong>{money(candidate.total)} estimated</strong>
      <p className={candidate.withinBudget?'muted':'warning'}>{candidate.withinBudget?'Within budget':'Closest available build is over budget'} · {candidate.hasDemoPrices?'Includes demo pricing':'Current catalog offers'}</p>
      <ul className="recommendation-parts">{candidate.components.map(part=><li key={part.id}>{part.name}</li>)}</ul>
      <p className="muted">{candidate.watts} W estimated · {candidate.psu} W PSU recommended</p>
      {candidate.warnings.map(note=><p className="warning" key={note}>{note}</p>)}
      <button className="button primary" onClick={()=>onBuild(candidate.parts)}>Open in PC Builder</button></>
  }
  return <section aria-labelledby="recommendation-wizard" className="recommendations">
    <h2 id="recommendation-wizard">Find a build for your budget</h2>
    <form className="panel form recommendation-form" onSubmit={submit}>
      <label>Budget in USD<input type="number" min={100} max={20000} step={1} required value={profile.budget||''} onChange={e=>setProfile({...profile,budget:Number(e.target.value)})}/></label>
      <label>Preferred games<input maxLength={200} value={profile.games} onChange={e=>setProfile({...profile,games:e.target.value})} placeholder="Optional game titles"/></label>
      <label>Resolution<select value={profile.resolution} onChange={e=>setProfile({...profile,resolution:e.target.value})}><option>1080p</option><option>1440p</option><option>4K</option></select></label>
      <label>Primary workload<select value={profile.workload} onChange={e=>setProfile({...profile,workload:e.target.value})}><option value="gaming">Gaming</option><option value="creation">Content creation</option><option value="development">Software development</option><option value="office">Office and everyday use</option></select></label>
      <button className="button primary">Recommend a build</button>
    </form>
    {error?<p className="notice" role="alert">{error}</p>:!result?<p className="muted" role="status">Checking hardware compatibility and prices…</p>:<>
      <article className="panel recommendation-result"><h3>Your {money(submitted.budget*100)} recommendation</h3>
        <p className="muted">Ranked using available specifications and prices for {submitted.workload} at {submitted.resolution}. {submitted.games&&'Requested games: '+submitted.games+'. '}</p>
        {show(result.recommendation)}
      </article>
      <h3>Explore budget tiers</h3>
      <div className="product-grid">{budgets.map(budget=><article className="panel recommendation-result" key={budget}><h4>{money(budget*100)} budget</h4>
        {show(result.tiers[budget])}</article>)}</div>
    </>}
  </section>
}
