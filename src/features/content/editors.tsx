'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import {
  MAX_ANNOUNCEMENTS,
  announcementContentSchema,
  dealOfWeekContentSchema,
  formatPKR,
  heroContentSchema,
  shippingContentSchema,
  testimonialsContentSchema,
  type SiteContentEntry,
} from '@/shared'
import { clsx } from 'clsx'
import { Plus, Quote, Star } from 'lucide-react'
import { useState } from 'react'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import type { z } from 'zod'
import { ColorField } from '@/components/form/ColorField'
import { DateTimeField } from '@/components/form/DateTimeField'
import { MoneyField } from '@/components/form/MoneyField'
import { NumberField } from '@/components/form/NumberField'
import { SelectField } from '@/components/form/SelectField'
import { SwitchField } from '@/components/form/SwitchField'
import { TextAreaField } from '@/components/form/TextAreaField'
import { TextField } from '@/components/form/TextField'
import { Button } from '@/components/ui/Button'
import { comingSundayKarachi, formatKarachiDateTime } from '@/lib/karachi-time'
import { ContentCard, useContentEditor } from './ContentCard'
import { RatingField, RowControls } from './fields'

const MAX_TESTIMONIALS = 12

function ArrayError({ message }: { message?: string }) {
  return message ? (
    <p role="alert" className="text-[13px] text-plasma">
      {message}
    </p>
  ) : null
}

// ---------- Announcement bar ----------

type AnnouncementIn = z.input<typeof announcementContentSchema>

const BAR_COLORS = ['#f9d648', '#ff7a1a', '#171512', '#ffffff', '#b91c1c', '#15803d', '#1d4ed8'] as const
const BAR_SPEEDS = [
  { value: 'slow', label: 'Slow' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'Fast' },
]

/** Black or white, whichever reads better on the bar's colour: the same rule the website uses. */
function textOn(hex: string) {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#171512' : '#ffffff'
}

export function AnnouncementEditor({ entry }: { entry: SiteContentEntry<'announcement'> }) {
  const form = useForm<AnnouncementIn, unknown, z.output<typeof announcementContentSchema>>({
    resolver: zodResolver(announcementContentSchema),
    defaultValues: entry.value,
  })
  const editor = useContentEditor('announcement', form)
  const { control, formState } = form
  const messages = useFieldArray({ control, name: 'messages' })
  const [enabled, watched, color] = useWatch({ control, name: ['enabled', 'messages', 'color'] })
  const bar = /^#[0-9a-f]{6}$/i.test(color ?? '') ? color! : '#f9d648'
  const full = messages.fields.length >= MAX_ANNOUNCEMENTS
  const arrayError = formState.errors.messages?.root?.message ?? formState.errors.messages?.message
  const shown = (watched ?? []).map((m) => m?.text?.trim()).filter(Boolean)

  return (
    <ContentCard
      contentKey="announcement"
      entry={entry}
      description="The moving bar at the very top of the website. All messages slide past one after another."
      form={form}
      editor={editor}
      preview={
        <div aria-label="Announcement bar preview" role="img" data-testid="announcement-preview" className="overflow-hidden rounded-lg border border-white/[0.08]">
          {enabled && shown.length ? (
            <div className="flex items-center overflow-hidden px-3 py-2 text-[12.5px] font-medium whitespace-nowrap" style={{ background: bar, color: textOn(bar) }}>
              {shown.map((text, i) => (
                <span key={i} className="flex shrink-0 items-center">
                  {i ? <span aria-hidden className="mx-4 size-1 rounded-full bg-current opacity-40" /> : null}
                  {text}
                </span>
              ))}
            </div>
          ) : (
            <div className="bg-coal px-3 py-2 text-[12.5px] text-mist">{enabled ? 'No message to show' : 'Hidden on the website'}</div>
          )}
        </div>
      }
    >
      <SwitchField control={control} name="enabled" label="Show the announcement bar" description="Switch off to hide the bar without losing the messages." />
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_260px]">
        <ColorField control={control} name="color" label="Bar colour" hint="The text turns black or white by itself." presets={BAR_COLORS} />
        <SelectField control={control} name="speed" label="Speed" options={BAR_SPEEDS} />
      </div>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-medium text-bone">Messages</h3>
          <span className="text-[12.5px] text-mist tabular-nums" data-testid="message-count">
            {messages.fields.length} of {MAX_ANNOUNCEMENTS}
          </span>
        </div>
        <ol className="flex flex-col gap-3">
          {messages.fields.map((f, i) => (
            <li key={f.id} role="group" aria-label={`Message ${i + 1}`} className="rounded-xl border border-white/[0.08] bg-coal/60 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[12px] font-medium tracking-wide text-mist uppercase">Message {i + 1}</span>
                <RowControls what="message" index={i} count={messages.fields.length} onMove={messages.move} onRemove={messages.remove} />
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
                <TextField control={control} name={`messages.${i}.text`} label="Text" placeholder="Free delivery this weekend" />
                <TextField control={control} name={`messages.${i}.target`} label="Opens (optional)" placeholder="/shop" />
              </div>
            </li>
          ))}
        </ol>
        <ArrayError message={arrayError} />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            icon={<Plus aria-hidden className="size-4" />}
            disabled={full}
            onClick={() => messages.append({ text: '', target: '' }, { shouldFocus: true })}
          >
            Add message
          </Button>
          <span className="text-[12.5px] text-mist">
            {full ? `At most ${MAX_ANNOUNCEMENTS} messages.` : 'Opens: a page like /shop, a section like offers, or a phone number like tel:+923001234567. Leave empty for plain text.'}
          </span>
        </div>
      </div>
    </ContentCard>
  )
}

