'use client'

import type { ImageRef } from '@/shared'
import { useMutation } from '@tanstack/react-query'
import { clsx } from 'clsx'
import { ArrowDown, ArrowUp, ImagePlus, LoaderCircle, RefreshCw, Trash2, UploadCloud } from 'lucide-react'
import { useId, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { LazyImg } from '@/components/ui/LazyImg'
import { isApiError } from '@/lib/api'
import { ACCEPT_ATTR, checkImageFile, uploadImage, type UploadFolder } from './uploadImage'

/** One upload at a time per widget: TanStack mutation around uploadImage with a progress percentage. */
function useUploader(folder: UploadFolder) {
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const mutation = useMutation({
    mutationFn: (file: File) => uploadImage(file, folder, setProgress),
    onMutate: () => {
      setError(null)
      setProgress(0)
    },
    onSettled: () => setProgress(null),
  })

  /** Checks, then uploads each file in turn; returns the stored refs (failed files are skipped with a message). */
  async function uploadAll(files: File[], onEach: (ref: ImageRef, index: number) => void) {
    setError(null)
    const problems: string[] = []
    const ok = files.filter((f) => {
      const problem = checkImageFile(f)
      if (problem) problems.push(problem)
      return !problem
    })
    if (problems.length) setError(problems.join(' '))
    for (const [index, file] of ok.entries()) {
      try {
        onEach(await mutation.mutateAsync(file), index)
      } catch (e) {
        problems.push(isApiError(e) ? e.message : 'Upload failed. Try again.')
        setError(problems.join(' '))
      }
    }
  }

  return { uploadAll, uploading: mutation.isPending, progress, error, setError }
}

function filesFrom(list: FileList | null | undefined) {
  return list ? Array.from(list) : []
}

function useDrop(onFiles: (files: File[]) => void, disabled?: boolean) {
  const [over, setOver] = useState(false)
  return {
    over,
    handlers: {
      onDragOver: (e: DragEvent) => {
        if (disabled) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setOver(true)
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        if (disabled) return
        e.preventDefault()
        setOver(false)
        onFiles(filesFrom(e.dataTransfer.files))
      },
    },
  }
}

function Progress({ value, label }: { value: number | null; label: string }) {
  return (
    <div role="status" aria-live="polite" className="flex w-full flex-col gap-1.5">
      <span className="flex items-center gap-2 text-[12px] text-ice">
        <LoaderCircle aria-hidden className="size-3.5 animate-spin text-ember" />
        {label}
        {value ? <span className="ml-auto tabular-nums text-mist">{value}%</span> : null}
      </span>
      <span className="relative block h-1 overflow-hidden rounded-full bg-white/[0.08]">
        {value ? (
          <span className="absolute inset-y-0 left-0 rounded-full bg-ember transition-[width]" style={{ width: `${value}%` }} />
        ) : (
          <span className="absolute inset-y-0 left-0 w-1/3 animate-progress rounded-full bg-ember" />
        )}
      </span>
    </div>
  )
}

function Message({ id, children }: { id?: string; children?: ReactNode }) {
  if (!children) return null
  return (
    <p id={id} role="alert" className="text-[13px] text-plasma">
      {children}
    </p>
  )
}

const HINT = 'JPEG, PNG, WebP or AVIF, up to 5 MB.'

const iconButton =
  'grid size-8 place-items-center rounded-lg border border-white/10 bg-ink/70 text-ice backdrop-blur transition-colors hover:border-white/25 hover:text-bone disabled:cursor-not-allowed disabled:opacity-40'

const textButton =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-ink/70 px-2.5 text-[13px] text-ice transition-colors hover:border-white/25 hover:text-bone disabled:cursor-not-allowed disabled:opacity-40'

interface ImageUploadProps {
  folder: UploadFolder
  value: ImageRef | null | undefined
  onChange(value: ImageRef | null): void
  label: string
  /** Form error for the field (from zod or the API) */
  error?: string
  disabled?: boolean
  /** Square thumbnail (logos, category images), wide (banners) or tall (phone banners) */
  shape?: 'square' | 'wide' | 'tall'
}

/**
 * Single image: drop zone or file picker, preview, replace and remove. Files are checked (type and
 * 5 MB) before anything is sent. Returns an ImageRef through onChange.
 */
export function ImageUpload({ folder, value, onChange, label, error, disabled, shape = 'square' }: ImageUploadProps) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const uploader = useUploader(folder)
  const pick = () => input.current?.click()
  const take = (files: File[]) => {
    if (!files.length) return
    void uploader.uploadAll(files.slice(0, 1), (ref) => onChange(ref))
  }
  const drop = useDrop(take, disabled || uploader.uploading)
  const message = uploader.error ?? error
  const box = { wide: 'aspect-[20/9] w-full max-w-sm', tall: 'aspect-[3/5] w-28', square: 'size-28' }[shape]

  return (
    <div className="flex flex-col gap-1.5" role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className="text-[13px] font-medium text-ice">
        {label}
      </span>
      <input
        ref={input}
        type="file"
        accept={ACCEPT_ATTR}
        tabIndex={-1}
        aria-hidden
        data-testid={`${folder}-file-input`}
        className="sr-only"
        onChange={(e) => {
          take(filesFrom(e.target.files))
          e.target.value = ''
        }}
      />
      <div className={clsx('flex gap-4', shape === 'wide' ? 'flex-col items-start gap-3' : 'items-center')}>
        {value ? (
          <div className={clsx('relative shrink-0 overflow-hidden rounded-xl border border-white/10 bg-coal', box)} {...drop.handlers}>
            {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary or the API's local store; no next/image domains */}
            <img src={value.url} alt={`${label} preview`} className="size-full object-cover" />
            {drop.over ? <span className="absolute inset-0 grid place-items-center bg-ember/20 text-xs font-medium">Drop to replace</span> : null}
          </div>
        ) : (
          <button
            type="button"
            onClick={pick}
            disabled={disabled || uploader.uploading}
            aria-describedby={message ? `${id}-error` : `${id}-hint`}
            className={clsx(
              'flex shrink-0 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-60',
              box,
              drop.over ? 'border-ember bg-ember/10 text-bone' : 'border-white/15 bg-coal text-mist hover:border-ember/50 hover:text-bone',
              message && 'border-plasma/50',
            )}
            {...drop.handlers}
          >
            <ImagePlus aria-hidden className="size-5" />
            <span>Upload {label.toLowerCase()}</span>
          </button>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {uploader.uploading ? (
            <Progress value={uploader.progress} label="Uploading…" />
          ) : value ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={pick} disabled={disabled} className={textButton}>
                <RefreshCw aria-hidden className="size-3.5" /> Replace
              </button>
              <button
                type="button"
                onClick={() => {
                  uploader.setError(null)
                  onChange(null)
                }}
                disabled={disabled}
                className={clsx(textButton, 'hover:text-plasma')}
              >
                <Trash2 aria-hidden className="size-3.5" /> Remove
              </button>
            </div>
          ) : (
            <p id={`${id}-hint`} className="text-[13px] text-mist">
              Drag a file here or click. {HINT}
            </p>
          )}
          <Message id={`${id}-error`}>{message}</Message>
        </div>
      </div>
    </div>
  )
}

interface MultiImageUploadProps<T extends ImageRef> {
  folder: UploadFolder
  items: T[]
  /** Stable key per item (useFieldArray's `field.id`) */
  getKey(item: T, index: number): string
  onAdd(ref: ImageRef): void
  onReplace(index: number, ref: ImageRef): void
  onRemove(index: number): void
  onMove(from: number, to: number): void
  /** Extra inputs under each photo (alt text, variant link) */
  renderExtra?(index: number): ReactNode
  label: string
  error?: string
  disabled?: boolean
  max?: number
}

/**
 * Several images in order: drop zone for new files, each photo can be moved up/down, replaced or removed.
 * The first photo is the cover. The list itself lives in the form (useFieldArray); this only uploads.
 */
export function MultiImageUpload<T extends ImageRef>({
  folder,
  items,
  getKey,
  onAdd,
  onReplace,
  onRemove,
  onMove,
  renderExtra,
  label,
  error,
  disabled,
  max = 20,
}: MultiImageUploadProps<T>) {
  const id = useId()
  const addInput = useRef<HTMLInputElement>(null)
  const replaceInput = useRef<HTMLInputElement>(null)
  const replaceIndex = useRef<number | null>(null)
  const uploader = useUploader(folder)
  const room = Math.max(0, max - items.length)

  const add = (files: File[]) => {
    if (!files.length) return
    if (files.length > room) uploader.setError(`Only ${room} more ${room === 1 ? 'photo fits' : 'photos fit'} (max ${max}).`)
    void uploader.uploadAll(files.slice(0, room), (ref) => onAdd(ref))
  }
  const drop = useDrop(add, disabled || uploader.uploading || room === 0)
  const message = uploader.error ?? error

  return (
    <div className="flex flex-col gap-3" role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className="sr-only">
        {label}
      </span>
      <input
        ref={addInput}
        type="file"
        multiple
        accept={ACCEPT_ATTR}
        tabIndex={-1}
        aria-hidden
        data-testid={`${folder}-file-input`}
        className="sr-only"
        onChange={(e) => {
          add(filesFrom(e.target.files))
          e.target.value = ''
        }}
      />
      <input
        ref={replaceInput}
        type="file"
        accept={ACCEPT_ATTR}
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        onChange={(e) => {
          const index = replaceIndex.current
          const files = filesFrom(e.target.files).slice(0, 1)
          e.target.value = ''
          if (index == null || !files.length) return
          void uploader.uploadAll(files, (ref) => onReplace(index, ref))
        }}
      />

      {items.length ? (
        <ol className="flex flex-col gap-3">
          {items.map((item, index) => (
            <li
              key={getKey(item, index)}
              className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-coal p-3 sm:flex-row sm:items-start"
            >
              <div className="relative size-24 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-ink">
                <LazyImg src={item.url} alt={`Photo ${index + 1}`} className="size-full object-cover" />
                {index === 0 ? (
                  <span className="absolute top-1.5 left-1.5 rounded-full bg-ember px-1.5 py-px text-[10px] font-semibold tracking-wide text-ink uppercase">
                    Cover
                  </span>
                ) : null}
              </div>
              <div className="min-w-0 flex-1">{renderExtra?.(index)}</div>
              <div className="flex shrink-0 gap-1.5 sm:flex-col">
                <button
                  type="button"
                  onClick={() => onMove(index, index - 1)}
                  disabled={disabled || index === 0}
                  aria-label={`Move photo ${index + 1} up`}
                  className={iconButton}
                >
                  <ArrowUp aria-hidden className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onMove(index, index + 1)}
                  disabled={disabled || index === items.length - 1}
                  aria-label={`Move photo ${index + 1} down`}
                  className={iconButton}
                >
                  <ArrowDown aria-hidden className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    replaceIndex.current = index
                    replaceInput.current?.click()
                  }}
                  disabled={disabled || uploader.uploading}
                  aria-label={`Replace photo ${index + 1}`}
                  className={iconButton}
                >
                  <RefreshCw aria-hidden className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(index)}
                  disabled={disabled}
                  aria-label={`Remove photo ${index + 1}`}
                  className={clsx(iconButton, 'hover:text-plasma')}
                >
                  <Trash2 aria-hidden className="size-4" />
                </button>
              </div>
            </li>
          ))}
        </ol>
      ) : null}

      {uploader.uploading ? <Progress value={uploader.progress} label="Uploading photo…" /> : null}

      {room > 0 ? (
        <button
          type="button"
          onClick={() => addInput.current?.click()}
          disabled={disabled || uploader.uploading}
          aria-describedby={message ? `${id}-error` : `${id}-hint`}
          className={clsx(
            'flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-7 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-60',
            drop.over ? 'border-ember bg-ember/10' : 'border-white/15 bg-coal/60 hover:border-ember/50',
            message && !drop.over && 'border-plasma/50',
          )}
          {...drop.handlers}
        >
          <span className="grid size-10 place-items-center rounded-xl border border-ember/30 bg-ember/10 text-ember">
            <UploadCloud aria-hidden className="size-5" />
          </span>
          <span className="text-sm font-medium text-bone">{items.length ? 'Add more photos' : 'Add photos'}</span>
          <span id={`${id}-hint`} className="text-[12px] text-mist">
            Drag files here or click. {HINT} The first photo is the cover.
          </span>
        </button>
      ) : null}
      <Message id={`${id}-error`}>{message}</Message>
    </div>
  )
}
