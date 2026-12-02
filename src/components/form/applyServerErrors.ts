import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form'
import { isApiError } from '@/lib/api'

/**
 * Puts an API error onto a form: each `fields` entry goes under its input (setError),
 * the rest becomes a form-level message in errors.root.server.
 * `codeToField` maps error codes without `fields` (e.g. EMAIL_TAKEN) to an input.
 */
export function applyServerErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  knownFields: readonly FieldPath<T>[],
  codeToField: Partial<Record<string, FieldPath<T>>> = {},
) {
  if (!isApiError(error)) {
    setError('root.server', { type: 'server', message: 'Something went wrong. Try again.' })
    return
  }
  let placed = false
  for (const [path, message] of Object.entries(error.fields ?? {})) {
    if ((knownFields as readonly string[]).includes(path)) {
      setError(path as FieldPath<T>, { type: 'server', message }, { shouldFocus: !placed })
      placed = true
    }
  }
  const field = codeToField[error.code]
  if (!placed && field) {
    setError(field, { type: 'server', message: error.message }, { shouldFocus: true })
    placed = true
  }
  if (!placed) setError('root.server', { type: 'server', message: error.message })
}
