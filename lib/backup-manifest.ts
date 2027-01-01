type Obj = Record<string, unknown>
const obj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const own = (o: object,k: string) => Object.prototype.hasOwnProperty.call(o,k)

/** Validate every archive reference before any document is written to IndexedDB. */
export function validBackupManifest(value: unknown, entries: Record<string, Uint8Array>): boolean {
  if (!obj(value) || !['DOITGO','PAPERLY'].includes(String(value.app)) || (value.version !== 1 && value.version !== 2)) return false
  const paths = new Set<string>()
  const keys = (items: unknown, field: string, check: (item: Obj) => boolean) => {
    if (!Array.isArray(items)) return false
    const seen = new Set<string>()
    return items.every(item => {
      if (!obj(item) || !text(item[field]) || seen.has(item[field]) || !check(item)) return false
      seen.add(item[field]); return true
    })
  }
  const packed = (items: unknown, folder: string, name: boolean) =>
    keys(items, 'id', item => {
      if (!text(item.path) || !new RegExp('^'+folder+'/[0-9]+$').test(item.path) || paths.has(item.path) ||
          !own(entries,item.path) || !(entries[item.path] instanceof Uint8Array) || typeof item.type !== 'string' ||
          (name && typeof item.name !== 'string')) return false
      paths.add(item.path)
      return true
    })
  return packed(value.documents,'documents',true) && packed(value.signatures,'signatures',true) &&
    keys(value.activity,'id',()=>true) && keys(value.settings,'key',()=>true) &&
    (value.folders === undefined || keys(value.folders,'id', f => typeof f.name === 'string')) &&
    (value.versions === undefined || packed(value.versions,'versions',false))
}
