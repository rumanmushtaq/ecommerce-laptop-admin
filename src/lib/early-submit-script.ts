/**
 * Runs from the server HTML, before React. Until a page's scripts arrive (slow phone or connection) no onSubmit is
 * attached, so submitting a form would be the browser's own: a reload with every field, passwords included, in the
 * URL. Every form here is handled by React, which calls preventDefault first; whatever still reaches window
 * unhandled is stopped.
 */
export const EARLY_SUBMIT_SCRIPT = "window.addEventListener('submit',function(e){if(!e.defaultPrevented)e.preventDefault()})"
