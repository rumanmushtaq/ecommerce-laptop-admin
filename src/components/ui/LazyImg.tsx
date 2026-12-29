'use client'

import { useRef } from 'react'
import { BLANK_IMAGE, useNear } from '@/lib/useNear'

/** An <img> that only downloads its picture once it is on screen or about to be. Give it a size. */
export function LazyImg({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const ref = useRef<HTMLImageElement>(null)
  const near = useNear(ref)
  // eslint-disable-next-line @next/next/no-img-element -- Cloudinary or the API's local store
  return <img ref={ref} src={near ? src : BLANK_IMAGE} alt={alt} decoding="async" className={className} />
}
