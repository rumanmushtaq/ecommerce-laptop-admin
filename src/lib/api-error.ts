/** Error thrown by apiFetch for every non-2xx answer. Mirrors the API's ApiErrorBody. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fields?: Record<string, string>

  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError
