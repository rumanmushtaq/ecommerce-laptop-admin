'use client'

import { CONTENT_LABELS, type ContentKey, type ContentValue, type SiteContentEntry } from '@/shared'
import { clsx } from 'clsx'
import { RotateCcw, Save, Undo2 } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import type { FieldPath, FieldValues, UseFormReturn } from 'react-hook-form'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { isApiError } from '@/lib/api'
import { formatDateTime, timeAgo } from '@/lib/format'
import { useResetContent, useSaveContent } from './useContent'

/** Save (PUT) and reset (DELETE) for one block; the form is reset to whatever the API answers. */
export function useContentEditor<K extends ContentKey, TIn extends FieldValues>(
  key: K,
  form: UseFormReturn<TIn, unknown, ContentValue<K>>,
) {
  const save = useSaveContent(key)
  const reset = useResetContent(key)
  const onSubmit = form.handleSubmit((value) =>
    save.mutateAsync(value).then(
      (saved) => form.reset(saved.value as unknown as TIn),
      // VALIDATION answers carry paths like "messages.0.text": put each under its input
      (error) =>
        applyServerErrors(error, form.setError, Object.keys((isApiError(error) && error.fields) || {}) as FieldPath<TIn>[]),
    ),
  )
  const resetToDefault = () => reset.mutateAsync().then((entry) => form.reset(entry.value as unknown as TIn))
  return { save, reset, onSubmit, resetToDefault }
}

/** What the card needs from useContentEditor (whatever the block's value type). */
interface Editor {
  onSubmit(e?: React.BaseSyntheticEvent): Promise<void>
  resetToDefault(): Promise<unknown>
  save: { isPending: boolean }
  reset: { isPending: boolean; error: Error | null; reset(): void }
}

function SavedStatus({ entry }: { entry: SiteContentEntry }) {
  if (!entry.updatedAt)
    return (
      <span data-testid="content-status" className="inline-flex h-6 items-center rounded-full border border-white/15 bg-white/[0.05] px-2.5 text-xs font-medium text-ice">
        Using default
      </span>
    )
  return (
    <span
      data-testid="content-status"
      title={formatDateTime(entry.updatedAt)}
      className="inline-flex h-6 items-center rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 text-xs font-medium text-emerald-300"
    >
      Saved {timeAgo(entry.updatedAt)}
    </span>
  )
}

/** One editable website block: title, saved/default state, the fields, an optional preview, save and reset. */
export function ContentCard<TIn extends FieldValues>({
  contentKey,
  entry,
  description,
  form,
  editor,
  preview,
  children,
}: {
  contentKey: ContentKey
  entry: SiteContentEntry
  description: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each block has its own value type
  form: UseFormReturn<TIn, unknown, any>
  editor: Editor
  preview?: ReactNode
  children: ReactNode
}) {
  const id = useId()
  const title = CONTENT_LABELS[contentKey]
  const [confirming, setConfirming] = useState(false)
  const { isDirty, errors } = form.formState
  const usingDefault = !entry.updatedAt

  const closeConfirm = () => {
    editor.reset.reset()
    setConfirming(false)
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      data-content-key={contentKey}
      className={clsx('min-w-0 rounded-2xl border bg-graphite', isDirty ? 'border-ember/30' : 'border-white/[0.08]')}
    >
      <header className="flex flex-col gap-2 border-b border-white/[0.08] px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-base font-semibold">
            {title}
          </h2>
          <p className="mt-0.5 text-[13px] text-mist">{description}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {isDirty ? (
            <span className="inline-flex h-6 items-center rounded-full border border-ember/30 bg-ember/10 px-2.5 text-xs font-medium text-ember">
              Unsaved changes
            </span>
          ) : null}
          <SavedStatus entry={entry} />
        </div>
      </header>

      <form onSubmit={editor.onSubmit} noValidate className="flex flex-col gap-4 px-5 py-5">
        {preview}
        {children}
        {errors.root?.server?.message ? <Alert>{errors.root.server.message}</Alert> : null}
        <div className="flex flex-col-reverse gap-2 border-t border-white/[0.06] pt-4 sm:flex-row sm:items-center">
          <Button
            variant="ghost"
            icon={<RotateCcw aria-hidden className="size-4" />}
            disabled={usingDefault}
            title={usingDefault ? 'Already using the default' : undefined}
            onClick={() => setConfirming(true)}
          >
            Reset to default
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:ml-auto sm:flex-row">
            {isDirty ? (
              <Button variant="secondary" icon={<Undo2 aria-hidden className="size-4" />} onClick={() => form.reset()}>
                Discard changes
              </Button>
            ) : null}
            <Button type="submit" icon={<Save aria-hidden className="size-4" />} loading={editor.save.isPending} disabled={!isDirty}>
              Save {title.toLowerCase()}
            </Button>
          </div>
        </div>
      </form>

      <Dialog
        open={confirming}
        onClose={closeConfirm}
        title={`Reset ${title.toLowerCase()}?`}
        description="The website goes back to the original content."
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-ice">
            Your saved version{entry.updatedAt ? ` from ${formatDateTime(entry.updatedAt)}` : ''} is removed
            {isDirty ? ', and so are the changes you have not saved' : ''}. This can&apos;t be undone.
          </p>
          {editor.reset.error ? <Alert>{editor.reset.error.message}</Alert> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={closeConfirm}>
              Cancel
            </Button>
            <Button variant="danger" loading={editor.reset.isPending} onClick={() => void editor.resetToDefault().then(closeConfirm, () => undefined)}>
              Reset to default
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  )
}
