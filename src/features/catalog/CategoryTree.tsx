'use client'

import type { CategoryNode } from '@/shared'
import { clsx } from 'clsx'
import { CornerDownRight, FolderPlus, Pencil, Plus, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { CategoryDialogState, SubcategoryDialogState } from './CategoryDialogs'
import { SpecsPanel } from './SpecsPanel'
import { ActiveBadge, ConfirmDelete, Thumb } from './ui'
import { useDeleteCategory, useDeleteSubcategory } from './useCategories'

type Subcategory = CategoryNode['subcategories'][number]
type Deleting = { kind: 'category'; node: CategoryNode } | { kind: 'subcategory'; node: Subcategory } | null

const count = (n: number) => `${n} ${n === 1 ? 'product' : 'products'}`

function IconAction({ label, onClick, danger, children }: { label: string; onClick(): void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={clsx(
        'grid size-9 place-items-center rounded-lg text-mist transition-colors',
        danger ? 'hover:bg-plasma/10 hover:text-plasma' : 'hover:bg-white/[0.06] hover:text-bone',
      )}
    >
      {children}
    </button>
  )
}

interface CategoryTreeProps {
  categories: CategoryNode[]
  canEdit: boolean
  onCategoryDialog(state: CategoryDialogState): void
  onSubcategoryDialog(state: SubcategoryDialogState): void
}

/** Categories with their subcategories, product counts and a toggleable specs panel per category. */
export function CategoryTree({ categories, canEdit, onCategoryDialog, onSubcategoryDialog }: CategoryTreeProps) {
  const [openSpecs, setOpenSpecs] = useState<Set<string>>(new Set())
  const [deleting, setDeleting] = useState<Deleting>(null)
  const deleteCategory = useDeleteCategory()
  const deleteSubcategory = useDeleteSubcategory()

  const toggleSpecs = (id: string) =>
    setOpenSpecs((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <>
      <ul aria-label="Categories" className="grid items-start gap-4 xl:grid-cols-2">
        {categories.map((category) => {
          const specsOpen = openSpecs.has(category.id)
          return (
            <li
              key={category.id}
              aria-label={category.name}
              className="overflow-hidden rounded-2xl border border-white/[0.08] bg-graphite"
            >
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
                <Thumb url={category.image?.url} alt="" size={52} className="rounded-xl" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-[16px] font-semibold tracking-tight">{category.name}</h2>
                    <ActiveBadge active={category.active} />
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[13px] text-mist">
                    <span className="font-mono text-[12px]">/{category.slug}</span>
                    <span>{count(category.productCount)}</span>
                    <span>
                      {category.subcategories.length} {category.subcategories.length === 1 ? 'subcategory' : 'subcategories'}
                    </span>
                  </p>
                </div>
                <div className="flex w-full items-center gap-1 sm:w-auto">
                  <button
                    type="button"
                    onClick={() => toggleSpecs(category.id)}
                    aria-expanded={specsOpen}
                    aria-controls={`specs-${category.id}`}
                    className={clsx(
                      'mr-auto inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-colors sm:mr-1',
                      specsOpen ? 'border-ember/40 bg-ember/10 text-ember' : 'border-white/10 text-ice hover:border-white/20 hover:text-bone',
                    )}
                  >
                    <SlidersHorizontal aria-hidden className="size-4" />
                    Specs
                  </button>
                  {canEdit ? (
                    <>
                      <IconAction label={`Add subcategory to ${category.name}`} onClick={() => onSubcategoryDialog({ mode: 'create', parent: category })}>
                        <FolderPlus aria-hidden className="size-4" />
                      </IconAction>
                      <IconAction label={`Edit ${category.name}`} onClick={() => onCategoryDialog({ mode: 'edit', category })}>
                        <Pencil aria-hidden className="size-4" />
                      </IconAction>
                      <IconAction label={`Delete ${category.name}`} danger onClick={() => setDeleting({ kind: 'category', node: category })}>
                        <Trash2 aria-hidden className="size-4" />
                      </IconAction>
                    </>
                  ) : null}
                </div>
              </div>

              {category.subcategories.length || canEdit ? (
                <ul aria-label={`${category.name} subcategories`} className="border-t border-white/[0.06] px-2 py-2 sm:px-3">
                  {category.subcategories.map((sub) => (
                    <li
                      key={sub.id}
                      aria-label={sub.name}
                      className="group flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-white/[0.025] sm:px-3"
                    >
                      <CornerDownRight aria-hidden className="size-4 shrink-0 text-white/15" />
                      <Thumb url={sub.image?.url} alt="" size={34} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-bone">{sub.name}</p>
                        <p className="truncate text-[12px] text-mist">
                          <span className="font-mono">/{category.slug}/{sub.slug}</span> · {count(sub.productCount)}
                        </p>
                      </div>
                      <ActiveBadge active={sub.active} />
                      {canEdit ? (
                        <span className="flex">
                          <IconAction
                            label={`Edit ${sub.name}`}
                            onClick={() => onSubcategoryDialog({ mode: 'edit', parent: category, subcategory: sub })}
                          >
                            <Pencil aria-hidden className="size-4" />
                          </IconAction>
                          <IconAction label={`Delete ${sub.name}`} danger onClick={() => setDeleting({ kind: 'subcategory', node: sub })}>
                            <Trash2 aria-hidden className="size-4" />
                          </IconAction>
                        </span>
                      ) : null}
                    </li>
                  ))}
                  {canEdit ? (
                    <li>
                      <button
                        type="button"
                        onClick={() => onSubcategoryDialog({ mode: 'create', parent: category })}
                        className="flex h-10 w-full items-center gap-2 rounded-xl px-3 text-[13px] text-mist transition-colors hover:bg-white/[0.03] hover:text-ember"
                      >
                        <Plus aria-hidden className="size-4" />
                        Add subcategory
                        <span className="sr-only"> in {category.name}</span>
                      </button>
                    </li>
                  ) : null}
                </ul>
              ) : null}

              {specsOpen ? <SpecsPanel category={category} canEdit={canEdit} /> : null}
            </li>
          )
        })}
      </ul>

      <ConfirmDelete
        open={deleting != null}
        title={`Delete ${deleting?.node.name ?? ''}?`}
        body={
          deleting?.kind === 'category'
            ? 'The category and its specs are removed. This can’t be undone.'
            : 'The subcategory is removed from the store. This can’t be undone.'
        }
        inUseMessage={
          deleting?.kind === 'category'
            ? `${deleting.node.name} still has subcategories. Delete them first.`
            : `${deleting?.node.name ?? 'It'} still has products. Move them to another subcategory first.`
        }
        onConfirm={() =>
          deleting?.kind === 'category'
            ? deleteCategory.mutateAsync(deleting.node.id)
            : deleteSubcategory.mutateAsync(deleting!.node.id)
        }
        onClose={() => setDeleting(null)}
      />
    </>
  )
}
