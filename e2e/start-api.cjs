/**
 * Starts the already-built Noctis API (../ecommerce-laptop-backend/dist, or E2E_API_DIR) for the admin e2e run.
 * Same as `node dist/main.js`, except the login throttle is raised: the suite signs in far more than
 * 5 times a minute from one IP. createApp({ loginLimit }) is the hook the API's own e2e tests use.
 * The real 429 path is covered with a mocked answer in e2e/auth.spec.ts.
 */
const path = require('node:path')

const dist = path.join(process.env.E2E_API_DIR || path.resolve(__dirname, '..', '..', 'ecommerce-laptop-backend'), 'dist')
const { config } = require(path.join(dist, 'config.js'))
const { createApp } = require(path.join(dist, 'create-app.js'))

async function main() {
  // Raise every per-IP limit: the suite places many orders and sign-ins from one IP within a minute
  const high = Number(process.env.E2E_LOGIN_LIMIT || 1000)
  const app = await createApp({ loginLimit: high, bagQuoteLimit: high, checkoutLimit: high, trackLimit: high })
  app.enableShutdownHooks()
  await app.listen(config.PORT, '127.0.0.1')
  console.log(`[e2e] Noctis API on http://127.0.0.1:${config.PORT} (NODE_ENV=${config.NODE_ENV})`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
