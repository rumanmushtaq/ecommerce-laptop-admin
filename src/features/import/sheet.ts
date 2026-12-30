import type { CategoryNode, ImportProductInput } from '@/shared'
import { toPaisa } from '@/shared'

/** Column names we understand, compared without spaces, capitals or punctuation. */
const COLUMNS = {
  sku: ['productcode', 'code', 'sku', 'itemcode', 'productsku', 'model'],
  name: ['productname', 'name', 'product', 'title', 'itemname', 'producttitle'],
  category: ['category', 'maincategory', 'productcategory'],
  subcategory: ['subcategory', 'subcat'],
  brand: ['brand', 'make', 'manufacturer'],
  price: ['price', 'websiteprice', 'websitepricers', 'pricers', 'pricepkr', 'sellingprice', 'unitprice'],
  oldPrice: ['oldprice', 'compareatprice', 'regularprice', 'mrp', 'oldpricers'],
  stock: ['stock', 'stockstatus', 'quantity', 'qty', 'availability', 'stockquantity'],
  blurb: ['shortdescription', 'blurb', 'summary'],
  description: ['description', 'details', 'longdescription'],
  image: ['mainimageurl', 'mainimage', 'image', 'imageurl', 'photo', 'photourl'],
  gallery: ['galleryimageurls', 'gallery', 'galleryimages', 'images', 'moreimages', 'imageurls', 'photos'],
} as const
type Column = keyof typeof COLUMNS

const REQUIRED: Record<string, Column> = { 'Product Code': 'sku', 'Product Name': 'name', Category: 'category', Price: 'price' }

export const MAX_FILE_BYTES = 10 * 1024 * 1024

/** A problem the admin can fix in the file. */
export class SheetError extends Error {}

export interface SheetRow {
  /** Row number as Excel shows it */
  line: number
  sku: string
  name: string
  category: string
  subcategory: string
  brand: string
  price: string
  oldPrice: string
  stock: string | null
  blurb: string
  description: string
  images: string[]
}

export interface Sheet {
  rows: SheetRow[]
  /** Headers of columns that are not used */
  ignored: string[]
}

const headerKey = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '')
const columnOf = (header: string) => (Object.keys(COLUMNS) as Column[]).find((c) => (COLUMNS[c] as readonly string[]).includes(headerKey(header)))

async function cells(file: File): Promise<string[][]> {
  if (/\.csv$/i.test(file.name)) {
    const { default: Papa } = await import('papaparse')
    const bytes = await file.arrayBuffer()
    let text: string
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      text = new TextDecoder('windows-1252').decode(bytes) // what Excel on Windows saves as plain "CSV"
    }
    return Papa.parse<string[]>(text).data
  }
  const { readSheet } = await import('read-excel-file/browser')
  const data = await readSheet(file)
  return data.map((row) => row.map((v) => (v === null || v === undefined ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v))))
}

/** Reads the first sheet of an .xlsx, or a .csv, into rows with known columns. */
export async function readProductSheet(file: File, maxRows: number): Promise<Sheet> {
  if (!/\.(xlsx|csv)$/i.test(file.name)) {
    throw new SheetError(/\.xls$/i.test(file.name) ? 'This is an old Excel file (.xls). Open it in Excel, save it as .xlsx and upload that.' : 'Choose an Excel (.xlsx) or CSV (.csv) file.')
  }
  if (file.size > MAX_FILE_BYTES) throw new SheetError('This file is over 10 MB. Split it into smaller sheets.')
  let table: string[][]
  try {
    table = await cells(file)
  } catch {
    throw new SheetError('This file could not be read. Open it in Excel, save it again as .xlsx and try once more.')
  }

  // The header is the row that names the most columns: some sheets start with a title
  let head = -1
  let best = 0
  table.slice(0, 10).forEach((row, i) => {
    const known = new Set(row.map(columnOf).filter(Boolean)).size
    if (known > best) [head, best] = [i, known]
  })
  const headers = head < 0 ? [] : table[head]!
  const at = new Map<Column, number>()
  headers.forEach((h, i) => {
    const c = columnOf(h)
    if (c && !at.has(c)) at.set(c, i)
  })
  const missing = Object.entries(REQUIRED).filter(([, c]) => !at.has(c))
  if (missing.length > 0) {
    throw new SheetError(`Missing ${missing.length === 1 ? 'column' : 'columns'}: ${missing.map(([label]) => label).join(', ')}. Add ${missing.length === 1 ? 'it' : 'them'} to the first row of your sheet.`)
  }

  const rows = table.slice(head + 1).flatMap((row, i): SheetRow[] => {
    if (row.every((v) => v.trim() === '')) return []
    const get = (c: Column) => (at.has(c) ? (row[at.get(c)!] ?? '').trim() : '')
    const links = `${get('image')}\n${get('gallery')}`.split(/[;|\n]|,\s*(?=https?:)|\s+(?=https?:)/i).map((s) => s.trim().replace(/,$/, ''))
    return [
      {
        line: head + i + 2,
        sku: get('sku').toUpperCase(),
        name: get('name').replace(/\s+/g, ' '),
        category: get('category').replace(/\s+/g, ' '),
        subcategory: get('subcategory').replace(/\s+/g, ' '),
        brand: get('brand').replace(/\s+/g, ' '),
        price: get('price'),
        oldPrice: get('oldPrice'),
        stock: at.has('stock') ? get('stock') : null,
        blurb: get('blurb').replace(/\s+/g, ' '),
        description: get('description'),
        images: [...new Set(links.filter(Boolean))].slice(0, 20),
      },
    ]
  })
  if (rows.length === 0) throw new SheetError('This sheet has no products under its header row.')
  if (rows.length > maxRows) throw new SheetError(`This sheet has ${rows.length} rows. Upload at most ${maxRows} at a time.`)
  return { rows, ignored: headers.filter((h, i) => h.trim() !== '' && ![...at.values()].includes(i)) }
}

