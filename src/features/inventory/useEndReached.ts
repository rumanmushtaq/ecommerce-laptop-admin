'use client'

import { useEffect, useRef, type RefObject } from 'react'

/**
 * Server pagination for VirtualTable: watches the table's scroll box (the `.nx-scroll` element inside
 * `wrapperRef`) and calls `onEnd` when the user scrolls within `threshold` px of the bottom, or when the
 * loaded rows don't fill the box yet. `enabled` should be `hasNextPage && !isFetchingNextPage`.
 */
export function useEndReached(
  wrapperRef: RefObject<HTMLElement | null>,
  onEnd: () => void,
  enabled: boolean,
  rowCount: number,
  threshold = 480,
) {
  const callback = useRef(onEnd)
  useEffect(() => {
    callback.current = onEnd
  })

  useEffect(() => {
    if (!enabled) return
    const box = wrapperRef.current?.querySelector<HTMLElement>('.nx-scroll')
    if (!box) return
    const check = () => {
      if (box.scrollTop + box.clientHeight >= box.scrollHeight - threshold) callback.current()
    }
    // Rows may not fill the box (tall screens): load the next page right away
    check()
    box.addEventListener('scroll', check, { passive: true })
    return () => box.removeEventListener('scroll', check)
  }, [wrapperRef, enabled, rowCount, threshold])
}
