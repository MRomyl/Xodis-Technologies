import { z } from 'zod'
import { type Category,type Offer,type Part,type Settings,type SupplierBundle } from './catalog.js'
import { compatibility,quote,selectOffer } from './pricing.js'

export const budgetTiers = [750,1000,1500,2000,3000,5000] as const
export const recommendationInput=z.object({
  budget:z.number().int().min(100).max(20000),
  workload:z.enum(['gaming','creation','office','development']).default('gaming'),
  resolution:z.enum(['1080p','1440p','4K']).default('1080p'),
  games:z.string().trim().max(200).default(''),
})
function metric(part:Part,key:string) {
  const value=part.specs[key]
  return typeof value==='number'?value:0
}
export function recommend(
  inventory:Part[],offers:Offer[],settings:Settings,bundles:SupplierBundle[],input:z.infer<typeof recommendationInput>,
) {
  const gpuWeight=input.workload==='gaming'?(input.resolution==='4K'?6:input.resolution==='1440p'?4:3):input.workload==='creation'?2:0
  const cpuWeight=input.workload==='gaming'?2:input.workload==='office'?1:4
  function partScore(part:Part) {
    if(part.category==='cpu') return metric(part,'cores')*cpuWeight
    if(part.category==='gpu') return 12*gpuWeight+Math.min(metric(part,'vram'),16)*gpuWeight/3+Math.min(metric(part,'memoryBandwidth'),600)*gpuWeight/60
    if(part.category==='ram') return Math.min(metric(part,'capacity'),64)*(input.workload==='creation'?.35:.15)
    if(part.category==='nvme'||part.category==='sata') return Math.min(metric(part,'capacity'),4000)/600+(part.category==='nvme'?1:0)
    return 0
  }
  const bundleParts=new Set(bundles.flatMap(bundle=>[bundle.cpu_id,bundle.motherboard_id,bundle.ram_id]))
  const byComponent=new Map<string,Offer[]>()
  for(const offer of offers) {
    const entries=byComponent.get(offer.component_id)??[]
    entries.push(offer);byComponent.set(offer.component_id,entries)
  }
  const cheapest=new Map(inventory.map(part=>[part.id,selectOffer(byComponent.get(part.id)??[],part,settings.micro_center_location)]))
  const eligible=inventory.filter(part=>part.enabled!==false&&(bundleParts.has(part.id)||cheapest.get(part.id)))
  const groups:Category[][]=[['cpu'],['motherboard'],['ram'],['gpu'],['case'],['psu'],['air','aio'],['nvme','sata']]
  let candidates:{parts:Part[];score:number;estimated:number}[]=[{parts:[],score:0,estimated:0}]
  for(const group of groups) {
    const ranked=eligible.filter(part=>group.includes(part.category)).map(part=>({
      part, score:partScore(part),cost:cheapest.get(part.id)?.price??0,
    }))
    // Retain candidates at both ends of the price range rather than selecting on a single metric.
    const options=[...new Map([
      ...[...ranked].sort((a,b)=>a.cost-b.cost).slice(0,8),
      ...[...ranked].sort((a,b)=>b.score-a.score||a.cost-b.cost).slice(0,8),
      ...ranked.filter(item=>bundleParts.has(item.part.id)).slice(0,12),
    ].map(item=>[item.part.id,item])).values()]
    const next=candidates.flatMap(candidate=>{
      const rows=options.flatMap(({part,score,cost})=>{
        const parts=[...candidate.parts,part]
        const fit=compatibility(parts)
        return fit.critical.some(issue=>!issue.includes('integrated graphics output'))||fit.unknown.some(issue=>!issue.includes('when using integrated graphics'))?[]:[{parts,score:candidate.score+score,estimated:candidate.estimated+cost}]
      })
      if(group[0]==='gpu'&&candidate.parts.find(part=>part.category==='cpu')?.specs.integratedGraphics) rows.push(candidate)
      return rows
    })
    candidates=[...new Set([...[...next].sort((a,b)=>a.estimated-b.estimated).slice(0,75),
      ...[...next].sort((a,b)=>b.score-a.score||a.estimated-b.estimated).slice(0,100),
      ...next.filter(item=>item.estimated<=input.budget*100).sort((a,b)=>b.score-a.score||a.estimated-b.estimated).slice(0,75)])]
  }
  const priced=candidates.map(candidate=>({...candidate,quote:quote(candidate.parts,candidate.parts.flatMap(part=>byComponent.get(part.id)??[]),settings,0,bundles)})).filter(item=>item.quote.checkout)
  if(!priced.length) return {recommendation:null}
  const within=priced.filter(item=>item.quote.total<=input.budget*100).sort((a,b)=>b.score-a.score||a.quote.total-b.quote.total)
  const best=within[0]??priced.sort((a,b)=>a.quote.total-b.quote.total)[0]
  const discrete=best.parts.some(part=>part.category==='gpu')
  const warnings=[...best.quote.validation.warnings]
  if(!within.length) warnings.push('The least expensive complete option found is above your budget.')
  if(!discrete) warnings.push('This build uses integrated graphics. It is intended for basic display and light use.')
  if(input.games||input.workload==='gaming') warnings.push('Game and resolution performance have not been benchmarked. Check the requirements for your specific games.')
  return {recommendation:{
    parts:best.parts.map(part=>({component_id:part.id,quantity:part.quantity})),
    components:best.parts.map(part=>({id:part.id,name:part.name,category:part.category})),
    total:best.quote.total,watts:best.quote.validation.watts,psu:best.quote.validation.recommended,
    withinBudget:best.quote.total<=input.budget*100,warnings,discrete,hasDemoPrices:best.quote.lines.some(line=>line.offer?.source==='demo'),
  }}
}
export type Recommendation=ReturnType<typeof recommend>['recommendation']
