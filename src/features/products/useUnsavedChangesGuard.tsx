'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'

/**
 * Keeps unsaved edits from being lost:
 * - closing the tab or reloading → the browser's own "Leave site?" prompt (beforeunload)
 * - clicking any in-app link (sidebar, breadcrumbs…) → our "Discard changes?" dialog
 * Links are caught on window in the capture phase, before Next's <Link> handler sees the click.
 */
export function useUnsavedChangesGuard(dirty: boolean) {
  const router = useRouter()
  const [pendingHref, setPendingHref] = useState<string | null>(null)
  const bypass = useRef(false)

  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (bypass.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    const onClick = (e: MouseEvent) => {
      if (bypass.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const anchor = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!anchor || (anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return
      const url = new URL(anchor.href, window.location.href)
      if (url.origin !== window.location.origin) return // full page load: beforeunload asks
      if (url.pathname === window.location.pathname && url.search === window.location.search) return
      e.preventDefault()
      e.stopPropagation()
      setPendingHref(`${url.pathname}${url.search}${url.hash}`)
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    window.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      window.removeEventListener('click', onClick, true)
    }
  }, [dirty])

  return {
    /** Call before a navigation the page starts itself after saving (the form may still look dirty for a tick). */
    allowNavigation: () => {
      bypass.current = true
    },
    dialog: (
      <Dialog
        open={pendingHref != null}
        onClose={() => setPendingHref(null)}
        title="Discard unsaved changes?"
        description="You changed this product but didn’t save. Leaving now throws those changes away."
      >
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setPendingHref(null)} data-autofocus>
            Keep editing
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              const href = pendingHref
              bypass.current = true
              setPendingHref(null)
              if (href) router.push(href)
            }}
          >
            Discard and leave
          </Button>
        </div>
      </Dialog>
    ),
  }
}
