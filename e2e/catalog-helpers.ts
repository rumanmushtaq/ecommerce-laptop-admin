import type { BrowserContext, Page, Route } from '@playwright/test'
import {
  can,
  type AttributeDto,
  type BrandDto,
  type CategoryNode,
  type ProductDetail,
  type ProductListItem,
  type Role,
  type VariantDto,
} from '../src/shared'
import { ADMIN_URL } from './env'
import { USERS } from './fixtures'

/**
 * In-memory stand-in for the catalog API (docs/catalog-contract.md), installed with page.route('**\/api/**').
 * UI specs use it so they run before the backend routes exist, and so they can produce answers on demand
 * (SLUG_TAKEN, IN_USE, OPTION_IN_USE, SKU_TAKEN…). State lives in the test process for assertions.
 */

/** 1×1 PNG for uploads. */
export const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

export const pngFile = (name = 'photo.png') => ({ name, mimeType: 'image/png', buffer: PNG_1PX })

type Sub = CategoryNode['subcategories'][number]
type StoredCategory = Omit<CategoryNode, 'productCount' | 'subcategories'> & { subcategories: Omit<Sub, 'productCount'>[] }
type StoredBrand = Omit<BrandDto, 'productCount'>
type StoredProduct = ProductDetail & { costs: Record<string, number | undefined> }

export interface Call {
  method: string
  path: string
  query: URLSearchParams
  body: unknown
}

interface Override {
  method: string
  path: RegExp
  status: number
  body: unknown
  once: boolean
}

let seq = 0
const nextId = (prefix: string) => `${prefix}_${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`
const slugify = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
const now = () => new Date().toISOString()

const PALETTE = [
  ['#ff7a1a', '#3b1d0a'],
  ['#7aa2ff', '#0f1a33'],
  ['#5ee6b0', '#0b2a22'],
  ['#ffb35c', '#2e1b06'],
  ['#c084fc', '#1f1033'],
  ['#f472b6', '#2d0f1f'],
]

/** A dark gradient card with a simple laptop outline, used as the seed images. */
export function seedSvg(index: number, label = '') {
  const [a, b] = PALETTE[index % PALETTE.length]!
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><radialGradient id="g" cx="30%" cy="20%" r="90%"><stop offset="0" stop-color="${a}" stop-opacity=".55"/><stop offset="1" stop-color="${b}"/></radialGradient></defs><rect width="400" height="400" fill="#111112"/><rect width="400" height="400" fill="url(#g)"/><rect x="90" y="120" width="220" height="140" rx="10" fill="none" stroke="#f5f3f0" stroke-opacity=".85" stroke-width="8"/><path d="M60 280h280l-20 26H80z" fill="#f5f3f0" fill-opacity=".85"/><text x="200" y="350" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#f5f3f0" fill-opacity=".6">${label}</text></svg>`
}

export class FakeCatalog {
  categories: StoredCategory[] = []
  attributes: AttributeDto[] = []
  brands: StoredBrand[] = []
  products: StoredProduct[] = []
  calls: Call[] = []
  uploadMode: 'local' | 'cloudinary' = 'local'
  private overrides: Override[] = []

  constructor(public role: Role = 'OWNER') {}

  /** Next matching request gets this answer instead (e.g. 409 SKU_TAKEN). */
  failOnce(method: string, path: RegExp, status: number, code: string, message: string, fields?: Record<string, string>) {
    this.overrides.push({ method, path, status, body: { statusCode: status, code, message, fields }, once: true })
  }

  callsTo(method: string, path: string | RegExp) {
    return this.calls.filter((c) => c.method === method && (typeof path === 'string' ? c.path === path : path.test(c.path)))
  }

  // ---------- seeding ----------

