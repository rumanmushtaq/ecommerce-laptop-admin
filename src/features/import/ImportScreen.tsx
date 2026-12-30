'use client'

import {
  can,
  formatPKR,
  IMPORT_BATCH,
  IMPORT_MAX_ROWS,
  importProductSchema,
  type CategoryNode,
  type ImportProductInput,
  type ImportResult,
} from '@/shared'
import { useQueryClient } from '@tanstack/react-query'
import { createColumnHelper } from '@tanstack/react-table'
import { clsx } from 'clsx'
import { ArrowLeft, ChevronDown, Download, FileSpreadsheet, FolderPlus, Upload } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { inputClass } from '@/components/form/Field'
import { VirtualTable } from '@/components/table/VirtualTable'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { PageHeader } from '@/components/ui/PageHeader'
import { catalogKeys } from '@/features/catalog/keys'
import { Pill, Section, Thumb } from '@/features/catalog/ui'
import { useBrands } from '@/features/catalog/useBrands'
import { useCategories } from '@/features/catalog/useCategories'
import { useMe } from '@/features/auth/useMe'
import { productKeys } from '@/features/products/useProducts'
import { apiFetch, isApiError } from '@/lib/api'
import { categoryLabel, findCategory, matchSubcategory, readProductSheet, SheetError, TEMPLATE, toProduct, type Sheet } from './sheet'

type Status = 'new' | 'hidden' | 'exists' | 'problem'
interface PreviewRow {
  line: number
  status: Status
  /** What is wrong, or why it will be hidden */
  note?: string
  name: string
  sku: string
  category: string
  product?: ImportProductInput
}
interface Loaded {
  fileName: string
  sheet: Sheet
  existing: Set<string>
  /** Sheet categories nothing in the shop matched; listed first */
  unmatched: Set<string>
}

const NEW = 'new'
const statusLabels: Record<Status, string> = { new: 'New', hidden: 'New, hidden', exists: 'Already in shop', problem: 'Problem' }
const statusTones = { new: 'green', hidden: 'amber', exists: 'grey', problem: 'ember' } as const
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
const fieldLabels: Record<string, string> = { sku: 'Code', name: 'Name', brand: 'Brand', blurb: 'Short description', description: 'Description', price: 'Price', compareAtPrice: 'Old price', stock: 'Stock', images: 'Photos' }

const col = createColumnHelper<PreviewRow>()
const columns = [
  col.accessor('line', { header: 'Row', meta: { width: '76px' }, cell: (i) => <span className="tabular-nums text-mist">{i.getValue()}</span> }),
  col.display({ id: 'photo', header: 'Photo', meta: { width: '68px' }, cell: (i) => <Thumb url={i.row.original.product?.images?.[0]} alt="" size={40} /> }),
  col.accessor('name', {
    header: 'Product',
    enableSorting: false,
    meta: { width: 'minmax(260px, 2.4fr)' },
    cell: ({ row: { original: r } }) => (
      <span className="block min-w-0">
        <span className="block truncate font-medium text-bone">{r.name || 'No name'}</span>
        <span className={clsx('block truncate text-[13px]', r.status === 'problem' ? 'text-ember-soft' : 'text-mist')} title={r.note}>
          {r.note ?? r.sku}
        </span>
      </span>
    ),
  }),
  col.accessor('category', { header: 'Category', enableSorting: false, meta: { width: 'minmax(170px, 1.2fr)' }, cell: (i) => <span className="block truncate text-ice">{i.getValue()}</span> }),
  col.accessor((r) => r.product?.brand ?? '', { id: 'brand', header: 'Brand', enableSorting: false, meta: { width: '120px' }, cell: (i) => <span className="block truncate text-ice">{i.getValue()}</span> }),
  col.accessor((r) => r.product?.price ?? 0, {
    id: 'price',
    header: 'Price',
    enableSorting: false,
    meta: { width: '120px', align: 'right' },
    cell: ({ row: { original: r } }) => <span className="tabular-nums text-ice">{r.product?.price ? formatPKR(r.product.price) : '–'}</span>,
  }),
  col.accessor((r) => r.product?.stock ?? 0, { id: 'stock', header: 'Stock', enableSorting: false, meta: { width: '84px', align: 'right' }, cell: (i) => <span className="tabular-nums text-ice">{i.getValue()}</span> }),
  col.accessor('status', { header: 'Status', enableSorting: false, meta: { width: '148px' }, cell: (i) => <Pill tone={statusTones[i.getValue()]}>{statusLabels[i.getValue()]}</Pill> }),
]

