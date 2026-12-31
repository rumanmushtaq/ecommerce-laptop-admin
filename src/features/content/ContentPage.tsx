'use client'

import { can, CONTENT_KEYS, type ContentKey, type SiteContentEntry } from '@/shared'
import type { ReactNode } from 'react'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { PageHeader } from '@/components/ui/PageHeader'
import { useMe } from '@/features/auth/useMe'
import { ListError } from '@/features/inventory/ui'
import { isApiError } from '@/lib/api'
import { AnnouncementEditor, DealEditor, HeroEditor, ShippingEditor, TestimonialsEditor } from './editors'
import { GoogleReviewsEditor } from './GoogleReviewsEditor'
import { SliderEditor } from './SliderEditor'
import { useContentEntries } from './useContent'

function editorFor(entry: SiteContentEntry): ReactNode {
  switch (entry.key as ContentKey) {
    case 'announcement':
      return <AnnouncementEditor entry={entry as SiteContentEntry<'announcement'>} />
    case 'slider':
      return <SliderEditor entry={entry as SiteContentEntry<'slider'>} />
    case 'hero':
      return <HeroEditor entry={entry as SiteContentEntry<'hero'>} />
    case 'dealOfWeek':
      return <DealEditor entry={entry as SiteContentEntry<'dealOfWeek'>} />
    case 'testimonials':
      return <TestimonialsEditor entry={entry as SiteContentEntry<'testimonials'>} />
    case 'googleReviews':
      return <GoogleReviewsEditor entry={entry as SiteContentEntry<'googleReviews'>} />
    case 'shipping':
      return <ShippingEditor entry={entry as SiteContentEntry<'shipping'>} />
    default:
      return null
  }
}

export function ContentPage() {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'content.edit') : false
  const content = useContentEntries(allowed)

  if (!me) return null
  if (!allowed || (isApiError(content.error) && content.error.status === 403)) return <ForbiddenView />

  const byKey = new Map((content.data?.items ?? []).map((e) => [e.key, e]))

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        eyebrow="Store"
        title="Site content"
        description="Slider, text and settings the website shows. Each block saves on its own; the site picks changes up within a minute."
      />
      {content.isError && !content.data ? <ListError message={content.error.message} onRetry={() => void content.refetch()} /> : null}
      {content.isPending ? (
        <div className="flex flex-col gap-6" role="status" aria-label="Loading site content">
          {CONTENT_KEYS.map((k) => (
            <div key={k} className="h-56 animate-pulse rounded-2xl border border-white/[0.06] bg-graphite" />
          ))}
        </div>
      ) : (
        CONTENT_KEYS.map((key) => {
          const entry = byKey.get(key)
          // key on updatedAt is deliberately not used: a refetch must not wipe unsaved edits
          return entry ? <div key={key}>{editorFor(entry)}</div> : null
        })
      )}
    </div>
  )
}