  addCategory(name: string, subs: string[] = [], extra: Partial<StoredCategory> = {}) {
    const category: StoredCategory = {
      id: nextId('cat'),
      name,
      slug: slugify(name),
      description: null,
      image: null,
      sortOrder: this.categories.length,
      active: true,
      subcategories: subs.map((s, i) => ({ id: nextId('sub'), name: s, slug: slugify(s), image: null, sortOrder: i, active: true })),
      ...extra,
    }
    this.categories.push(category)
    return category
  }

  addAttribute(categoryId: string, a: Pick<AttributeDto, 'name' | 'key' | 'type'> & Partial<AttributeDto>) {
    const attribute: AttributeDto = {
      id: nextId('attr'),
      categoryId,
      unit: null,
      options: [],
      filterable: true,
      sortOrder: this.attributes.filter((x) => x.categoryId === categoryId).length,
      usedBy: 0,
      ...a,
    }
    this.attributes.push(attribute)
    return attribute
  }

  addBrand(name: string, logo: StoredBrand['logo'] = null) {
    const brand: StoredBrand = { id: nextId('brand'), name, slug: slugify(name), logo }
    this.brands.push(brand)
    return brand
  }

  addProduct(p: {
    name: string
    brand: StoredBrand
    category: StoredCategory
    sub?: number
    status?: ProductDetail['status']
    images?: number
    variants: { sku: string; name: string; price: number; stock?: number; lowStockAt?: number; cost?: number; compareAt?: number }[]
    specs?: { attribute: AttributeDto; value: string }[]
    updatedAt?: string
    featured?: boolean
  }) {
    const subcategory = p.category.subcategories[p.sub ?? 0]!
    const id = nextId('prod')
    const product: StoredProduct = {
      id,
      name: p.name,
      slug: slugify(p.name),
      blurb: `${p.name} with a fast CPU and a bright screen.`,
      description: null,
      status: p.status ?? 'ACTIVE',
      featured: p.featured ?? false,
      badge: null,
      rating: 4.6,
      reviewCount: 12,
      brand: { id: p.brand.id, name: p.brand.name },
      category: { id: p.category.id, name: p.category.name },
      subcategory: { id: subcategory.id, name: subcategory.name },
      attributes: (p.specs ?? []).map((s) => ({ attributeId: s.attribute.id, key: s.attribute.key, name: s.attribute.name, value: s.value, unit: s.attribute.unit })),
      images: Array.from({ length: p.images ?? 1 }, (_, i) => ({
        id: nextId('img'),
        url: `/api/uploads/products/seed-${(this.products.length + i) % PALETTE.length}.svg`,
        publicId: null,
        alt: null,
        variantSku: null,
        sortOrder: i,
      })),
      variants: p.variants.map((v) => ({
        id: nextId('var'),
        sku: v.sku,
        name: v.name,
        options: {},
        price: v.price,
        compareAtPrice: v.compareAt ?? null,
        stock: v.stock ?? 10,
        lowStockAt: v.lowStockAt ?? 3,
        active: true,
      })),
      createdAt: p.updatedAt ?? now(),
      updatedAt: p.updatedAt ?? now(),
      costs: {},
    }
    product.variants.forEach((v, i) => (product.costs[v.id] = p.variants[i]!.cost))
    this.products.push(product)
    return product
  }