function downloadTemplate() {
  const csv = TEMPLATE.map((row) => row.map((v) => `"${v.replaceAll('"', '""')}"`).join(',')).join('\r\n')
  const href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = href
  a.download = 'product-sheet-template.csv'
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(href), 1_000)
}

function DropZone({ busy, onFile }: { busy: boolean; onFile(file: File): void }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const drop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    const file = e.dataTransfer.files[0]
    if (file && !busy) onFile(file)
  }
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      className={clsx('flex flex-col items-center rounded-2xl border border-dashed px-6 py-14 text-center transition-colors', over ? 'border-ember bg-ember/[0.06]' : 'border-white/15 bg-graphite')}
    >
      <FileSpreadsheet aria-hidden className="size-9 text-ember" strokeWidth={1.5} />
      <p className="mt-4 text-[17px] font-semibold tracking-tight">Drop your sheet here</p>
      <p className="mt-1 text-sm text-mist">Excel (.xlsx) or CSV, up to {IMPORT_MAX_ROWS.toLocaleString('en-US')} products</p>
      <input
        ref={input}
        type="file"
        aria-label="Product sheet"
        accept=".xlsx,.csv"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = '' // so the same file can be picked again after fixing it
          if (file) onFile(file)
        }}
      />
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button loading={busy} icon={<Upload aria-hidden className="size-4" />} onClick={() => input.current?.click()}>
          {busy ? 'Reading…' : 'Choose file'}
        </Button>
        <Button variant="secondary" icon={<Download aria-hidden className="size-4" />} onClick={downloadTemplate}>
          Download template
        </Button>
      </div>
    </div>
  )
}

