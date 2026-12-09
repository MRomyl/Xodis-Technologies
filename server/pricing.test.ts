import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compatibility, quote, selectOffer } from './pricing.js'
import type { Category, Offer, Part, Settings, Specs } from './catalog.js'

const part = (category:Category,specs:Specs,quantity=1):Part => ({
  id:category,category,specs,quantity,name:category,manufacturer:'Example',model:category,sku:category,description:'',warranty:'',
})
const offer=(overrides:Partial<Offer>):Offer=>({
  id:'1',component_id:'cpu',supplier_id:'demo',supplier:'Demo',sku:'sku',location:'',price:10000,
  shipping:0,original_price:null,stock:1,source:'demo',observed_at:'2026-01-01T00:00:00.000Z',product_url:null,...overrides,
})
const settings:Settings={markup_bps:2000,assembly:12000,shipping:5000,tax_bps:750,minimum_margin_bps:500,micro_center_location:'Denver'}
test('compatibility detects mismatched sockets, memory and power simultaneously',()=>{
  const result=compatibility([
    part('cpu',{socket:'AM5',watts:200}),part('motherboard',{socket:'AM4',memory:'DDR4',dimms:2,maxRam:32,maxSpeed:3200}),
    part('ram',{memory:'DDR5',speed:6000,sticks:2,capacity:32},2),part('psu',{watts:100,connectors:{}}),
  ])
  assert.match(result.critical.join(' '),/sockets/)
  assert.match(result.critical.join(' '),/Memory generation/)
  assert.match(result.critical.join(' '),/DIMM/)
  assert.match(result.critical.join(' '),/estimated load/)
  assert.match(result.warnings.join(' '),/advertised speed/)
  assert.equal(result.recommended,450)
})
test('supplier selection uses landed cost, stock and the preferred store',()=>{
  const cpu=part('cpu',{})
  const offers=[
    offer({id:'1'}),
    offer({id:'2',source:'manual',supplier_id:'micro-center',location:'Other',price:50}),
    offer({id:'3',source:'manual',supplier_id:'micro-center',location:'Denver',price:8000,shipping:5000}),
    offer({id:'4',source:'authorized',supplier_id:'best-buy',price:11000}),
    offer({id:'5',source:'authorized',supplier_id:'best-buy',price:500,stock:0}),
  ]
  assert.equal(selectOffer(offers,cpu,'Denver')?.id,'4')
  assert.equal(selectOffer(offers,cpu,'Other')?.id,'2')
  assert.equal(selectOffer(offers,{...cpu,quantity:2},'Denver'),undefined)
})
test('quote applies cents-based markup and discount, accounts for fees and blocks incomplete builds',()=>{
  const result=quote([part('cpu',{})],[offer({shipping:1000})],settings,500)
  assert.equal(result.procurement,11000)
  assert.equal(result.merchandise,13200)
  assert.equal(result.discount,1260)
  assert.equal(result.tax,2171)
  assert.equal(result.total,31111)
  assert.equal(result.checkout,false)
  assert.equal(quote([part('cpu',{})],[offer({})],{...settings,minimum_margin_bps:10000}).sufficientMargin,false)
})

test('eligible store bundles allocate the combined price once and include assembly cost in profit',()=>{
  const parts=[part('cpu',{socket:'AM5',generation:'Ryzen 7000',watts:80}),
    part('motherboard',{socket:'AM5',generations:['Ryzen 7000'],memory:'DDR5',dimms:4,maxRam:64}),
    part('ram',{memory:'DDR5',sticks:2,capacity:32})]
  const offers=parts.map(part=>offer({id:part.id,component_id:part.id}))
  const bundle={id:'fixture',label:'Test bundle',location:'Denver',sku:'fixture',
    cpu_id:'cpu',motherboard_id:'motherboard',ram_id:'ram',price:20001,stock:1,
    source:'manual' as const,observed_at:new Date().toISOString(),product_url:'https://www.microcenter.com/'}
  const bundled=quote(parts,offers,{...settings,assembly_cost:2500},0,[bundle])
  assert.equal(bundled.bundle?.id,'fixture')
  assert.equal(bundled.lines.reduce((sum,line)=>sum+line.cost,0),bundle.price)
  assert.equal(bundled.procurement,bundle.price)
  assert.equal(bundled.profit,bundled.subtotal-bundled.procurement-bundled.shipping-bundled.fee-2500)
  assert.equal(quote(parts,offers,{...settings,micro_center_location:'Phoenix'},0,[bundle]).procurement,30000)
  assert.equal(quote(parts,offers,settings,0,[{...bundle,stock:0}]).bundle,undefined)
  assert.equal(quote(parts,offers,settings,0,[{...bundle,price:31000}]).bundle,undefined)
})

test('integrated graphics requires documented motherboard display outputs for checkout',()=>{
  const cpu=part('cpu',{socket:'AM5',generation:'Ryzen 7000',integratedGraphics:true})
  const board=part('motherboard',{socket:'AM5',generations:['Ryzen 7000']})
  assert.match(compatibility([cpu,board]).unknown.join(' '),/display outputs/)
  assert.match(compatibility([cpu,{...board,specs:{...board.specs,displayOutputs:false}}]).critical.join(' '),/graphics output/)
  assert.deepEqual(compatibility([cpu,{...board,specs:{...board.specs,displayOutputs:true}}]).unknown,[])
})
