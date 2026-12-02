import type { ProductListItem } from '@/shared'
import { Pill } from '@/features/catalog/ui'

export const STATUS_LABELS: Record<ProductListItem['status'], string> = {
  DRAFT: 'Draft',
  ACTIVE: 'Active',
  ARCHIVED: 'Archived',
}

export function StatusBadge({ status }: { status: ProductListItem['status'] }) {
  const tone = status === 'ACTIVE' ? 'green' : status === 'DRAFT' ? 'amber' : 'grey'
  return (
    <Pill tone={tone}>
      <span
        aria-hidden
        className={
          status === 'ACTIVE'
            ? 'size-1.5 rounded-full bg-emerald-400'
            : status === 'DRAFT'
              ? 'size-1.5 rounded-full bg-volt'
              : 'size-1.5 rounded-full bg-mist/60'
        }
      />
      {STATUS_LABELS[status]}
    </Pill>
  )
}