// ---------- Hero ----------

export function HeroEditor({ entry }: { entry: SiteContentEntry<'hero'> }) {
  const form = useForm<z.input<typeof heroContentSchema>, unknown, z.output<typeof heroContentSchema>>({
    resolver: zodResolver(heroContentSchema),
    defaultValues: entry.value,
  })
  const editor = useContentEditor('hero', form)
  return (
    <ContentCard contentKey="hero" entry={entry} description="The pill above the big headline and the paragraph under it." form={form} editor={editor}>
      <TextField control={form.control} name="badge" label="Badge" hint="Short — shown next to “New”. At most 70 characters." />
      <TextAreaField control={form.control} name="subtitle" label="Subtitle" rows={4} maxLength={320} />
    </ContentCard>
  )
}

// ---------- Deal of the week ----------

export function DealEditor({ entry }: { entry: SiteContentEntry<'dealOfWeek'> }) {
  const form = useForm<z.input<typeof dealOfWeekContentSchema>, unknown, z.output<typeof dealOfWeekContentSchema>>({
    resolver: zodResolver(dealOfWeekContentSchema),
    defaultValues: entry.value,
  })
  const editor = useContentEditor('dealOfWeek', form)
  const [endsAt, percentOff] = useWatch({ control: form.control, name: ['endsAt', 'percentOff'] })
  const end = endsAt ?? comingSundayKarachi()
  return (
    <ContentCard
      contentKey="dealOfWeek"
      entry={entry}
      description="The countdown card on the home page."
      form={form}
      editor={editor}
      preview={
        <p className="rounded-lg border border-white/[0.08] bg-coal px-3.5 py-2.5 text-[13px] text-mist" data-testid="deal-preview">
          Shows <span className="font-medium text-bone">up to {Number(percentOff) || '…'}% off</span>, counting down to{' '}
          <span className="font-medium text-bone">{formatKarachiDateTime(end)}</span>
          {endsAt ? '' : ' (the coming Sunday)'}.
        </p>
      }
    >
      <SwitchField control={form.control} name="enabled" label="Show the deal of the week" />
      <div className="grid gap-4 sm:grid-cols-2">
        <DateTimeField control={form.control} name="endsAt" label="Ends at" hint="Empty = the coming Sunday 23:59 (Pakistan time), every week." />
        <NumberField control={form.control} name="percentOff" label="Percent off" hint="1 to 90, shown as “up to N% off”." />
      </div>
    </ContentCard>
  )
}

// ---------- Testimonials ----------

type TestimonialsIn = z.input<typeof testimonialsContentSchema>
const blankTestimonial: TestimonialsIn['items'][number] = { name: '', role: '', product: '', rating: 5, quote: '' }

