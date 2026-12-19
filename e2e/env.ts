import fs from 'node:fs'
import path from 'node:path'

/** Where the backend lives (read-only for this repo: we only run its build). Default: the sibling checkout. */
export const API_DIR = process.env.E2E_API_DIR ?? path.resolve(process.cwd(), '..', 'ecommerce-laptop-backend')
export const API_DIST_MAIN = path.join(API_DIR, 'dist', 'main.js')
/** False when the backend has not been built yet: every spec that needs it is skipped. */
export const apiBuilt = fs.existsSync(API_DIST_MAIN)
export const API_NOT_BUILT = `API build missing (${API_DIST_MAIN}); run npm run build in the backend (or set E2E_API_DIR) and re-run`

export const API_PORT = Number(process.env.E2E_API_PORT ?? 4100)
/** 5200 is often taken by the monorepo admin dev server, so the e2e admin defaults to 5210. */
export const ADMIN_PORT = Number(process.env.E2E_ADMIN_PORT ?? 5210)
export const API_URL = `http://127.0.0.1:${API_PORT}`
export const ADMIN_URL = `http://127.0.0.1:${ADMIN_PORT}`
export const TEST_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? 'postgresql://noctis:noctis@127.0.0.1:5442/noctis_test'
