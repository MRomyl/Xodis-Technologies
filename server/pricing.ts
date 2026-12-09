import type { Category, Offer, Part, Settings, SupplierBundle } from './catalog.js'

export function compatibility(parts: Part[]) {
  const critical: string[] = []
  const unknown: string[] = []
  const warnings: string[] = []
  const grouped = (key: Category) => parts.filter(part => part.category === key)
  const get = (key: Category) => grouped(key)[0]?.specs
  const cpu = get('cpu'), board = get('motherboard'), gpu = get('gpu'), chassis = get('case')
  const psu = get('psu'), air = get('air'), aio = get('aio'), cooler = air ?? aio
  const ram = grouped('ram')
  const count = (key: Category) => grouped(key).reduce((total, item) => total + item.quantity, 0)
  const list = (value: unknown) => Array.isArray(value) ? value : []
  const number = (value: unknown) => typeof value === 'number' ? value : 0
  const watts = 65 + number(cpu?.watts) + number(gpu?.watts) + count('fan') * 4 + (count('nvme') + count('sata')) * 8 + count('ram') * 8 + (aio ? 12 : 0)
  const recommended = Math.max(450,number(gpu?.recommendedPsu),Math.ceil(watts * 1.3 / 50) * 50)
  const missing = (['cpu','motherboard','ram','psu','case'] as Category[]).filter(key => !get(key))
  if (!gpu && !cpu?.integratedGraphics) missing.push('gpu')
  if(!gpu&&cpu?.integratedGraphics&&board) {
    if(board.displayOutputs===false) critical.push('The selected motherboard has no documented integrated graphics output.')
    else if(board.displayOutputs!==true) unknown.push('Motherboard display outputs must be confirmed when using integrated graphics.')
    warnings.push('Integrated graphics selected. Check game and GPU-intensive application requirements.')
  }
  if(ram.length&&ram.every(part=>typeof part.specs.capacity==='number')&&ram.reduce((sum,part)=>sum+number(part.specs.capacity)*part.quantity,0)<16) {
    warnings.push('Less than 16 GB of memory may limit multitasking or demanding applications.')
  }
  if(gpu&&number(gpu.vram)>0&&number(gpu.vram)<8) warnings.push('Less than 8 GB of video memory may limit high-resolution assets in some applications.')
  if (!cooler) missing.push('air')
  if (!get('nvme') && !get('sata')) missing.push('nvme')
  for (const key of ['cpu','motherboard','gpu','psu','case','air','aio','os'] as const) {
    if (count(key) > 1) critical.push('Only one ' + key + ' can be installed.')
  }
  if (air && aio) critical.push('Choose one CPU cooler.')
  if (cpu && board) {
    if (!cpu.socket || !board.socket) unknown.push('CPU or motherboard socket is undocumented.')
    else if (cpu.socket !== board.socket) critical.push('CPU and motherboard sockets do not match.')
    else if (!cpu.generation || (!board.generations && !board.biosRequirements)) unknown.push('CPU support or BIOS requirements are undocumented.')
    else if (!list(board.generations).includes(cpu.generation)) {
      const requirement = (board.biosRequirements as Record<string,string> | undefined)?.[String(cpu.generation)]
      if (!requirement) critical.push('The selected chipset and BIOS have no documented support for this processor.')
      else if (board.bios !== requirement && !list(board.compatibleBios).includes(board.bios)) critical.push('Confirm motherboard firmware supports this CPU. Required BIOS: ' + requirement + '.')
    }
  }
  if (board && ram.length) {
    if (!board.memory || ram.some(item=>!item.specs.memory)) unknown.push('Motherboard or RAM memory type is undocumented.')
    if (board.memory && ram.some(item => item.specs.memory && item.specs.memory !== board.memory)) critical.push('Memory generation does not match motherboard.')
    if (!board.maxRam || !board.dimms || ram.some(item=>!item.specs.capacity||!item.specs.sticks)) unknown.push('RAM capacity or DIMM limits are undocumented.')
    if (board.maxRam && ram.reduce((total, item) => total + number(item.specs.capacity) * item.quantity, 0) > number(board.maxRam)) critical.push('RAM capacity exceeds motherboard limits.')
    if (board.dimms && ram.reduce((total, item) => total + number(item.specs.sticks) * item.quantity, 0) > number(board.dimms)) critical.push('The memory kits exceed the available DIMM slots.')
    if (board.maxSpeed && ram.some(item => number(item.specs.speed) > number(board.maxSpeed))) warnings.push('Memory may run below its advertised speed.')
    if (ram.length > 1) warnings.push('Mixing memory kits may require reduced speeds or manual tuning.')
  }
  if (board && chassis && (!board.form||!chassis.forms)) unknown.push('Motherboard or case form factor is undocumented.')
  if (board?.form && chassis?.forms && !list(chassis.forms).includes(board.form)) critical.push('Motherboard form factor does not fit the case.')
  if (gpu && chassis && (!gpu.length||!chassis.gpu||!gpu.slots||!chassis.slots)) unknown.push('GPU or case clearance is undocumented.')
  if (gpu && chassis && ((chassis.gpu && number(gpu.length) > number(chassis.gpu)) || (chassis.slots && number(gpu.slots) > number(chassis.slots)))) critical.push('Graphics card exceeds case clearance.')
  if (air && chassis && (!air.height||!chassis.cooler)) unknown.push('Cooler height or case clearance is undocumented.')
  if (air && chassis?.cooler && number(air.height) > number(chassis.cooler)) critical.push('Air cooler exceeds case height clearance.')
  if (aio && chassis) {
    if (!aio.radiator||!chassis.radiators) unknown.push('Radiator mounting specifications are undocumented.')
    else if (!list(chassis.radiators).includes(String(aio.radiator))) critical.push('Case does not support this radiator size.')
    if (gpu && number(gpu.length) + number(aio.frontClearance) > number(chassis.gpu)) warnings.push('Confirm radiator position and GPU clearance before assembly.')
  }
  if (cpu && cooler && (!cpu.socket||!cooler.sockets)) unknown.push('CPU or cooler mounting socket is undocumented.')
  if (cpu?.socket && cooler?.sockets && !list(cooler.sockets).includes(cpu.socket)) critical.push('Cooler mounting does not support the CPU socket.')
  if (cpu && cooler && number(cpu.watts) > number(cooler.capacity)) warnings.push('Cooling capacity should be checked for sustained CPU loads.')
  if (psu && chassis && (!chassis.psuForms||!psu.form)) unknown.push('PSU or case power supply form factor is undocumented.')
  if (psu?.form && chassis?.psuForms && !list(chassis.psuForms).includes(psu.form)) critical.push('PSU form factor does not fit the case.')
  if (psu && (!psu.watts||(cpu&&!cpu.watts)||(gpu&&!gpu.watts))) unknown.push('CPU, GPU or PSU power specifications are incomplete.')
  if (psu?.watts && number(psu.watts) < watts) critical.push('Power supply is below estimated load.')
  else if (psu && number(psu.watts) < recommended) warnings.push('Consider a higher wattage power supply for headroom.')
  if (psu) {
    const connectors = (psu.connectors ?? {}) as Record<string,number>
    const graphics = (gpu?.connectors ?? {}) as Record<string,number>
    if ((!psu.connectors&&(board||gpu||count('sata'))) || (gpu&&!gpu.connectors)) unknown.push('PSU or GPU connector specifications are incomplete.')
    if (psu.connectors && Object.entries(graphics).some(([key, value]) => (connectors[key] ?? 0) < value)) critical.push('PSU lacks the required GPU connectors.')
    if (psu.connectors && board && (connectors.eps8 ?? 0) < (number(board.eps8) || 1)) critical.push('PSU lacks the required CPU power connectors.')
    if (psu.connectors && count('sata') > (connectors.sata ?? 0)) critical.push('PSU lacks SATA power connectors.')
  }
  if (board && ((count('nvme')&&board.nvme===undefined)||(count('sata')&&board.sata===undefined))) unknown.push('Available motherboard storage slots are undocumented.')
  if (board && ((board.nvme!==undefined && count('nvme') > number(board.nvme)) || (board.sata!==undefined && count('sata') > number(board.sata)))) critical.push('Selected storage exceeds available motherboard interfaces.')
  if (board && count('nvme') && count('sata') && board.sharedStorage) warnings.push('Check the motherboard manual for shared storage lanes.')
  if (chassis && ((count('sata')&&chassis.bays===undefined)||(count('fan')&&chassis.fans===undefined))) unknown.push('Case drive bay or fan mounting limits are undocumented.')
  if (chassis?.bays!==undefined && count('sata') > number(chassis.bays)) critical.push('Selected SATA drives exceed case drive bays.')
  if (chassis?.fans!==undefined && count('fan') > number(chassis.fans)) critical.push('Selected fans exceed case mounting positions.')
  return { critical: [...new Set(critical)], warnings, unknown:[...new Set(unknown)], missing, watts, recommended }
}

