import type { CSSProperties } from 'react'
import type { Category,Component } from '../server/catalog.js'

const illustrationVariants:Record<Exclude<Category,'cpu'|'gpu'>,string[]>={
  motherboard:['motherboard','motherboard-compact'],
  ram:['ram','ram-silver'],
  nvme:['nvme','nvme-angle'],
  sata:['sata'],
  psu:['psu','psu-modular'],
  case:['case','case-compact'],
  air:['air','air-silver'],
  aio:['aio'],
  fan:['fan','fan-white'],
  os:['os'],
  network:['network-card'],
  monitor:['monitor-display'],
  thermal:['thermal-paste'],
  accessory:['accessory-cable'],
  peripheral:['peripheral-input'],
}

function fingerprint(value:string) {
  let hash=2166136261
  for(const character of value) hash=Math.imul(hash^character.charCodeAt(0),16777619)
  return hash>>>0
}

function hardwareIllustration(part:Component,variation:number) {
  if(part.category==='cpu') {
    const model=part.model.toLowerCase()
    if(part.specs.tier==='Workstation / server'||/xeon|epyc|threadripper/.test(model)) return 'cpu-server'
    if(part.manufacturer.toLowerCase()==='intel') return 'cpu-intel'
    return part.specs.socket==='AM4'?'cpu-am4':part.specs.socket==='AM5'?'cpu-am5':'cpu'
  }
  if(part.category==='gpu') {
    if(part.specs.tier==='Workstation / server') return 'gpu-passive'
    return ['gpu','gpu-dual','gpu-triple','gpu-silver'][variation%4]
  }
  const model=part.model.toLowerCase()
  if(part.category==='sata'&&(/hard (disk|drive)|\bhdd\b/.test(model)||part.specs.rpm)) return 'sata-hdd'
  if(part.category==='aio'&&part.specs.radiator===120) return 'aio-compact'
  if(part.category==='network'&&/wi-?fi|wireless/.test(model)) return 'network-wireless'
  if(part.category==='peripheral'&&/controller|gamepad/.test(model)) return 'peripheral-controller'
  if(part.category==='os'&&/usb/.test(model)) return 'os-installer'
  const variants=illustrationVariants[part.category]
  return variants[variation%variants.length]
}

export function ComponentImage({part,thumbnail=false}:{part:Component;thumbnail?:boolean}) {
  const className='component-image'+(thumbnail?' component-image-thumbnail':'')
  if(part.image_url) return <div className={className}>
    <img src={part.image_url} loading="lazy" alt={thumbnail?'':part.name}/>
  </div>

  const variation=fingerprint(part.id)
  const artwork=hardwareIllustration(part,variation)
  const style={
    '--art-hue':String(189+((variation>>>5)%76)),
    '--art-position':(28+((variation>>>13)%45))+'%',
    '--art-angle':(-5+((variation>>>20)%11))+'deg',
  } as CSSProperties
  return <div className={className+' component-illustration'} style={style}
    role={thumbnail?undefined:'img'} aria-label={thumbnail?undefined:part.name+' illustration'}
    aria-hidden={thumbnail||undefined}>
    <img src={'/parts/'+artwork+'.webp'} alt="" loading="lazy"/>
    <div className="component-art-caption" aria-hidden="true">
      <span>{part.manufacturer}</span><strong>{part.model}</strong>
    </div>
  </div>
}
