'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { MAX_SLIDES, sliderContentSchema, type ImageRef, type SiteContentEntry } from '@/shared'
import { clsx } from 'clsx'
import { ChevronDown, ImageOff, Plus } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import type { z } from 'zod'
import { NumberField } from '@/components/form/NumberField'
import { SelectField } from '@/components/form/SelectField'
import { SwitchField } from '@/components/form/SwitchField'
import { TextField } from '@/components/form/TextField'
import { Button } from '@/components/ui/Button'
import { ImageUpload } from '@/components/upload/ImageUpload'
import { Pill, Thumb } from '@/features/catalog/ui'
import { useCategories } from '@/features/catalog/useCategories'
import { ContentCard, useContentEditor } from './ContentCard'
import { RowControls } from './fields'

type SliderIn = z.input<typeof sliderContentSchema>
type SlideIn = SliderIn['slides'][number]

const BLANK: SlideIn = {
  visible: true,
  image: null as unknown as ImageRef, // asked for on save
  phoneImage: null,
  tone: 'light',
  label: '',
  title: '',
  accent: '',
  text: '',
  button: '',
  target: '',
  button2: '',
  target2: '',
}
const TONES = [
  { value: 'light', label: 'White text (dark picture)' },
  { value: 'dark', label: 'Black text (light picture)' },
]

/** The slide as the website draws it, scaled down (sizes in cqw follow the preview's width). */
function SlidePreview({ slide: s, phone }: { slide: SlideIn; phone?: boolean }) {
  const image = (phone && s.phoneImage) || s.image
  const dark = s.tone === 'dark'
  const words = Boolean(s.label || s.title || s.accent || s.text)
  const size = (desktop: number, small: number) => ({ fontSize: `${phone ? small : desktop}cqw` })
  return (
    <div
      role="img"
      aria-label={phone ? 'Phone preview' : 'Computer preview'}
      data-testid={phone ? 'slide-preview-phone' : 'slide-preview'}
      style={{ containerType: 'inline-size' }}
      className={clsx('relative overflow-hidden rounded-xl bg-coal', phone ? 'aspect-[5/8] w-[150px] shrink-0 max-sm:hidden' : 'aspect-[20/9] min-w-0 flex-1')}
    >
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- Cloudinary, the API's local store or the storefront
        <img src={image.url} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <span className="absolute inset-0 grid place-items-center text-mist">
          <ImageOff aria-hidden className="size-6" />
        </span>
      )}
      {words && image ? (
        <span
          className={clsx(
            'absolute inset-0 to-transparent to-60%',
            phone ? 'bg-gradient-to-b' : 'bg-gradient-to-r',
            dark ? 'from-white/70 via-white/20' : 'from-black/65 via-black/25',
          )}
        />
      ) : null}
      <div className={clsx('absolute inset-0 flex flex-col items-start', phone ? 'p-[7cqw]' : 'justify-center pr-[45cqw] pl-[7cqw]', dark ? 'text-[#1a1612]' : 'text-white')}>
        {s.label ? (
          <span style={size(0.95, 3.6)} className={clsx('mb-[1em] rounded-full px-[1em] py-[0.4em] font-medium', dark ? 'bg-black/[0.07]' : 'bg-white/[0.14]')}>
            {s.label}
          </span>
        ) : null}
        <span style={size(5, 10.5)} className="leading-[1.02] font-semibold tracking-[-0.04em]">
          {s.title}
          {s.accent ? <span className={clsx('block', dark ? 'text-[#b8480a]' : 'text-[#ff9d54]')}>{s.accent}</span> : null}
        </span>
        {s.text ? (
          <span style={size(1.2, 4.2)} className="mt-[1em] max-w-[26em] leading-relaxed opacity-85">
            {s.text}
          </span>
        ) : null}
        {s.button || s.button2 ? (
          <span style={size(1.15, 4)} className="mt-[1.6em] flex flex-wrap gap-[0.6em] font-semibold">
            {s.button ? <span className="rounded-full bg-ember px-[1.6em] py-[0.9em] text-[#17110b]">{s.button}</span> : null}
            {s.button2 ? <span className="rounded-full border border-current/40 px-[1.6em] py-[0.9em] font-medium">{s.button2}</span> : null}
          </span>
        ) : null}
      </div>
    </div>
  )
}

