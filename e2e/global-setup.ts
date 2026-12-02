import { apiBuilt } from './env'
import { createUser, disconnectDb, resetTables } from './db'
import { USERS } from './fixtures'

/** Fresh auth tables in noctis_test and one user per role (see fixtures.ts). */
export default async function globalSetup() {
  if (!apiBuilt) {
    console.warn('[e2e] API build missing: API-dependent specs will be skipped, database left untouched.')
    return
  }
  try {
    const cleared = await resetTables(['User', 'RefreshToken', 'AuditLog', 'AuthToken'])
    for (const user of Object.values(USERS)) await createUser(user)
    console.log(`[e2e] truncated ${cleared.join(', ')}; seeded ${Object.keys(USERS).length} users`)
  } finally {
    await disconnectDb()
  }
}