  /** A small realistic catalog: 3 categories, specs for Laptops, 4 brands, 8 products (one low on stock). */
  seed() {
    const laptops = this.addCategory('Laptops', ['Gaming laptops', 'Ultrabooks', 'Workstations'], {
      description: 'Portable machines for work and play.',
      image: { url: '/api/uploads/categories/seed-0.svg', publicId: null },
    })
    const desktops = this.addCategory('Desktops', ['Gaming PCs', 'Mini PCs'], { image: { url: '/api/uploads/categories/seed-1.svg', publicId: null } })
    this.addCategory('Displays', ['Monitors'], { image: { url: '/api/uploads/categories/seed-2.svg', publicId: null } })
    const memory = this.addAttribute(laptops.id, { name: 'Memory', key: 'memory', type: 'SELECT', options: ['8 GB', '16 GB', '32 GB', '64 GB'], unit: null })
    const screen = this.addAttribute(laptops.id, { name: 'Screen size', key: 'screen_size', type: 'NUMBER', unit: 'inch' })
    this.addAttribute(laptops.id, { name: 'Touchscreen', key: 'touchscreen', type: 'BOOLEAN', filterable: false })
    this.addAttribute(laptops.id, { name: 'Processor', key: 'cpu', type: 'TEXT' })
    const asus = this.addBrand('ASUS', { url: '/api/uploads/brands/seed-1.svg', publicId: null })
    const apple = this.addBrand('Apple', { url: '/api/uploads/brands/seed-4.svg', publicId: null })
    const lenovo = this.addBrand('Lenovo', { url: '/api/uploads/brands/seed-2.svg', publicId: null })
    this.addBrand('Dell')
    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()
    this.addProduct({ name: 'ASUS ROG Zephyrus G14', brand: asus, category: laptops, featured: true, variants: [{ sku: 'ROG-G14-16', name: '16 GB · 1 TB', price: 449_999_00, stock: 7, cost: 380_000_00 }, { sku: 'ROG-G14-32', name: '32 GB · 1 TB', price: 529_999_00, stock: 2, cost: 450_000_00 }], specs: [{ attribute: memory, value: '16 GB' }, { attribute: screen, value: '14' }], updatedAt: day(0.1) })
    this.addProduct({ name: 'MacBook Air 13 M3', brand: apple, category: laptops, sub: 1, variants: [{ sku: 'MBA13-M3-8', name: '8 GB · 256 GB', price: 289_999_00, stock: 14 }], updatedAt: day(1) })
    this.addProduct({ name: 'MacBook Pro 14 M4 Pro', brand: apple, category: laptops, sub: 2, variants: [{ sku: 'MBP14-M4P', name: '24 GB · 1 TB', price: 649_999_00, stock: 1, lowStockAt: 2 }], updatedAt: day(2) })
    this.addProduct({ name: 'Lenovo Legion Pro 7i', brand: lenovo, category: laptops, variants: [{ sku: 'LEGION-7I', name: '32 GB · 2 TB', price: 599_999_00, stock: 5 }], updatedAt: day(3) })
    this.addProduct({ name: 'Lenovo ThinkPad X1 Carbon', brand: lenovo, category: laptops, sub: 1, status: 'DRAFT', images: 0, variants: [{ sku: 'X1C-G12', name: '16 GB · 512 GB', price: 399_999_00, stock: 0 }], updatedAt: day(4) })
    this.addProduct({ name: 'ASUS ROG Strix G16 Desktop', brand: asus, category: desktops, variants: [{ sku: 'STRIX-G16DT', name: 'RTX 4070', price: 419_999_00, stock: 4 }], updatedAt: day(6) })
    this.addProduct({ name: 'ASUS NUC 14 Pro', brand: asus, category: desktops, sub: 1, variants: [{ sku: 'NUC14-PRO', name: 'Core Ultra 5', price: 159_999_00, stock: 9 }], updatedAt: day(8) })
    this.addProduct({ name: 'ASUS Zenbook 14 OLED', brand: asus, category: laptops, sub: 1, status: 'ARCHIVED', variants: [{ sku: 'ZEN14-OLED', name: '16 GB · 1 TB', price: 259_999_00, stock: 0 }], updatedAt: day(30) })
    return { laptops, desktops, memory, screen, asus, apple, lenovo }
  }

  // ---------- serialisers ----------

  private productsIn = (pred: (p: StoredProduct) => boolean) => this.products.filter(pred).length

  categoryNode(c: StoredCategory): CategoryNode {
    return {
      ...c,
      productCount: this.productsIn((p) => p.category.id === c.id),
      subcategories: [...c.subcategories]
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
        .map((s) => ({ ...s, productCount: this.productsIn((p) => p.subcategory.id === s.id) })),
    }
  }

