'use client'

import { FolderTree, Plus, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { PageHeader } from '@/components/ui/PageHeader'
import {
  CategoryDialog,
  SubcategoryDialog,
  type CategoryDialogState,
  type SubcategoryDialogState,
} from '@/features/catalog/CategoryDialogs'
import { CategoryTree } from '@/features/catalog/CategoryTree'
import { useCategories } from '@/features/catalog/useCategories'
import { useCatalogPermissions } from '@/features/catalog/usePermissions'
import { isApiError } from '@/lib/api'

function Skeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-4">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-4 rounded-2xl border border-white/[0.08] bg-graphite px-5 py-4">
          <span className="size-[52px] animate-shimmer rounded-xl bg-white/[0.06]" />
          <span className="flex flex-1 flex-col gap-2">
            <span className="h-3.5 w-40 animate-shimmer rounded-full bg-white/[0.07]" />
            <span className="h-3 w-64 max-w-full animate-shimmer rounded-full bg-white/[0.05]" />
          </span>
        </div>
      ))}
    </div>
  )
}

export default function CategoriesPage() {
  const { me, canView, canEdit } = useCatalogPermissions()
  const categories = useCategories(canView)
  const [categoryDialog, setCategoryDialog] = useState<CategoryDialogState>({ mode: 'closed' })
  const [subDialog, setSubDialog] = useState<SubcategoryDialogState>({ mode: 'closed' })

  if (!me) return null
  if (!canView || (isApiError(categories.error) && categories.error.status === 403)) return <ForbiddenView />

  const items = categories.data?.items ?? []
  const subs = items.reduce((n, c) => n + c.subcategories.length, 0)

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <PageHeader
        eyebrow="Catalog"
        title="Categories"
        description={
          categories.data
            ? `${items.length} ${items.length === 1 ? 'category' : 'categories'} · ${subs} ${subs === 1 ? 'subcategory' : 'subcategories'}`
            : 'Store menu groups, their subcategories and the specs products fill in.'
        }
        actions={
          canEdit ? (
            <Button icon={<Plus aria-hidden className="size-4" />} onClick={() => setCategoryDialog({ mode: 'create' })}>
              New category
            </Button>
          ) : null
        }
      />

      {categories.isError && !categories.data ? (
        <div role="alert" className="flex items-center gap-3 text-sm text-ember-soft">
          <span>{categories.error.message}</span>
          <Button size="sm" variant="secondary" icon={<RefreshCw aria-hidden className="size-3.5" />} onClick={() => void categories.refetch()}>
            Retry
          </Button>
        </div>
      ) : null}

      {categories.isPending ? (
        <Skeleton />
      ) : items.length === 0 && !categories.isError ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-white/10 bg-graphite/50 px-6 py-16 text-center">
          <span className="grid size-12 place-items-center rounded-2xl border border-ember/30 bg-ember/10 text-ember">
            <FolderTree aria-hidden className="size-5" />
          </span>
          <p className="mt-4 text-sm font-medium">No categories yet</p>
          <p className="mt-1 text-[13px] text-mist">
            {canEdit ? 'Start with Laptops, Desktops or Displays.' : 'A manager or the owner adds them.'}
          </p>
          {canEdit ? (
            <Button className="mt-5" icon={<Plus aria-hidden className="size-4" />} onClick={() => setCategoryDialog({ mode: 'create' })}>
              New category
            </Button>
          ) : null}
        </div>
      ) : (
        <div aria-busy={categories.isFetching || undefined}>
          <CategoryTree
            categories={items}
            canEdit={canEdit}
            onCategoryDialog={setCategoryDialog}
            onSubcategoryDialog={setSubDialog}
          />
        </div>
      )}

      {canEdit ? (
        <>
          <CategoryDialog state={categoryDialog} onClose={() => setCategoryDialog({ mode: 'closed' })} />
          <SubcategoryDialog state={subDialog} onClose={() => setSubDialog({ mode: 'closed' })} />
        </>
      ) : null}
    </div>
  )
}