export function SliderEditor({ entry }: { entry: SiteContentEntry<'slider'> }) {
  const listId = useId()
  const form = useForm<SliderIn, unknown, z.output<typeof sliderContentSchema>>({ resolver: zodResolver(sliderContentSchema), defaultValues: entry.value })
  const editor = useContentEditor('slider', form)
  const { control, formState } = form
  const slides = useFieldArray({ control, name: 'slides' })
  const watched = useWatch({ control, name: 'slides' }) ?? []
  const [open, setOpen] = useState(0)
  const { data } = useCategories()
  const full = slides.fields.length >= MAX_SLIDES
  const errors = formState.errors.slides
  const listError = errors?.root?.message ?? errors?.message

  // A mistake in a closed slide would be invisible: open the first one that has a problem
  const { submitCount } = formState
  useEffect(() => {
    const list = Array.isArray(errors) ? errors : []
    const first = list.findIndex(Boolean)
    if (first >= 0) setOpen((o) => (list[o] ? o : first))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when Save was pressed, not while typing
  }, [submitCount])

  return (
    <ContentCard
      contentKey="slider"
      entry={entry}
      description="The big moving pictures below the products on the home page."
      form={form}
      editor={editor}
    >
      <datalist id={listId}>
        <option value="/shop">All products</option>
        {(data?.items ?? []).flatMap((c) => [
          <option key={c.id} value={`/shop/${c.slug}`}>
            {c.name}
          </option>,
          ...c.subcategories.map((s) => (
            <option key={s.id} value={`/shop/${c.slug}/${s.slug}`}>
              {c.name} › {s.name}
            </option>
          )),
        ])}
        <option value="offers">Deals on the home page</option>
      </datalist>

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_260px]">
        <SwitchField control={control} name="enabled" label="Show the slider" description="Switch off to hide it without losing the slides." />
        <NumberField control={control} name="seconds" label="Seconds per slide" min={3} max={20} />
      </div>

      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-bone">Slides</h3>
        <span className="text-[12.5px] text-mist tabular-nums" data-testid="slide-count">
          {slides.fields.length} of {MAX_SLIDES}
        </span>
      </div>
      <ol className="flex flex-col gap-3">
        {slides.fields.map((f, i) => {
          const s = watched[i] ?? f
          const expanded = open === i
          const name = [s.title, s.accent].filter(Boolean).join(' ') || `Slide ${i + 1}`
          return (
            <li key={f.id} role="group" aria-label={`Slide ${i + 1}`} className={clsx('rounded-xl border bg-coal/60', errors?.[i] ? 'border-plasma/50' : expanded ? 'border-white/15' : 'border-white/[0.08]')}>
              <div className="flex items-center gap-2 p-2.5">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? -1 : i)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left transition-colors hover:bg-white/[0.04]"
                >
                  <Thumb url={s.image?.url} alt="" size={48} />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-bone">{name}</span>
                  {s.visible ? null : <Pill tone="grey">Hidden</Pill>}
                  <ChevronDown aria-hidden className={clsx('size-4 shrink-0 text-mist transition-transform duration-200', expanded && 'rotate-180')} />
                </button>
                <RowControls
                  what="slide"
                  index={i}
                  count={slides.fields.length}
                  onMove={(from, to) => {
                    slides.move(from, to)
                    setOpen((o) => (o === from ? to : o === to ? from : o))
                  }}
                  onRemove={(n) => {
                    slides.remove(n)
                    setOpen((o) => (o === n ? -1 : o > n ? o - 1 : o))
                  }}
                />
              </div>
              {expanded ? (
                <div className="flex flex-col gap-4 border-t border-white/[0.06] p-3.5">
                  <div className="flex items-start gap-3">
                    <SlidePreview slide={s} />
                    <SlidePreview slide={s} phone />
                  </div>
                  <SwitchField control={control} name={`slides.${i}.visible`} label="Show this slide" />
                  <div className="grid gap-4 lg:grid-cols-2">
                    <Controller
                      control={control}
                      name={`slides.${i}.image`}
                      render={({ field, fieldState }) => {
                        const problem = fieldState.error as ({ message?: string; url?: { message?: string } } | undefined)
                        return (
                          <div className="flex flex-col gap-1.5">
                            <ImageUpload folder="slides" shape="wide" label="Picture" value={field.value} onChange={field.onChange} error={problem?.message ?? problem?.url?.message} />
                            <p className="text-[13px] text-mist">Best size 2000 × 900. Keep the product on the right, the text goes on the left.</p>
                          </div>
                        )
                      }}
                    />
                    <Controller
                      control={control}
                      name={`slides.${i}.phoneImage`}
                      render={({ field, fieldState }) => (
                        <div className="flex flex-col gap-1.5">
                          <ImageUpload folder="slides" shape="tall" label="Phone picture (optional)" value={field.value} onChange={field.onChange} error={fieldState.error?.message} />
                          <p className="text-[13px] text-mist">Best size 900 × 1500, with the product at the bottom. Without it, phones crop the wide picture.</p>
                        </div>
                      )}
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <TextField control={control} name={`slides.${i}.title`} label="Headline" placeholder="More for" />
                    <TextField control={control} name={`slides.${i}.accent`} label="Headline, orange line" placeholder="you." />
                    <TextField control={control} name={`slides.${i}.label`} label="Small label above" placeholder="New arrivals" />
                    <SelectField control={control} name={`slides.${i}.tone`} label="Text colour" options={TONES} />
                    <div className="sm:col-span-2">
                      <TextField control={control} name={`slides.${i}.text`} label="Text" placeholder="One short sentence" />
                    </div>
                    <TextField control={control} name={`slides.${i}.button`} label="Button" placeholder="Shop now" />
                    <TextField control={control} name={`slides.${i}.target`} label="Button opens" placeholder="/shop/audio" list={listId} hint="Without a button, the whole picture opens this." />
                    <TextField control={control} name={`slides.${i}.button2`} label="Second button" placeholder="See all products" />
                    <TextField control={control} name={`slides.${i}.target2`} label="Second button opens" placeholder="/shop" list={listId} />
                  </div>
                </div>
              ) : null}
            </li>
          )
        })}
      </ol>
      {listError ? (
        <p role="alert" className="text-[13px] text-plasma">
          {listError}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          size="sm"
          icon={<Plus aria-hidden className="size-4" />}
          disabled={full}
          onClick={() => {
            slides.append(BLANK, { shouldFocus: false })
            setOpen(slides.fields.length)
          }}
        >
          Add slide
        </Button>
        <span className="text-[12.5px] text-mist">{full ? `At most ${MAX_SLIDES} slides.` : 'Every text and button is optional. A picture alone works too.'}</span>
      </div>
    </ContentCard>
  )
}
