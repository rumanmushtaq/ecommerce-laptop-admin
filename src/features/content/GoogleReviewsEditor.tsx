'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { googleReviewsContentSchema, MAX_GOOGLE_REVIEWS, type SiteContentEntry } from '@/shared'
import { ExternalLink, Plus } from 'lucide-react'
import { useFieldArray, useForm } from 'react-hook-form'
import type { z } from 'zod'
import { NumberField } from '@/components/form/NumberField'
import { SwitchField } from '@/components/form/SwitchField'
import { TextAreaField } from '@/components/form/TextAreaField'
import { TextField } from '@/components/form/TextField'
import { Button } from '@/components/ui/Button'
import { ContentCard, useContentEditor } from './ContentCard'
import { RatingField, RowControls } from './fields'

type ReviewsIn = z.input<typeof googleReviewsContentSchema>

export function GoogleReviewsEditor({ entry }: { entry: SiteContentEntry<'googleReviews'> }) {
  const form = useForm<ReviewsIn, unknown, z.output<typeof googleReviewsContentSchema>>({
    resolver: zodResolver(googleReviewsContentSchema),
    defaultValues: entry.value,
  })
  const editor = useContentEditor('googleReviews', form)
  const { control } = form
  const items = useFieldArray({ control, name: 'items' })
  const full = items.fields.length >= MAX_GOOGLE_REVIEWS

  return (
    <ContentCard
      contentKey="googleReviews"
      entry={entry}
      description="Your Google rating, reviews and map, just above the footer. Copy new reviews here from your Google Maps page."
      form={form}
      editor={editor}
    >
      <SwitchField control={control} name="enabled" label="Show this section" />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField control={control} name="rating" label="Google rating" placeholder="4.9" />
        <NumberField control={control} name="total" label="Number of Google reviews" min={0} />
        <TextField control={control} name="name" label="Shop name on Google" hint="The map finds your shop by this name and address." />
        <TextField control={control} name="address" label="Address" />
        <TextField control={control} name="phone" label="Phone (optional)" type="tel" />
        <TextField control={control} name="hours" label="Opening hours (optional)" placeholder="Mon to Sat, 12 PM to 9 PM" />
        <TextField control={control} name="mapsUrl" label="Google Maps link" type="url" />
        <TextField control={control} name="reviewUrl" label="“Write a review” link" type="url" />
      </div>

      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-bone">Reviews</h3>
        <a href={entry.value.mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[13px] text-ember hover:underline">
          Open your Google page <ExternalLink aria-hidden className="size-3.5" />
        </a>
      </div>
      <ol className="flex flex-col gap-3">
        {items.fields.map((f, i) => (
          <li key={f.id} role="group" aria-label={`Google review ${i + 1}`} className="rounded-xl border border-white/[0.08] bg-coal/60 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12px] font-medium tracking-wide text-mist uppercase">Review {i + 1}</span>
              <RowControls what="review" index={i} count={items.fields.length} min={0} onMove={items.move} onRemove={items.remove} />
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_180px_auto]">
              <TextField control={control} name={`items.${i}.name`} label="Name" />
              <TextField control={control} name={`items.${i}.when`} label="When" placeholder="December 2026" />
              <RatingField control={control} name={`items.${i}.rating`} label={`Stars for review ${i + 1}`} />
            </div>
            <div className="mt-3">
              <TextAreaField control={control} name={`items.${i}.text`} label="Review (optional)" rows={3} maxLength={1200} />
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          size="sm"
          icon={<Plus aria-hidden className="size-4" />}
          disabled={full}
          onClick={() => items.append({ name: '', rating: 5, when: '', text: '' }, { shouldFocus: true })}
        >
          Add review
        </Button>
        <span className="text-[12.5px] text-mist">{full ? `At most ${MAX_GOOGLE_REVIEWS} reviews.` : 'Only add real reviews from your Google page.'}</span>
      </div>
    </ContentCard>
  )
}
