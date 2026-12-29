import { useEffect, useState, type RefObject } from 'react'

/** 1×1 transparent image: holds an <img>'s place until its real picture is needed. */
export const BLANK_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='

/**
 * True once the element is on screen or about to be (and stays true). The browser's own loading="lazy"
 * starts downloading more than a screen ahead, which fetches rows of products nobody scrolls to.
 */
export function useNear(ref: RefObject<Element | null>, initial = false) {
  const [near, setNear] = useState(initial)
  useEffect(() => {
    if (near) return
    const el = ref.current
    if (!el || !('IntersectionObserver' in window)) {
      setNear(true)
      return
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setNear(true)
          io.disconnect()
        }
      },
      { rootMargin: '150px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [near, ref])
  return near
}