// ---------- Categories ----------

/** What a row's category is called in the sheet, e.g. "Audio › Microphones" or just "Power Bank". */
export const categoryLabel = (r: Pick<SheetRow, 'category' | 'subcategory'>) => (r.subcategory ? `${r.category} › ${r.subcategory}` : r.category)

const singular = (w: string) => (w === 'mice' ? 'mouse' : w.length > 3 ? w.replace(/ies$/, 'y').replace(/(x|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1') : w)
/** "Keyboard/Mouse/Pad" and "Keyboards, Mice & Pads" are the same words. */
const words = (s: string) => new Set((s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w !== 'and').map(singular))
function likeness(a: string, b: string): number {
  const [x, y] = [words(a), words(b)]
  const both = [...x].filter((w) => y.has(w)).length
  return both === 0 ? 0 : both / (x.size + y.size - both)
}

export const findCategory = (tree: CategoryNode[], name: string) => tree.find((c) => likeness(c.name, name) === 1)

/** The subcategory in the shop that a sheet category means, or null when nothing is close enough. */
export function matchSubcategory(tree: CategoryNode[], category: string, subcategory: string): string | null {
  const parent = findCategory(tree, category)
  const wanted = subcategory || category
  const pool = (subcategory && parent ? [parent] : tree).flatMap((c) => c.subcategories)
  const best = pool.map((s) => ({ id: s.id, score: likeness(s.name, wanted) })).sort((a, b) => b.score - a.score)[0]
  if (best && best.score >= (subcategory ? 1 : 0.6)) return best.id
  return !subcategory && parent?.subcategories.length === 1 ? parent.subcategories[0]!.id : null
}

// ---------- Rows → products ----------

/** Cuts at a word, so the text never ends in the middle of one. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2)).replace(/[\s,;:.–—-]+$/, '')}…`
}

function money(text: string): number | null {
  const n = text.replace(/^(rs\.?|pkr)\s*/i, '').replace(/\/-$/, '').replace(/[,\s]/g, '')
  return /^\d+(\.\d+)?$/.test(n) ? toPaisa(Number(n)) : null
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
/** No Brand column: a brand the shop already has, when the product name starts with it. */
function brandFrom(name: string, brands: string[]): string {
  const start = plain(name)
  return brands.filter((b) => plain(b).length > 2 && start.startsWith(plain(b))).sort((a, b) => b.length - a.length)[0] ?? 'Generic'
}

/** The product the API gets for a row (still to be checked with importProductSchema), or what is wrong with the row. */
export function toProduct(r: SheetRow, subcategoryId: string, options: { inStock: number; brands: string[] }): { product: ImportProductInput } | { problem: string } {
  if (!r.sku) return { problem: 'Product code is missing' }
  const price = money(r.price)
  if (r.price && price === null) return { problem: `Price “${clip(r.price, 20)}” is not a number` }
  const old = money(r.oldPrice)

  let stock: number
  if (r.stock === null || /^(in ?stock|available|yes)$/i.test(r.stock)) stock = options.inStock
  else if (/^\d[\d,]*(\.0+)?$/.test(r.stock)) stock = Number(r.stock.replaceAll(',', ''))
  else if (r.stock === '' || /out of|coming|sold|unavailable|^no$/i.test(r.stock)) stock = 0
  else return { problem: `Stock “${clip(r.stock, 20)}” is not a number` }

  const name = clip(r.name, 120)
  const brand = r.brand || brandFrom(name, options.brands)
  const text = r.blurb || r.description.replace(/\s+/g, ' ')
  return {
    product: {
      sku: r.sku,
      name,
      subcategoryId,
      brand,
      blurb: text.length >= 10 ? clip(text, 240) : `${name} from Elite IT Traders`,
      description: clip(r.description, 5000),
      price: price || null,
      compareAtPrice: price && old && old > price ? old : null,
      stock,
      images: r.images,
    },
  }
}

export const TEMPLATE = [
  ['Product Code', 'Product Name', 'Category', 'Subcategory', 'Brand', 'Price', 'Old Price', 'Stock', 'Short Description', 'Description', 'Main Image URL', 'Gallery Image URLs'],
  ['PB-1001', 'Joyroom 20000mAh Power Bank', 'Power & Charging', 'Power Banks', 'Joyroom', '4500', '5200', '25', 'Charges a phone up to four times.', '20000mAh battery with two USB ports and a USB-C port.', 'https://example.com/power-bank.jpg', 'https://example.com/side.jpg; https://example.com/box.jpg'],
]
