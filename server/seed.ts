import type pg from 'pg'
import type { Category, Specs } from './catalog.js'

const entries: [string, Category, string, string, number, Specs][] = [
  ['r7600','cpu','AMD','Ryzen 5 7600',17900,{ socket:'AM5', watts:88, generation:'Ryzen 7000', cores:6, integratedGraphics:true, threads:12, tdp:65 }],
  ['r7900','cpu','AMD','Ryzen 9 7900',32900,{ socket:'AM5', watts:88, generation:'Ryzen 7000', cores:12, integratedGraphics:true, threads:24, tdp:65 }],
  ['i12400','cpu','Intel','Core i5-12400',12200,{ socket:'LGA1700', watts:117, generation:'12th Gen', cores:6, integratedGraphics:true, threads:12, tdp:65, cache:18, boostGHz:4.4 }],
  ['r7700xt','gpu','Sapphire','Pulse Radeon RX 7700 XT',39900,{ length:280, watts:230, connectors:{ pcie8:2 }, slots:3, vram:12, memoryType:'GDDR6', memoryBandwidth:432, recommendedPsu:700 }],
  ['r7600xt','gpu','Sapphire','Pulse Radeon RX 7600 XT',30900,{ length:250, watts:192, connectors:{ pcie8:2 }, slots:3, vram:16, memoryType:'GDDR6', memoryBandwidth:288, recommendedPsu:600 }],
  ['b650','motherboard','MSI','PRO B650-P WIFI',17900,{ socket:'AM5', chipset:'B650', generations:['Ryzen 7000'], bios:'7D78v10', memory:'DDR5', maxRam:256, maxSpeed:6000, dimms:4, form:'ATX', nvme:2, sata:6, displayOutputs:true }],
  ['b660','motherboard','MSI','PRO B660M-A DDR4',11900,{ socket:'LGA1700', chipset:'B660', generations:['12th Gen'], bios:'7D43v10', memory:'DDR4', maxRam:128, maxSpeed:4800, dimms:4, form:'mATX', nvme:2, sata:4, displayOutputs:true }],
  ['ddr5','ram','G.Skill','Flare X5 DDR5-6000 32 GB',9700,{ memory:'DDR5', capacity:32, speed:6000, sticks:2 }],
  ['ddr5-64','ram','G.Skill','Flare X5 DDR5-6000 64 GB',17900,{ memory:'DDR5', capacity:64, speed:6000, sticks:2 }],
  ['ddr4','ram','Corsair','Vengeance LPX DDR4-3200 32 GB',6200,{ memory:'DDR4', capacity:32, speed:3200, sticks:2 }],
  ['p44','nvme','Solidigm','P44 Pro 1 TB',7900,{ interface:'NVMe PCIe 4.0', capacity:1000, length:80 }],
  ['p44-2','nvme','Solidigm','P44 Pro 2 TB',12900,{ interface:'NVMe PCIe 4.0', capacity:2000, length:80 }],
  ['mx500','sata','Crucial','MX500 1 TB',6900,{ interface:'SATA', capacity:1000, form:'2.5-inch' }],
  ['rm750','psu','Corsair','RM750e',9900,{ watts:750, form:'ATX', connectors:{ pcie8:3, eps8:2, sata:6 } }],
  ['airflow','case','Corsair','4000D Airflow',8900,{ forms:['ATX','mATX','ITX'], gpu:360, cooler:170, radiators:[120,240,280,360].map(String), fans:6, bays:2, psuForms:['ATX'], slots:7 }],
  ['peerless','air','Thermalright','Peerless Assassin 120 SE',3900,{ height:155, sockets:['AM5','LGA1700'], capacity:200 }],
  ['liquid240','aio','Arctic','Liquid Freezer III 240',8900,{ radiator:240, sockets:['AM5','LGA1700'], capacity:240, frontClearance:63 }],
  ['p12','fan','Arctic','P12 PWM PST',1100,{ size:120, watts:3 }],
  ['win11','os','Microsoft','Windows 11 Home',13900,{ edition:'Home', architecture:'x64' }],
]
const specSources:Record<string,[string,string]> = {
  r7600:['AMD processor specifications','https://www.amd.com/en/products/processors/laptop/ryzen/7000-series/amd-ryzen-5-7600.html'],
  r7900:['AMD processor specifications','https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-9-7900.html'],
  b660:['MSI motherboard specifications','https://www.msi.com/Motherboard/PRO-B660M-A-DDR4/Specification'],
  b650:['MSI motherboard specifications','https://www.msi.com/Motherboard/PRO-B650-P-WIFI/Specification'],
  i12400:['Intel processor specifications','https://www.intel.com/content/www/us/en/products/sku/134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html'],
  r7700xt:['AMD graphics specifications','https://www.amd.com/en/products/graphics/desktops/radeon/7000-series/amd-radeon-rx-7700-xt.html'],
  r7600xt:['AMD graphics specifications','https://www.amd.com/en/products/graphics/desktops/radeon/7000-series/amd-radeon-rx-7600-xt.html'],
}
export async function seed(db: pg.PoolClient) {
  for (const [id,category,manufacturer,name,price,specs] of entries) {
    await db.query('INSERT INTO components(id,category,manufacturer,model,sku,name,description,specs,source_name,source_url) VALUES($1,$2,$3,$4,$5,$4,$6,$7,$8,$9) ON CONFLICT DO NOTHING',
      [id,category,manufacturer,name,'DEMO-'+id.toUpperCase(),'Representative hardware specifications for the Xodis demonstration catalog.',JSON.stringify(specs),specSources[id]?.[0]??null,specSources[id]?.[1]??null])
    const offer = await db.query("INSERT INTO offers(component_id,supplier_id,sku,price,stock,source) VALUES($1,'demo',$1,$2,12,'demo') ON CONFLICT DO NOTHING RETURNING id",[id,price])
    if (offer.rowCount) await db.query("INSERT INTO offer_history(offer_id,price,shipping,stock,source) VALUES($1,$2,0,12,'demo')",[offer.rows[0].id,price])
  }
  await db.query("INSERT INTO discounts(code,bps) VALUES('XODIS5',500) ON CONFLICT DO NOTHING")
}