  brandDto(b: StoredBrand): BrandDto {
    return { ...b, productCount: this.productsIn((p) => p.brand.id === b.id) }
  }

  attributeDto(a: AttributeDto): AttributeDto {
    return { ...a, usedBy: this.productsIn((p) => p.attributes.some((x) => x.attributeId === a.id)) }
  }

  productDetail(p: StoredProduct): ProductDetail {
    const showCost = can(this.role, 'costs.view')
    const { costs, ...rest } = p
    return {
      ...rest,
      variants: p.variants.map((v): VariantDto => (showCost && costs[v.id] !== undefined ? { ...v, costPrice: costs[v.id] } : { ...v })),
    }
  }

  listItem(p: StoredProduct): ProductListItem {
    const active = p.variants.filter((v) => v.active)
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      status: p.status,
      featured: p.featured,
      brand: p.brand,
      category: p.category,
      subcategory: p.subcategory,
      image: p.images[0]?.url ?? null,
      priceFrom: Math.min(...(active.length ? active : p.variants).map((v) => v.price)),
      stock: p.variants.reduce((n, v) => n + v.stock, 0),
      lowStock: active.some((v) => v.stock <= v.lowStockAt),
      variantCount: p.variants.length,
      updatedAt: p.updatedAt,
    }
  }

  // ---------- install ----------

  async install(page: Page) {
    await signInAs(page.context(), this.role)
    await page.route('**/api/**', (route) => this.handle(route))
  }

  private json(route: Route, status: number, body?: unknown) {
    if (status === 204) return route.fulfill({ status: 204, body: '' })
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
  }

  private error(route: Route, status: number, code: string, message: string, fields?: Record<string, string>) {
    return this.json(route, status, { statusCode: status, code, message, fields })
  }

  private uniqueSlug(wanted: string | undefined, name: string, taken: string[], label: string): { slug: string } | { error: string } {
    if (wanted) return taken.includes(wanted) ? { error: `This slug is already used by another ${label}.` } : { slug: wanted }
    const base = slugify(name)
    let slug = base
    for (let i = 2; taken.includes(slug); i += 1) slug = `${base}-${i}`
    return { slug }
  }

  private async handle(route: Route) {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.replace(/^\/api/, '')
    const method = request.method()
    let body: unknown = undefined
    const type = request.headers()['content-type'] ?? ''
    if (type.includes('application/json')) body = request.postDataJSON()
    else if (type.includes('multipart/form-data')) {
      const raw = request.postDataBuffer()?.toString('latin1') ?? ''
      body = {
        folder: /name="folder"\r\n\r\n([^\r]+)/.exec(raw)?.[1],
        filename: /filename="([^"]+)"/.exec(raw)?.[1],
      }
    }
    if (method !== 'GET' || !path.startsWith('/uploads/')) this.calls.push({ method, path, query: url.searchParams, body })

    const override = this.overrides.find((o) => o.method === method && o.path.test(path))
    if (override) {
      if (override.once) this.overrides.splice(this.overrides.indexOf(override), 1)
      return this.json(route, override.status, override.body)
    }
    if (method !== 'GET' && request.headers()['x-noctis-csrf'] !== '1') return this.error(route, 403, 'CSRF', 'Missing CSRF header')
    const writes = method !== 'GET'
    const isCatalogWrite = writes && !path.startsWith('/auth/')
    if (isCatalogWrite && !can(this.role, 'catalog.edit')) return this.error(route, 403, 'FORBIDDEN', 'Your role cannot do this.')

    let m: RegExpExecArray | null
    const b = (body ?? {}) as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

    // auth
    if (path === '/auth/me') return this.json(route, 200, userFor(this.role))
    if (path === '/auth/refresh' || path === '/auth/logout') return this.json(route, 204)

    // uploads
    if (path === '/uploads/sign' && method === 'POST') {
      return this.json(
        route,
        200,
        this.uploadMode === 'local'
          ? { mode: 'local' }
          : { mode: 'cloudinary', cloudName: 'fake', apiKey: 'k', timestamp: 1, signature: 's', folder: `noctis/${b.folder}` },
      )
    }
    if (path === '/uploads/local' && method === 'POST') {
      const { folder, filename } = b as { folder?: string; filename?: string }
      const name = `${Date.now().toString(36)}-${(filename ?? 'file.png').replace(/[^a-z0-9.]+/gi, '-').toLowerCase()}`
      return this.json(route, 201, { url: `/api/uploads/${folder}/${name}`, publicId: `local:${folder}/${name}` })
    }
    if ((m = /^\/uploads\/[a-z]+\/(.+)$/.exec(path)) && method === 'GET') {
      const seed = /seed-(\d+)\.svg$/.exec(m[1]!)
      if (seed) return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: seedSvg(Number(seed[1])) })
      return route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1PX })
    }

    // categories
    if (path === '/catalog/categories' && method === 'GET') {
      const items = [...this.categories].sort((a, c) => a.sortOrder - c.sortOrder || a.name.localeCompare(c.name))
      return this.json(route, 200, { items: items.map((c) => this.categoryNode(c)) })
    }
    if (path === '/catalog/categories' && method === 'POST') {
      const slug = this.uniqueSlug(b.slug, b.name, this.categories.map((c) => c.slug), 'category')
      if ('error' in slug) return this.error(route, 409, 'SLUG_TAKEN', slug.error, { slug: slug.error })
      const c: StoredCategory = { id: nextId('cat'), name: b.name, slug: slug.slug, description: b.description ?? null, image: b.image ? { url: b.image.url, publicId: b.image.publicId ?? null } : null, sortOrder: b.sortOrder ?? 0, active: b.active ?? true, subcategories: [] }
      this.categories.push(c)
      return this.json(route, 201, this.categoryNode(c))
    }
    if ((m = /^\/catalog\/categories\/([^/]+)$/.exec(path))) {
      const c = this.categories.find((x) => x.id === m![1])
      if (!c) return this.error(route, 404, 'NOT_FOUND', 'Category not found')
      if (method === 'DELETE') {
        if (c.subcategories.length) return this.error(route, 409, 'IN_USE', 'This category still has subcategories.')
        this.categories = this.categories.filter((x) => x !== c)
        return this.json(route, 204)
      }
      if (method === 'PATCH') {
        if (b.slug && b.slug !== c.slug && this.categories.some((x) => x.slug === b.slug))
          return this.error(route, 409, 'SLUG_TAKEN', 'This slug is already used by another category.', { slug: 'This slug is already used by another category.' })
        Object.assign(c, { ...b, description: 'description' in b ? b.description || null : c.description, image: b.image === undefined ? c.image : b.image ? { url: b.image.url, publicId: b.image.publicId ?? null } : null })
        return this.json(route, 200, this.categoryNode(c))
      }
    }
    if ((m = /^\/catalog\/categories\/([^/]+)\/attributes$/.exec(path)) && method === 'GET') {
      const items = this.attributes.filter((a) => a.categoryId === m![1]).sort((a, c) => a.sortOrder - c.sortOrder || a.name.localeCompare(c.name))
      return this.json(route, 200, { items: items.map((a) => this.attributeDto(a)) })
    }

    // subcategories
    if (path === '/catalog/subcategories' && method === 'POST') {
      const parent = this.categories.find((c) => c.id === b.categoryId)
      if (!parent) return this.error(route, 404, 'NOT_FOUND', 'Category not found')
      const slug = this.uniqueSlug(b.slug, b.name, parent.subcategories.map((s) => s.slug), 'subcategory in this category')
      if ('error' in slug) return this.error(route, 409, 'SLUG_TAKEN', slug.error, { slug: slug.error })
      parent.subcategories.push({ id: nextId('sub'), name: b.name, slug: slug.slug, image: b.image ? { url: b.image.url, publicId: b.image.publicId ?? null } : null, sortOrder: b.sortOrder ?? 0, active: b.active ?? true })
      return this.json(route, 201, this.categoryNode(parent))
    }
    if ((m = /^\/catalog\/subcategories\/([^/]+)$/.exec(path))) {
      const parent = this.categories.find((c) => c.subcategories.some((s) => s.id === m![1]))
      const sub = parent?.subcategories.find((s) => s.id === m![1])
      if (!parent || !sub) return this.error(route, 404, 'NOT_FOUND', 'Subcategory not found')
      if (method === 'DELETE') {
        if (this.products.some((p) => p.subcategory.id === sub.id)) return this.error(route, 409, 'IN_USE', 'This subcategory still has products.')
        parent.subcategories = parent.subcategories.filter((s) => s !== sub)
        return this.json(route, 204)
      }
      if (method === 'PATCH') {
        Object.assign(sub, { ...b, image: b.image === undefined ? sub.image : b.image ? { url: b.image.url, publicId: b.image.publicId ?? null } : null })
        return this.json(route, 200, this.categoryNode(parent))
      }
    }

    // attributes
    if (path === '/catalog/attributes' && method === 'POST') {
      if (this.attributes.some((a) => a.categoryId === b.categoryId && a.key === b.key))
        return this.error(route, 409, 'KEY_TAKEN', 'This key is already used in this category.', { key: 'This key is already used in this category.' })
      const a = this.addAttribute(b.categoryId, { ...b, unit: b.unit ?? null } as AttributeDto)
      return this.json(route, 201, this.attributeDto(a))
    }
    if ((m = /^\/catalog\/attributes\/([^/]+)$/.exec(path))) {
      const a = this.attributes.find((x) => x.id === m![1])
      if (!a) return this.error(route, 404, 'NOT_FOUND', 'Attribute not found')
      if (method === 'DELETE') {
        this.attributes = this.attributes.filter((x) => x !== a)
        for (const p of this.products) p.attributes = p.attributes.filter((x) => x.attributeId !== a.id)
        return this.json(route, 204)
      }
      if (method === 'PATCH') {
        if (b.options) {
          const removed = a.options.filter((o) => !(b.options as string[]).includes(o))
          const used = removed.find((o) => this.products.some((p) => p.attributes.some((x) => x.attributeId === a.id && x.value === o)))
          if (used)
            return this.error(route, 409, 'OPTION_IN_USE', `“${used}” is used by a product.`, { options: `“${used}” is used by a product. Change those products first.` })
        }
        Object.assign(a, { ...b, unit: 'unit' in b ? b.unit || null : a.unit })
        return this.json(route, 200, this.attributeDto(a))
      }
    }

    // brands
    if (path === '/catalog/brands' && method === 'GET') {
      return this.json(route, 200, { items: [...this.brands].sort((a, c) => a.name.localeCompare(c.name)).map((x) => this.brandDto(x)) })
    }
    if (path === '/catalog/brands' && method === 'POST') {
      if (this.brands.some((x) => x.name.toLowerCase() === String(b.name).toLowerCase()))
        return this.error(route, 409, 'NAME_TAKEN', 'A brand with this name exists.', { name: 'A brand with this name exists.' })
      const slug = this.uniqueSlug(b.slug, b.name, this.brands.map((x) => x.slug), 'brand')
      if ('error' in slug) return this.error(route, 409, 'SLUG_TAKEN', slug.error, { slug: slug.error })
      const brand: StoredBrand = { id: nextId('brand'), name: b.name, slug: slug.slug, logo: b.logo ? { url: b.logo.url, publicId: b.logo.publicId ?? null } : null }
      this.brands.push(brand)
      return this.json(route, 201, this.brandDto(brand))
    }
    if ((m = /^\/catalog\/brands\/([^/]+)$/.exec(path))) {
      const brand = this.brands.find((x) => x.id === m![1])
      if (!brand) return this.error(route, 404, 'NOT_FOUND', 'Brand not found')
      if (method === 'DELETE') {
        if (this.products.some((p) => p.brand.id === brand.id)) return this.error(route, 409, 'IN_USE', 'This brand still has products.')
        this.brands = this.brands.filter((x) => x !== brand)
        return this.json(route, 204)
      }
      if (method === 'PATCH') {
        Object.assign(brand, { ...b, logo: b.logo === undefined ? brand.logo : b.logo ? { url: b.logo.url, publicId: b.logo.publicId ?? null } : null })
        for (const p of this.products) if (p.brand.id === brand.id) p.brand = { id: brand.id, name: brand.name }
        return this.json(route, 200, this.brandDto(brand))
      }
    }

    // products
    if (path === '/products' && method === 'GET') return this.json(route, 200, this.list(url.searchParams))
    if (path === '/products' && method === 'POST') return this.saveProduct(route, undefined, b)
    if ((m = /^\/products\/([^/]+)$/.exec(path))) {
      const p = this.products.find((x) => x.id === m![1])
      if (!p) return this.error(route, 404, 'NOT_FOUND', 'Product not found')
      if (method === 'GET') return this.json(route, 200, this.productDetail(p))
      if (method === 'PATCH') return this.saveProduct(route, p, b)
      if (method === 'DELETE') {
        p.status = 'ARCHIVED'
        p.updatedAt = now()
        return this.json(route, 204)
      }
    }

    return this.error(route, 404, 'NOT_FOUND', `No fake for ${method} ${path}`)
  }

  list(q: URLSearchParams) {
    const page = Number(q.get('page') ?? 1)
    const pageSize = Number(q.get('pageSize') ?? 50)
    const text = q.get('q')?.toLowerCase()
    let rows = this.products.filter(
      (p) =>
        (!text || p.name.toLowerCase().includes(text) || p.brand.name.toLowerCase().includes(text) || p.variants.some((v) => v.sku.toLowerCase().includes(text))) &&
        // like the API: archived products only show when asked for
        (q.get('status') ? p.status === q.get('status') : p.status !== 'ARCHIVED') &&
        (!q.get('categoryId') || p.category.id === q.get('categoryId')) &&
        (!q.get('subcategoryId') || p.subcategory.id === q.get('subcategoryId')) &&
        (!q.get('brandId') || p.brand.id === q.get('brandId')),
    ).map((p) => this.listItem(p))
    if (q.get('lowStock') === 'true') rows = rows.filter((r) => r.lowStock)
    const [field, dir] = (q.get('sort') ?? 'updatedAt:desc').split(':') as [keyof ProductListItem, string]
    rows.sort((a, c) => {
      const x = a[field] as string | number
      const y = c[field] as string | number
      const cmp = typeof x === 'number' ? x - (y as number) : String(x).localeCompare(String(y))
      return dir === 'desc' ? -cmp : cmp
    })
    return { items: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private saveProduct(route: Route, existing: StoredProduct | undefined, b: Record<string, any>) {
    const others = this.products.filter((p) => p !== existing)
    const variants = b.variants as { id?: string; sku: string; name: string; options: VariantDto['options']; price: number; compareAtPrice?: number | null; costPrice?: number; lowStockAt?: number; active?: boolean }[]
    for (const [i, v] of variants.entries()) {
      if (others.some((p) => p.variants.some((x) => x.sku === v.sku)))
        return this.error(route, 409, 'SKU_TAKEN', `SKU ${v.sku} is already used.`, { [`variants.${i}.sku`]: `SKU ${v.sku} is already used by another product.` })
    }
    const slug = this.uniqueSlug(b.slug, b.name, others.map((p) => p.slug), 'product')
    if ('error' in slug) return this.error(route, 409, 'SLUG_TAKEN', slug.error, { slug: slug.error })
    const category = this.categories.find((c) => c.subcategories.some((s) => s.id === b.subcategoryId))
    const sub = category?.subcategories.find((s) => s.id === b.subcategoryId)
    const brand = this.brands.find((x) => x.id === b.brandId)
    if (!category || !sub || !brand) return this.error(route, 400, 'VALIDATION', 'Unknown brand or subcategory')
    const attrs = (b.attributes ?? []) as { attributeId: string; value: string }[]
    for (const [i, a] of attrs.entries()) {
      const attribute = this.attributes.find((x) => x.id === a.attributeId && x.categoryId === category.id)
      const bad = !attribute || (attribute.type === 'SELECT' && !attribute.options.includes(a.value)) || (attribute.type === 'NUMBER' && Number.isNaN(Number(a.value)))
      if (bad) return this.error(route, 400, 'INVALID_ATTRIBUTE', 'Invalid spec value', { [`attributes.${i}.value`]: 'Not a valid value for this spec' })
    }
    const id = existing?.id ?? nextId('prod')
    const costs: Record<string, number | undefined> = {}
    const product: StoredProduct = {
      id,
      name: b.name,
      slug: slug.slug,
      blurb: b.blurb,
      description: b.description ?? null,
      status: b.status ?? 'DRAFT',
      featured: b.featured ?? false,
      badge: b.badge ?? null,
      rating: existing?.rating ?? 0,
      reviewCount: existing?.reviewCount ?? 0,
      brand: { id: brand.id, name: brand.name },
      category: { id: category.id, name: category.name },
      subcategory: { id: sub.id, name: sub.name },
      attributes: attrs.map((a) => {
        const attribute = this.attributes.find((x) => x.id === a.attributeId)!
        return { attributeId: a.attributeId, key: attribute.key, name: attribute.name, value: a.value, unit: attribute.unit }
      }),
      images: ((b.images ?? []) as { url: string; publicId?: string; alt?: string; variantSku?: string }[]).map((img, i) => ({
        id: nextId('img'),
        url: img.url,
        publicId: img.publicId ?? null,
        alt: img.alt ?? null,
        variantSku: img.variantSku ?? null,
        sortOrder: i,
      })),
      variants: variants.map((v) => {
        const old = existing?.variants.find((x) => x.id === v.id)
        const vid = old?.id ?? nextId('var')
        costs[vid] = can(this.role, 'costs.view') ? v.costPrice : existing?.costs[vid]
        return {
          id: vid,
          sku: v.sku,
          name: v.name,
          options: v.options ?? {},
          price: v.price,
          compareAtPrice: v.compareAtPrice ?? null,
          stock: old?.stock ?? 0,
          lowStockAt: v.lowStockAt ?? 3,
          active: v.active ?? true,
        }
      }),
      createdAt: existing?.createdAt ?? now(),
      updatedAt: now(),
      costs,
    }
    if (existing) this.products[this.products.indexOf(existing)] = product
    else this.products.push(product)
    return this.json(route, existing ? 200 : 201, this.productDetail(product))
  }
}

const userFor = (role: Role) => {
  const u = Object.values(USERS).find((x) => x.role === role && x.active)!
  return { id: `user_${role.toLowerCase()}`, name: u.name, email: u.email, role }
}

/** Pretends to be signed in for the proxy (it only checks the refresh cookie); /auth/me is answered by the fake. */
export async function signInAs(context: BrowserContext, _role: Role) {
  void _role
  await context.addCookies([{ name: 'nx_rt', value: 'fake-refresh', url: ADMIN_URL }])
}

/** Installs a seeded fake catalog for this page and returns it. */
export async function fakeCatalog(page: Page, role: Role = 'OWNER', seeded = true) {
  const fake = new FakeCatalog(role)
  const ids = seeded ? fake.seed() : undefined
  await fake.install(page)
  return { fake, ids: ids! }
}

/** True when the document scrolls sideways (the 390 px check). */
export const hasHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