export function TestimonialsEditor({ entry }: { entry: SiteContentEntry<'testimonials'> }) {
  const form = useForm<TestimonialsIn, unknown, z.output<typeof testimonialsContentSchema>>({
    resolver: zodResolver(testimonialsContentSchema),
    defaultValues: entry.value,
  })
  const editor = useContentEditor('testimonials', form)
  const { control, formState } = form
  const items = useFieldArray({ control, name: 'items' })
  const watched = useWatch({ control, name: 'items' })
  // Which card the preview shows (view state, not a form field)
  const [previewAt, setPreviewAt] = useState(0)
  const at = Math.min(previewAt, Math.max(0, items.fields.length - 1))
  const p = watched?.[at]
  const full = items.fields.length >= MAX_TESTIMONIALS
  const arrayError = formState.errors.items?.root?.message ?? formState.errors.items?.message

  return (
    <ContentCard
      contentKey="testimonials"
      entry={entry}
      description="Customer quotes in the reviews carousel."
      form={form}
      editor={editor}
      preview={
        p ? (
          <figure data-testid="testimonial-preview" aria-label="Testimonial preview" className="rounded-xl border border-white/[0.08] bg-coal p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="flex gap-0.5" aria-label={`${Number(p.rating) || 0} out of 5 stars`} role="img">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} aria-hidden className={clsx('size-3.5', n <= (Number(p.rating) || 0) ? 'fill-volt text-volt' : 'text-steel')} />
                ))}
              </span>
              <span className="text-[11px] text-mist">
                Preview {at + 1} / {items.fields.length}
              </span>
            </div>
            <blockquote className="mt-2 flex gap-2 text-[13.5px] leading-relaxed text-ice">
              <Quote aria-hidden className="mt-0.5 size-4 shrink-0 text-ember" />
              <span className="line-clamp-3">{p.quote?.trim() || 'The quote shows here.'}</span>
            </blockquote>
            <figcaption className="mt-3 text-[12.5px]">
              <span className="font-medium text-bone">{p.name?.trim() || 'Name'}</span>
              <span className="text-mist"> · {p.role?.trim() || 'Role'}</span>
              <span className="block text-mist">Bought {p.product?.trim() || 'a product'}</span>
            </figcaption>
          </figure>
        ) : null
      }
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-bone">Quotes</h3>
        <span className="text-[12.5px] text-mist tabular-nums" data-testid="testimonial-count">
          {items.fields.length} of {MAX_TESTIMONIALS}
        </span>
      </div>
      <ol className="flex flex-col gap-3">
        {items.fields.map((f, i) => (
          <li
            key={f.id}
            role="group"
            aria-label={`Testimonial ${i + 1}`}
            onFocusCapture={() => setPreviewAt(i)}
            className={clsx('rounded-xl border bg-coal/60 p-3', i === at ? 'border-white/15' : 'border-white/[0.08]')}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12px] font-medium tracking-wide text-mist uppercase">Testimonial {i + 1}</span>
              <RowControls
                what="testimonial"
                index={i}
                count={items.fields.length}
                onMove={(from, to) => {
                  items.move(from, to)
                  setPreviewAt(to)
                }}
                onRemove={items.remove}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <TextField control={control} name={`items.${i}.name`} label="Name" />
              <TextField control={control} name={`items.${i}.role`} label="Role" placeholder="Architect, Lahore" />
              <TextField control={control} name={`items.${i}.product`} label="Product" />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-[auto_1fr]">
              <RatingField control={control} name={`items.${i}.rating`} label={`Rating for testimonial ${i + 1}`} />
              <TextAreaField control={control} name={`items.${i}.quote`} label="Quote" rows={3} maxLength={400} />
            </div>
          </li>
        ))}
      </ol>
      <ArrayError message={arrayError} />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          size="sm"
          icon={<Plus aria-hidden className="size-4" />}
          disabled={full}
          onClick={() => {
            items.append(blankTestimonial, { shouldFocus: true })
            setPreviewAt(items.fields.length)
          }}
        >
          Add testimonial
        </Button>
        {full ? <span className="text-[12.5px] text-mist">At most {MAX_TESTIMONIALS} testimonials.</span> : null}
      </div>
    </ContentCard>
  )
}

// ---------- Delivery fees ----------

export function ShippingEditor({ entry }: { entry: SiteContentEntry<'shipping'> }) {
  const form = useForm<z.input<typeof shippingContentSchema>, unknown, z.output<typeof shippingContentSchema>>({
    resolver: zodResolver(shippingContentSchema),
    defaultValues: entry.value,
  })
  const editor = useContentEditor('shipping', form)
  const [flatFee, freeOver] = useWatch({ control: form.control, name: ['flatFee', 'freeOver'] })
  const fee = typeof flatFee === 'number' ? flatFee : null
  const free = typeof freeOver === 'number' ? freeOver : null
  return (
    <ContentCard
      contentKey="shipping"
      entry={entry}
      description="What checkout charges for delivery."
      form={form}
      editor={editor}
      preview={
        fee !== null && free !== null ? (
          <p className="rounded-lg border border-white/[0.08] bg-coal px-3.5 py-2.5 text-[13px] text-mist" data-testid="shipping-preview">
            {fee === 0 ? (
              <span className="font-medium text-bone">Delivery is always free.</span>
            ) : (
              <>
                Delivery costs <span className="font-medium text-bone">{formatPKR(fee)}</span>
                {free > 0 ? (
                  <>
                    ; orders over <span className="font-medium text-bone">{formatPKR(free)}</span> ship free.
                  </>
                ) : (
                  <> on every order — never free.</>
                )}
              </>
            )}
          </p>
        ) : null
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField control={form.control} name="flatFee" label="Delivery fee" hint="Charged on every order below the free limit." />
        <MoneyField control={form.control} name="freeOver" label="Free delivery over" hint="0 = never free" />
      </div>
    </ContentCard>
  )
}
