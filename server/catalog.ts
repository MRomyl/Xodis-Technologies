export const categories = {
  cpu: 'Processor', gpu: 'Graphics card', motherboard: 'Motherboard', ram: 'Memory',
  nvme: 'NVMe storage', sata: 'SATA storage', psu: 'Power supply', case: 'Case',
  air: 'Air cooler', aio: 'Liquid cooler', fan: 'Case fan', os: 'Operating system',
  thermal:'Thermal paste', accessory:'Accessory', network:'Network card', monitor:'Monitor', peripheral:'Peripheral',
} as const
export type Category = keyof typeof categories
export type Specs = Record<string, string | number | string[] | boolean | Record<string, number | string>>
export type Component = { id: string; category: Category; name: string; manufacturer: string; model: string; sku: string; description: string; warranty: string; specs: Specs; image_url?: string; image_credit?: string; source_url?: string; source_name?: string; released_on?: string; enabled?: boolean }
export type Offer = { id: string; component_id: string; supplier_id: string; supplier: string; sku: string; location: string; price: number; shipping: number; original_price: number | null; stock: number; source: 'demo' | 'manual' | 'authorized'; observed_at: string; product_url: string | null; ships?: boolean|null; price_overridden?:boolean; override_at?:string|null; stale?:boolean; bundle_label?:string }
export type Selection = { component_id: string; quantity: number }[]
export type Part = Component & { quantity: number }
export type Settings = { markup_bps: number; assembly: number; shipping: number; tax_bps: number; minimum_margin_bps: number; assembly_cost?:number; micro_center_location: string }
export const stages = ['Order received','Payment confirmed','Components ordered','Components received','PC assembly','Driver and operating system installation','Stress testing and benchmarking','Quality inspection','Ready for pickup or shipping','Delivered']
export const presets = [
  { name: 'Vector', kind: 'Gaming PC', description: 'A balanced 1440p gaming build with fast DDR5 memory.', ids: ['r7600','r7700xt','b650','ddr5','p44','rm750','airflow','peerless'] },
  { name: 'Vertex', kind: 'Workstation', description: 'More CPU cores, memory and storage for demanding creative work.', ids: ['r7900','r7700xt','b650','ddr5-64','p44-2','rm750','airflow','liquid240'] },
]

export const facets:Partial<Record<Category,Record<string,string>>> = {
 cpu:{socket:'Socket',cores:'Cores',threads:'Threads',generation:'Generation',integratedGraphics:'Integrated graphics',boostGHz:'Boost GHz',tdp:'TDP (W)',cache:'Cache (MB)',tier:'Tier'},
 gpu:{chipset:'GPU chipset',vram:'VRAM (GB)',length:'Length (mm)',watts:'Board power (W)',memoryType:'Memory type',tier:'Tier'},
 motherboard:{socket:'Socket',chipset:'Chipset',form:'Form factor',memory:'Memory type',wifi:'Wi-Fi',pcie:'PCIe',nvme:'M.2 slots'},
 ram:{memory:'Memory type',capacity:'Capacity (GB)',sticks:'Modules',speed:'Speed (MT/s)',latency:'CAS latency',rgb:'RGB'},
 nvme:{capacity:'Capacity (GB)',interface:'Interface',form:'Form factor',read:'Read MB/s',write:'Write MB/s'},
 sata:{capacity:'Capacity (GB)',interface:'Interface',form:'Form factor',read:'Read MB/s',write:'Write MB/s'},
 psu:{watts:'Wattage',form:'Form factor',efficiency:'Efficiency',modular:'Modular'},
 case:{form:'Form factor',gpu:'GPU clearance (mm)',cooler:'Cooler clearance (mm)',fans:'Fan mounts'},
 air:{height:'Height (mm)',capacity:'Thermal rating (W)'},aio:{radiator:'Radiator (mm)',capacity:'Thermal rating (W)'},fan:{size:'Size (mm)',watts:'Power (W)'},
}

export const priceBands = {
  under50:{label:'Under $50',min:0,max:5000},
  '50to100':{label:'$50–$99.99',min:5000,max:10000},
  '100to250':{label:'$100–$249.99',min:10000,max:25000},
  '250to500':{label:'$250–$499.99',min:25000,max:50000},
  '500to1000':{label:'$500–$999.99',min:50000,max:100000},
  over1000:{label:'$1,000 and up',min:100000,max:null},
} as const

export type SupplierBundle={id:string;label:string;location:string;sku:string;cpu_id:string;motherboard_id:string;ram_id:string;price:number;stock:number;source:'manual'|'authorized';observed_at:string;product_url:string}
