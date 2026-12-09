export async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const response = await fetch('/api'+path,{ method, headers:data === undefined ? {} : { 'Content-Type':'application/json' },body:data === undefined ? undefined : JSON.stringify(data) })
  if (response.status === 204) return undefined as T
  const result = await response.json()
  if (!response.ok) throw Error(result.error ?? 'Request failed.')
  return result
}
export const money = (cents: number) => new Intl.NumberFormat('en-US',{ style:'currency',currency:'USD' }).format(cents/100)
export const date = (value: string) => new Date(value).toLocaleString()
export const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.'
