export const categories = {
  cpu: 'Processor', gpu: 'Graphics card', motherboard: 'Motherboard', ram: 'Memory',
  nvme: 'NVMe storage', sata: 'SATA storage', psu: 'Power supply', case: 'Case',
  air: 'Air cooler', aio: 'Liquid cooler', fan: 'Case fan', os: 'Operating system',
} as const
export type Category = keyof typeof categories
export type Specs = Record<string, string | number | string[] | boolean | Record<string, number | string>>
export type Component = { id: string; category: Category; name: string; manufacturer: string; model: string; sku: string; description: string; warranty: string; specs: Specs; image_url?: string; image_credit?: string }
export type Offer = { id: string; component_id: string; supplier_id: string; supplier: string; sku: string; location: string; price: number; shipping: number; original_price: number | null; stock: number; source: 'demo' | 'manual' | 'authorized'; observed_at: string; product_url: string | null }
export type Selection = { component_id: string; quantity: number }[]
export type Part = Component & { quantity: number }
export type Settings = { markup_bps: number; assembly: number; shipping: number; tax_bps: number; minimum_margin_bps: number; micro_center_location: string }
export const stages = ['Order received','Payment confirmed','Components ordered','Components received','PC assembly','Driver and operating system installation','Stress testing and benchmarking','Quality inspection','Ready for pickup or shipping','Delivered']
export const presets = [
  { name: 'Vector', kind: 'Gaming PC', description: 'A balanced 1440p gaming build with fast DDR5 memory.', ids: ['r7600','r7700xt','b650','ddr5','p44','rm750','airflow','peerless'] },
  { name: 'Vertex', kind: 'Workstation', description: 'More CPU cores, memory and storage for demanding creative work.', ids: ['r7900','r7700xt','b650','ddr5-64','p44-2','rm750','airflow','liquid240'] },
]
