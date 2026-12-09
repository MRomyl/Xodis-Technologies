import type { Category, Offer, Part, Settings } from './catalog.js'

export function compatibility(parts: Part[]) {
  const critical: string[] = []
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
  const recommended = Math.max(450, Math.ceil(watts * 1.3 / 50) * 50)
  const missing = (['cpu','motherboard','ram','psu','case'] as Category[]).filter(key => !get(key))
  if (!gpu && !cpu?.integratedGraphics) missing.push('gpu')
  if (!cooler) missing.push('air')
  if (!get('nvme') && !get('sata')) missing.push('nvme')
  for (const key of ['cpu','motherboard','gpu','psu','case','air','aio','os'] as const) {
    if (count(key) > 1) critical.push('Only one ' + key + ' can be installed.')
  }
  if (air && aio) critical.push('Choose one CPU cooler.')
  if (cpu && board) {
    if (!cpu.socket || !board.socket || cpu.socket !== board.socket) critical.push('CPU and motherboard sockets do not match.')
    else if (!list(board.generations).includes(cpu.generation)) {
      const requirement = (board.biosRequirements as Record<string,string> | undefined)?.[String(cpu.generation)]
      if (!requirement) critical.push('The selected chipset and BIOS have no documented support for this processor.')
      else if (board.bios !== requirement && !list(board.compatibleBios).includes(board.bios)) critical.push('Confirm motherboard firmware supports this CPU. Required BIOS: ' + requirement + '.')
    }
  }
  if (board && ram.length) {
    if (ram.some(item => item.specs.memory !== board.memory)) critical.push('Memory generation does not match motherboard.')
    if (ram.reduce((total, item) => total + number(item.specs.capacity) * item.quantity, 0) > number(board.maxRam)) critical.push('RAM capacity exceeds motherboard limits.')
    if (ram.reduce((total, item) => total + number(item.specs.sticks) * item.quantity, 0) > number(board.dimms)) critical.push('The memory kits exceed the available DIMM slots.')
    if (ram.some(item => number(item.specs.speed) > number(board.maxSpeed))) warnings.push('Memory may run below its advertised speed.')
    if (ram.length > 1) warnings.push('Mixing memory kits may require reduced speeds or manual tuning.')
  }
  if (board && chassis && !list(chassis.forms).includes(board.form)) critical.push('Motherboard form factor does not fit the case.')
  if (gpu && chassis && (number(gpu.length) > number(chassis.gpu) || number(gpu.slots) > number(chassis.slots))) critical.push('Graphics card exceeds case clearance.')
  if (air && chassis && number(air.height) > number(chassis.cooler)) critical.push('Air cooler exceeds case height clearance.')
  if (aio && chassis) {
    if (!list(chassis.radiators).includes(String(aio.radiator))) critical.push('Case does not support this radiator size.')
    if (gpu && number(gpu.length) + number(aio.frontClearance) > number(chassis.gpu)) warnings.push('Confirm radiator position and GPU clearance before assembly.')
  }
  if (cpu && cooler && !list(cooler.sockets).includes(cpu.socket)) critical.push('Cooler mounting does not support the CPU socket.')
  if (cpu && cooler && number(cpu.watts) > number(cooler.capacity)) warnings.push('Cooling capacity should be checked for sustained CPU loads.')
  if (psu && chassis && !list(chassis.psuForms).includes(psu.form)) critical.push('PSU form factor does not fit the case.')
  if (psu && number(psu.watts) < watts) critical.push('Power supply is below estimated load.')
  else if (psu && number(psu.watts) < recommended) warnings.push('Consider a higher wattage power supply for headroom.')
  if (psu) {
    const connectors = (psu.connectors ?? {}) as Record<string,number>
    const graphics = (gpu?.connectors ?? {}) as Record<string,number>
    if (Object.entries(graphics).some(([key, value]) => (connectors[key] ?? 0) < value)) critical.push('PSU lacks the required GPU connectors.')
    if (board && (connectors.eps8 ?? 0) < (number(board.eps8) || 1)) critical.push('PSU lacks the required CPU power connectors.')
    if (count('sata') > (connectors.sata ?? 0)) critical.push('PSU lacks SATA power connectors.')
  }
  if (board && (count('nvme') > number(board.nvme) || count('sata') > number(board.sata))) critical.push('Selected storage exceeds available motherboard interfaces.')
  if (board && count('nvme') && count('sata') && board.sharedStorage) warnings.push('Check the motherboard manual for shared storage lanes.')
  if (chassis && count('sata') > number(chassis.bays)) critical.push('Selected SATA drives exceed case drive bays.')
  if (chassis && count('fan') > number(chassis.fans)) critical.push('Selected fans exceed case mounting positions.')
  return { critical: [...new Set(critical)], warnings, missing, watts, recommended }
}

export function selectOffer(offers: Offer[], part: Part, location: string) {
  const rank = { authorized: 0, manual: 0, demo: 1 }
  return offers.filter(offer => offer.component_id === part.id && offer.stock >= part.quantity &&
    (offer.supplier_id !== 'micro-center' || offer.location === location))
    .sort((a,b) => rank[a.source]-rank[b.source] ||
      (a.price-b.price)*part.quantity+a.shipping-b.shipping || a.id.localeCompare(b.id))[0]
}

export function quote(parts: Part[], offers: Offer[], settings: Settings, discountBps = 0) {
  const validation = compatibility(parts)
  const lines = parts.map(part => {
    const offer = selectOffer(offers,part,settings.micro_center_location)
    const cost = offer ? offer.price * part.quantity + offer.shipping : 0
    return { ...part, offer, cost, amount: Math.ceil(cost * (1 + settings.markup_bps/10000)) }
  })
  const available = lines.every(line => line.offer)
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
  const profit = subtotal-procurement-shipping-fee
  const sufficientMargin = subtotal > 0 && profit * 10000 >= subtotal * settings.minimum_margin_bps
  const checkout = available && sufficientMargin && !validation.missing.length && !validation.critical.length
  return { lines, validation, procurement, merchandise, licensing, available, assembly, shipping, discount, tax, subtotal, total, fee, profit, sufficientMargin, checkout }
}
export type Quote = ReturnType<typeof quote>