export function selectOffer(offers: Offer[], part: Part, location: string) {
  const rank = { authorized: 0, manual: 0, demo: 1 }
  return offers.filter(offer => offer.component_id === part.id && offer.stock >= part.quantity &&
    (offer.supplier_id !== 'micro-center' || offer.location === location))
    .sort((a,b) => rank[a.source]-rank[b.source] ||
      (a.price-b.price)*part.quantity+a.shipping-b.shipping || a.id.localeCompare(b.id))[0]
}

export function quote(parts: Part[], offers: Offer[], settings: Settings, discountBps = 0, bundles:SupplierBundle[] = []) {
  const validation = compatibility(parts)
  const lines = parts.map(part => {
    const offer = selectOffer(offers,part,settings.micro_center_location)
    const cost = offer ? offer.price * part.quantity + offer.shipping : 0
    return { ...part, offer, cost, amount: Math.ceil(cost * (1 + settings.markup_bps/10000)) }
  })
  const bundle=bundles.filter(bundle=>bundle.stock>0&&bundle.location===settings.micro_center_location&&
    [bundle.cpu_id,bundle.motherboard_id,bundle.ram_id].every(id=>lines.some(line=>line.id===id&&line.quantity===1)))
    .sort((a,b)=>a.price-b.price||a.id.localeCompare(b.id))[0]
  let appliedBundle:SupplierBundle|undefined
  if(bundle) {
    const bundled=lines.filter(line=>[bundle.cpu_id,bundle.motherboard_id,bundle.ram_id].includes(line.id))
    const individualCost=bundled.reduce((sum,line)=>sum+line.cost,0)
    if(bundled.some(line=>!line.offer)||bundle.price<individualCost) {
      let allocated=0
      for(const [index,line] of bundled.entries()) {
        const portion=index===bundled.length-1?bundle.price-allocated:
          Math.floor(bundle.price*(individualCost&&bundled.every(item=>item.offer)?line.cost/individualCost:1/bundled.length))
        allocated+=portion
        line.offer={ id:'bundle-'+bundle.id,component_id:line.id,supplier_id:'micro-center',supplier:'Micro Center',
          sku:bundle.sku,location:bundle.location,price:portion,shipping:0,original_price:null,stock:bundle.stock,
          source:bundle.source,observed_at:bundle.observed_at,product_url:bundle.product_url,ships:false,bundle_label:bundle.label }
        line.cost=portion
        line.amount=Math.ceil(portion*(1+settings.markup_bps/10000))
      }
      appliedBundle=bundle
    }
  }
  const available = lines.every(line => line.offer&&line.enabled!==false)
  const procurement = lines.reduce((total,line) => total+line.cost,0)
  const merchandise = lines.reduce((total,line) => total+line.amount,0)
  const licensing = lines.filter(line => line.category==='os').reduce((total,line) => total+line.amount,0)
  const assembly = parts.length ? settings.assembly : 0
  const shipping = parts.length ? settings.shipping : 0
  const discount = Math.round((merchandise + assembly)*discountBps/10000)
  const subtotal = merchandise + assembly + shipping - discount
  const tax = Math.round(subtotal*settings.tax_bps/10000)
  const total = subtotal + tax
  const fee = total ? Math.ceil(total*0.029)+30 : 0
  const assemblyCost=parts.length?(settings.assembly_cost??0):0
  const profit = subtotal-procurement-shipping-fee-assemblyCost
  const sufficientMargin = subtotal > 0 && profit * 10000 >= subtotal * settings.minimum_margin_bps
  const checkout = available && sufficientMargin && !validation.missing.length && !validation.critical.length && !validation.unknown.length
  return { lines, validation, bundle:appliedBundle, assemblyCost, procurement, merchandise, markup:merchandise-procurement, licensing, available, assembly, shipping, discount, tax, subtotal, total, fee, profit, sufficientMargin, checkout }
}
export type Quote = ReturnType<typeof quote>