export function ImportScreen() {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'catalog.edit') : false
  const queryClient = useQueryClient()
  const categories = useCategories(allowed)
  const brands = useBrands(allowed)
  const tree = useMemo(() => categories.data?.items ?? [], [categories.data])

  const [reading, setReading] = useState(false)
  const [error, setError] = useState<string>()
  const [loaded, setLoaded] = useState<Loaded>()
  /** Category as the sheet calls it → subcategory id, or NEW */
  const [targets, setTargets] = useState<Record<string, string>>({})
  const [inStock, setInStock] = useState(10)
  const [filter, setFilter] = useState<Status | 'all'>('all')
  const [progress, setProgress] = useState<{ sent: number; total: number }>()
  const [result, setResult] = useState<{ created: number; published: number; skipped: number }>()

  useEffect(() => {
    if (!progress) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [progress])

  const rows = useMemo<PreviewRow[]>(() => {
    if (!loaded) return []
    const brandNames = (brands.data?.items ?? []).map((b) => b.name)
    const seen = new Map<string, number>()
    return loaded.sheet.rows.map((r) => {
      const base = { line: r.line, name: r.name, sku: r.sku, category: categoryLabel(r) }
      const target = targets[base.category]
      if (!r.category) return { ...base, status: 'problem', note: 'Category is missing' }
      if (target === NEW && [r.category, ...(r.subcategory ? [r.subcategory] : [])].some((n) => n.length < 2 || n.length > 80)) return { ...base, status: 'problem', note: 'Category names need 2 to 80 letters' }
      const made = toProduct(r, target ?? NEW, { inStock, brands: brandNames })
      if ('problem' in made) return { ...base, status: 'problem', note: made.problem }
      const twin = seen.get(r.sku)
      if (twin !== undefined) return { ...base, status: 'problem', note: `Same product code as row ${twin}` }
      seen.set(r.sku, r.line)
      const { product } = made
      if (loaded.existing.has(r.sku)) return { ...base, status: 'exists', product }
      const checked = importProductSchema.safeParse(product)
      if (!checked.success) {
        const issue = checked.error.issues[0]!
        return { ...base, status: 'problem', note: `${fieldLabels[String(issue.path[0])] ?? 'Row'}: ${issue.message}`, product }
      }
      const why = [product.price === null && 'no price', !product.images?.length && 'no photo'].filter(Boolean).join(' and ')
      return why ? { ...base, status: 'hidden', note: `${r.sku} · hidden until you add ${why.replaceAll('no ', 'a ')}`, product } : { ...base, status: 'new', product }
    })
  }, [loaded, targets, inStock, brands.data])

  const counts = useMemo(() => {
    const c: Record<Status, number> = { new: 0, hidden: 0, exists: 0, problem: 0 }
    for (const r of rows) c[r.status] += 1
    return c
  }, [rows])
  /** Sheet categories used by products that will be added, unmatched ones first */
  const labels = useMemo(() => {
    const used = new Map<string, number>()
    for (const r of rows) if (r.status === 'new' || r.status === 'hidden') used.set(r.category, (used.get(r.category) ?? 0) + 1)
    const known = (label: string) => (loaded?.unmatched.has(label) ? 0 : 1)
    return [...used].map(([label, count]) => ({ label, count })).sort((a, b) => known(a.label) - known(b.label))
  }, [rows, loaded])
  const shown = useMemo(() => (filter === 'all' ? rows : rows.filter((r) => r.status === filter)), [rows, filter])
  const toAdd = counts.new + counts.hidden
  const newCategories = labels.filter((l) => targets[l.label] === NEW).length
  const saysInStock = loaded?.sheet.rows.some((r) => r.stock === null || /^(in ?stock|available|yes)$/i.test(r.stock)) ?? false

  if (!me) return null
  if (!allowed) return <ForbiddenView />

  const open = async (file: File) => {
    setError(undefined)
    setReading(true)
    try {
      const sheet = await readProductSheet(file, IMPORT_MAX_ROWS)
      const [{ existing }, fresh] = await Promise.all([
        apiFetch<{ existing: string[] }>('/products/import/check', { method: 'POST', json: { skus: sheet.rows.map((r) => r.sku.slice(0, 40)) } }),
        categories.refetch(),
      ])
      const shop = fresh.data?.items ?? tree
      const found = Object.fromEntries(sheet.rows.map((r) => [categoryLabel(r), matchSubcategory(shop, r.category, r.subcategory) ?? NEW]))
      setTargets(found)
      setFilter('all')
      setLoaded({ fileName: file.name, sheet, existing: new Set(existing), unmatched: new Set(Object.keys(found).filter((k) => found[k] === NEW)) })
    } catch (e) {
      setError(e instanceof SheetError || isApiError(e) ? e.message : 'This file could not be read. Try saving it again as .xlsx.')
    } finally {
      setReading(false)
    }
  }

  const reset = () => {
    setLoaded(undefined)
    setResult(undefined)
    setError(undefined)
  }

  /** Creates the categories the sheet needs. Each one is stored as soon as it exists, so trying again never makes it twice. */
  const createCategories = async (): Promise<Record<string, string>> => {
    const done = { ...targets }
    let shop: CategoryNode[] = tree
    const put = (node: CategoryNode) => (shop = [...shop.filter((c) => c.id !== node.id), node])
    for (const { label } of labels) {
      if (done[label] !== NEW) continue
      const row = loaded!.sheet.rows.find((r) => categoryLabel(r) === label)!
      let parent = findCategory(shop, row.category)
      if (!parent) {
        parent = await apiFetch<CategoryNode>('/catalog/categories', { method: 'POST', json: { name: row.category, sortOrder: Math.max(0, ...shop.map((c) => c.sortOrder + 1)) } })
        put(parent)
      }
      const name = row.subcategory || 'General'
      let sub = parent.subcategories.find((s) => s.name.toLowerCase() === name.toLowerCase())
      if (!sub) {
        const node = await apiFetch<CategoryNode>('/catalog/subcategories', { method: 'POST', json: { categoryId: parent.id, name, sortOrder: parent.subcategories.length } })
        put(node)
        sub = node.subcategories.find((s) => s.name.toLowerCase() === name.toLowerCase())!
      }
      done[label] = sub.id
      setTargets({ ...done })
    }
    return done
  }

  const run = async () => {
    const adding = rows.filter((r) => r.status === 'new' || r.status === 'hidden')
    const total = { created: 0, published: 0, skipped: 0 }
    const added = new Set(loaded!.existing)
    setError(undefined)
    setProgress({ sent: 0, total: adding.length })
    try {
      const ids = await createCategories()
      for (let at = 0; at < adding.length; at += IMPORT_BATCH) {
        const batch = adding.slice(at, at + IMPORT_BATCH)
        const res = await apiFetch<ImportResult>('/products/import', { method: 'POST', json: { products: batch.map((r) => ({ ...r.product!, subcategoryId: ids[r.category]! })) } })
        total.created += res.created
        total.published += res.published
        total.skipped += res.skipped.length
        batch.forEach((r) => added.add(r.sku))
        setProgress({ sent: at + batch.length, total: adding.length })
      }
      setResult(total)
    } catch (e) {
      // What went in stays in: mark it, so "Add" continues with the rest
      setLoaded({ ...loaded!, existing: added })
      setError(`${total.created > 0 ? `${plural(total.created, 'product was', 'products were')} added, then it stopped. ` : ''}${isApiError(e) ? e.message : 'Something went wrong.'} Press Add to continue with the rest.`)
    } finally {
      setProgress(undefined)
      void queryClient.invalidateQueries({ queryKey: productKeys.all })
      void queryClient.invalidateQueries({ queryKey: catalogKeys.categories })
      void queryClient.invalidateQueries({ queryKey: catalogKeys.brands })
      void queryClient.invalidateQueries({ queryKey: ['inventory'] })
    }
  }

  const busy = progress !== undefined

  return (
    <div className="flex w-full flex-col gap-5">
      <PageHeader
        eyebrow="Catalog"
        title="Upload sheet"
        description={loaded ? loaded.fileName : 'Add many products and categories at once from Excel or CSV.'}
        actions={
          loaded && !result ? (
            <>
              <Button variant="secondary" disabled={busy} onClick={reset}>
                Choose another file
              </Button>
              <Button loading={busy} disabled={toAdd === 0} onClick={() => void run()}>
                {busy ? 'Adding…' : `Add ${plural(toAdd, 'product')}`}
              </Button>
            </>
          ) : (
            <Link href="/products" className="inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-mist transition-colors hover:bg-white/[0.06] hover:text-bone">
              <ArrowLeft aria-hidden className="size-4" />
              Products
            </Link>
          )
        }
      />

      {error ? <Alert>{error}</Alert> : null}

      {!loaded ? (
        <>
          <DropZone busy={reading || categories.isPending} onFile={(f) => void open(f)} />
          <Section id="columns" title="What your sheet needs" description="The first row holds the column names. Their order does not matter.">
            <dl className="grid gap-x-10 gap-y-4 text-sm sm:grid-cols-2">
              {[
                ['Needed', 'Product Code, Product Name, Category, Price'],
                ['Optional', 'Subcategory, Brand, Old Price, Stock, Short Description, Description, Main Image URL, Gallery Image URLs'],
                ['Photos', 'Links that start with https://. Separate several with a semicolon.'],
                ['Nothing gets overwritten', 'Products whose code is already in the shop are skipped.'],
              ].map(([term, text]) => (
                <div key={term}>
                  <dt className="font-medium text-bone">{term}</dt>
                  <dd className="mt-1 text-mist">{text}</dd>
                </div>
              ))}
            </dl>
          </Section>
        </>
      ) : result ? (
        <div className="flex flex-col items-start gap-5 rounded-2xl border border-white/[0.08] bg-graphite p-6 sm:p-8" role="status">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">{plural(result.created, 'product')} added</h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-mist">
              {plural(result.published, 'is', 'are')} on the website now, or within a minute.
              {result.created > result.published ? ` ${plural(result.created - result.published, 'is', 'are')} hidden until you add a price or photo.` : ''}
              {result.skipped + counts.exists > 0 ? ` ${plural(result.skipped + counts.exists, 'was', 'were')} already in the shop and left alone.` : ''}
              {counts.problem > 0 ? ` ${plural(counts.problem, 'row')} had a problem and ${counts.problem === 1 ? 'was' : 'were'} not added.` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/products" className="inline-flex h-10 items-center rounded-lg bg-ember px-4 text-sm font-medium text-ink transition-colors hover:bg-ember-soft">
              See products
            </Link>
            <Button variant="secondary" onClick={reset}>
              Upload another sheet
            </Button>
          </div>
        </div>
      ) : (
        <>
          {progress ? (
            <div role="progressbar" aria-label="Adding products" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.sent} className="rounded-2xl border border-white/[0.08] bg-graphite p-5">
              <p className="text-sm text-ice">
                Added {progress.sent.toLocaleString('en-US')} of {progress.total.toLocaleString('en-US')}. Keep this page open.
              </p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                <div className="h-full origin-left rounded-full bg-ember transition-transform duration-300" style={{ transform: `scaleX(${progress.sent / progress.total})` }} />
              </div>
            </div>
          ) : null}

          {labels.length > 0 ? (
            <Section
              id="sheet-categories"
              title="Categories"
              description={newCategories > 0 ? `${plural(newCategories, 'category', 'categories')} from your sheet will be created. Pick an existing one if that is wrong.` : 'Every category in your sheet has a place in the shop. Change any that look wrong.'}
              actions={newCategories > 0 ? <Pill tone="amber"><FolderPlus aria-hidden className="size-3.5" />{newCategories} new</Pill> : null}
            >
              <ul className="nx-scroll grid max-h-[340px] gap-x-8 gap-y-3 overflow-y-auto lg:grid-cols-2">
                {labels.map(({ label, count }) => (
                  <li key={label} className="grid items-center gap-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:gap-3">
                    <span className="min-w-0 text-sm">
                      <span className="block truncate text-bone" title={label}>{label}</span>
                      <span className="text-[13px] text-mist">{plural(count, 'product')}</span>
                    </span>
                    <span className="relative">
                      <select
                        aria-label={`Shop category for ${label}`}
                        value={targets[label]}
                        disabled={busy}
                        onChange={(e) => setTargets({ ...targets, [label]: e.target.value })}
                        className={clsx(inputClass(false), 'appearance-none truncate pr-9 text-sm', targets[label] === NEW && 'text-volt')}
                      >
                        <option value={NEW} className="bg-graphite">Create “{label}”</option>
                        {tree.map((c) => (
                          <optgroup key={c.id} label={c.name} className="bg-graphite">
                            {c.subcategories.map((s) => (
                              <option key={s.id} value={s.id} className="bg-graphite text-bone">{s.name}</option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-mist" />
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
              {(['all', 'new', 'hidden', 'exists', 'problem'] as const).map((s) =>
                s === 'all' || counts[s] > 0 ? (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={filter === s}
                    onClick={() => setFilter(s)}
                    className={clsx('h-9 rounded-full border px-4 text-[13px] font-medium transition-colors', filter === s ? 'border-ember/40 bg-ember/10 text-ember' : 'border-white/10 text-mist hover:border-white/20 hover:text-bone')}
                  >
                    {s === 'all' ? 'All' : statusLabels[s]} <span className="tabular-nums">{(s === 'all' ? rows.length : counts[s]).toLocaleString('en-US')}</span>
                  </button>
                ) : null,
              )}
            </div>
            {saysInStock ? (
              <label className="flex items-center gap-3 text-[13px] text-mist">
                Quantity when the sheet only says “In Stock”
                <input
                  inputMode="numeric"
                  value={inStock}
                  disabled={busy}
                  onChange={(e) => setInStock(Math.min(100_000, Number(e.target.value.replace(/\D/g, '')) || 0))}
                  className={clsx(inputClass(false), 'h-9! w-20! text-center tabular-nums')}
                />
              </label>
            ) : null}
          </div>

          <VirtualTable caption="Products in your sheet" columns={columns} data={shown} rowHeight={64} minWidth={1080} height="min(620px, 70vh)" getRowId={(r) => String(r.line)} />
          {loaded.sheet.ignored.length > 0 ? <p className="text-[13px] text-mist">Columns not used: {loaded.sheet.ignored.join(', ')}</p> : null}
        </>
      )}
    </div>
  )
}
