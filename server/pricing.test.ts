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
