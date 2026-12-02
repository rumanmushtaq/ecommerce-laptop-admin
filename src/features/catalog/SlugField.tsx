'use client'

import { Link2 } from 'lucide-react'
import { useWatch, type Control, type FieldPath, type FieldValues } from 'react-hook-form'
import { TextField } from '@/components/form/TextField'
import { slugify } from './slug'

interface SlugFieldProps<T extends FieldValues, TOut> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches react-hook-form's own Control default
  control: Control<T, any, TOut>
  name: FieldPath<T>
  /** Field the slug is derived from when left empty */
  from: FieldPath<T>
  /** URL prefix shown in the preview, e.g. "/laptops/" */
  prefix: string
  disabled?: boolean
}

/** Optional slug input with a live preview of the slug the API will store. */
export function SlugField<T extends FieldValues, TOut = T>({ control, name, from, prefix, disabled }: SlugFieldProps<T, TOut>) {
  const [slug, source] = useWatch({ control, name: [name, from] }) as [string | undefined, string | undefined]
  const typed = (slug ?? '').trim()
  const derived = slugify(source ?? '')
  const shown = typed ? typed.toLowerCase() : derived
  return (
    <div className="flex flex-col gap-1.5">
      <TextField control={control} name={name} label="Slug (optional)" placeholder={derived || 'derived-from-the-name'} disabled={disabled} />
      <p className="flex min-w-0 items-center gap-1.5 text-[12px] text-mist" aria-live="polite" data-testid="slug-preview">
        <Link2 aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">
          {shown ? (
            <>
              {prefix}
              <span className="text-ember-soft">{shown}</span>
              {typed ? null : <span className="text-mist/70"> (from the name)</span>}
            </>
          ) : (
            'Type a name to see the link'
          )}
        </span>
      </p>
    </div>
  )
}
