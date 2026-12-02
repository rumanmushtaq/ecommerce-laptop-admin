import { createHash, randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import path from 'node:path'
import { API_DIR, TEST_DATABASE_URL } from './env'
import type { SeedUser } from './fixtures'

/* The admin repo has no Prisma or argon2 of its own: both are loaded from the backend's node_modules. */
const requireFromApi = createRequire(path.join(API_DIR, 'package.json'))

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the generated client's types live in the other repo
type Prisma = any

let client: Prisma | undefined

export function db(): Prisma {
  if (!client) {
    process.env.DATABASE_URL ??= TEST_DATABASE_URL
    process.env.DIRECT_URL ??= TEST_DATABASE_URL
    const { PrismaClient } = requireFromApi('@prisma/client') as { PrismaClient: new (o: unknown) => Prisma }
    client = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } })
  }
  return client
}

export async function disconnectDb() {
  await client?.$disconnect()
  client = undefined
}

/** Cheap argon2id (the API verifies with the parameters stored in the hash). */
export async function hashPassword(password: string): Promise<string> {
  const argon2 = requireFromApi('argon2') as {
    argon2id: number
    hash(password: string, options: { type: number; timeCost: number; memoryCost: number }): Promise<string>
  }
  return argon2.hash(password, { type: argon2.argon2id, timeCost: 2, memoryCost: 4096 })
}

/** Same as the API's hashToken() in src/auth/tokens.ts: SHA-256, hex. */
export const hashToken = (raw: string) => createHash('sha256').update(raw).digest('hex')

export async function tableExists(table: string): Promise<boolean> {
  const rows: { exists: boolean }[] = await db().$queryRawUnsafe(
    `SELECT to_regclass('public."${table}"') IS NOT NULL AS "exists"`,
  )
  return Boolean(rows[0]?.exists)
}

export async function resetTables(tables: string[]) {
  const present: string[] = []
  for (const t of tables) if (await tableExists(t)) present.push(`"${t}"`)
  if (present.length) await db().$executeRawUnsafe(`TRUNCATE TABLE ${present.join(', ')} RESTART IDENTITY CASCADE`)
  return present
}

export async function createUser(u: SeedUser) {
  return db().user.create({
    data: { name: u.name, email: u.email, role: u.role, active: u.active, passwordHash: await hashPassword(u.password) },
  })
}

export async function userByEmail(email: string): Promise<{ id: string; role: string; active: boolean }> {
  return db().user.findUniqueOrThrow({ where: { email } })
}

interface Column {
  column_name: string
  data_type: string
  udt_name: string
  is_nullable: 'YES' | 'NO'
  column_default: string | null
}

/**
 * Inserts a password-reset row into "AuthToken" for the user and returns the raw token for the link.
 * The table belongs to the backend and may still change, so the columns are read from the database:
 * the token is stored as SHA-256 hex (like refresh tokens) in "tokenHash", and an enum "type"/"purpose"
 * column gets the label that mentions RESET. Returns a reason string when the table can't be filled.
 */
export async function createResetToken(userId: string, ttlMinutes = 30): Promise<{ token: string } | { skip: string }> {
  if (!(await tableExists('AuthToken'))) return { skip: 'table "AuthToken" does not exist in noctis_test yet' }
  const columns: Column[] = await db().$queryRawUnsafe(
    `SELECT column_name, data_type, udt_name, is_nullable, column_default
       FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'AuthToken'`,
  )
  const has = (name: string) => columns.find((c) => c.column_name === name)
  if (!has('tokenHash') || !has('userId') || !has('expiresAt')) {
    return { skip: `"AuthToken" columns not recognised: ${columns.map((c) => c.column_name).join(', ')}` }
  }

  const token = randomBytes(32).toString('base64url')
  const values: Record<string, { sql: string; value: unknown }> = {
    tokenHash: { sql: '$', value: hashToken(token) },
    userId: { sql: '$', value: userId },
    expiresAt: { sql: '$::timestamp', value: new Date(Date.now() + ttlMinutes * 60_000).toISOString() },
  }
  if (has('id') && !has('id')!.column_default) values.id = { sql: '$', value: `e2e${randomBytes(10).toString('hex')}` }
  if (has('createdAt') && !has('createdAt')!.column_default) values.createdAt = { sql: 'now()', value: undefined }

  for (const c of columns) {
    if (c.column_name in values || c.is_nullable === 'YES' || c.column_default) continue
    if (c.data_type === 'USER-DEFINED') {
      const labels: { enumlabel: string }[] = await db().$queryRawUnsafe(
        `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = $1`,
        c.udt_name,
      )
      const label =
        labels.find((l) => /RESET/i.test(l.enumlabel) && !/CUSTOMER|SHOP/i.test(l.enumlabel)) ??
        labels.find((l) => /RESET/i.test(l.enumlabel))
      if (!label) return { skip: `no reset value in enum "${c.udt_name}" for AuthToken.${c.column_name}` }
      values[c.column_name] = { sql: `$::"${c.udt_name}"`, value: label.enumlabel }
    } else {
      return { skip: `don't know how to fill required column AuthToken.${c.column_name}` }
    }
  }

  const names = Object.keys(values)
  const params: unknown[] = []
  const placeholders = names.map((n) => {
    const v = values[n]!
    if (!v.sql.includes('$')) return v.sql
    params.push(v.value)
    return v.sql.replace('$', `$${params.length}`)
  })
  await db().$executeRawUnsafe(
    `INSERT INTO "AuthToken" (${names.map((n) => `"${n}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
    ...params,
  )
  return { token }
}
