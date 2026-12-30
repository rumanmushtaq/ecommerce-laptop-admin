import type { ImageRef } from '@/shared'
import { apiFetch, ApiError } from '@/lib/api'

export type UploadFolder = 'categories' | 'brands' | 'products' | 'receipts' | 'slides'

export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const
export const ACCEPT_ATTR = ACCEPTED_TYPES.join(',')
export const MAX_BYTES = 5 * 1024 * 1024

type SignAnswer =
  | { mode: 'cloudinary'; cloudName: string; apiKey: string; timestamp: number | string; signature: string; folder: string }
  | { mode: 'local' }

export const formatBytes = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`

/** Checks a file before anything is sent. Returns a message for the user, or null when it is fine. */
export function checkImageFile(file: File): string | null {
  if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type)) {
    return `“${file.name}” isn’t a JPEG, PNG, WebP or AVIF image.`
  }
  if (file.size > MAX_BYTES) return `“${file.name}” is ${formatBytes(file.size)}. The limit is 5 MB.`
  if (file.size === 0) return `“${file.name}” is empty.`
  return null
}

/** POST to Cloudinary with XHR so the upload can report progress (fetch has no upload progress). */
function postToCloudinary(sign: Extract<SignAnswer, { mode: 'cloudinary' }>, file: File, onProgress?: (pct: number) => void) {
  return new Promise<ImageRef>((resolve, reject) => {
    const body = new FormData()
    body.append('file', file)
    body.append('api_key', sign.apiKey)
    body.append('timestamp', String(sign.timestamp))
    body.append('signature', sign.signature)
    body.append('folder', sign.folder)

    const xhr = new XMLHttpRequest()
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${encodeURIComponent(sign.cloudName)}/image/upload`)
    xhr.responseType = 'json'
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      const res = xhr.response as { secure_url?: string; public_id?: string; error?: { message?: string } } | null
      if (xhr.status >= 200 && xhr.status < 300 && res?.secure_url) {
        resolve({ url: res.secure_url, publicId: res.public_id })
      } else {
        reject(new ApiError(xhr.status, 'UPLOAD_FAILED', res?.error?.message ?? 'The image host refused the upload.'))
      }
    }
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK', 'Upload failed. Check your connection and try again.'))
    xhr.send(body)
  })
}

/**
 * Uploads one image and returns the reference the API stores.
 * 1. POST /uploads/sign → Cloudinary signature, or `{ mode: 'local' }` when Cloudinary isn't configured.
 * 2. Cloudinary: the file goes straight to Cloudinary. Local: multipart POST /uploads/local (CSRF header via apiFetch).
 */
export async function uploadImage(file: File, folder: UploadFolder, onProgress?: (pct: number) => void): Promise<ImageRef> {
  const problem = checkImageFile(file)
  if (problem) throw new ApiError(400, 'BAD_FILE', problem)

  const sign = await apiFetch<SignAnswer>('/uploads/sign', { method: 'POST', json: { folder } })
  if (sign.mode === 'cloudinary') return postToCloudinary(sign, file, onProgress)

  const body = new FormData()
  body.append('file', file)
  body.append('folder', folder)
  const stored = await apiFetch<{ url: string; publicId: string }>('/uploads/local', { method: 'POST', body })
  onProgress?.(100)
  return { url: stored.url, publicId: stored.publicId }
}
