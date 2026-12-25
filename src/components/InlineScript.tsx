'use client'

/**
 * A script the browser runs from the server HTML, before React. When React renders the root layout in the browser
 * (the not-found page does), a client-made <script> never runs and React warns about it, so there it is an inert
 * data block: the copy in the HTML already ran.
 */
export function InlineScript({ code }: { code: string }) {
  return (
    <script
      type={typeof window === 'undefined' ? undefined : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: code }}
    />
  )
}
