import type { Role } from '../src/shared'

export interface SeedUser {
  name: string
  email: string
  password: string
  role: Role
  active: boolean
}

const PASSWORD = 'Noctis-e2e-pass-1'

/** Users global-setup creates in noctis_test before every run. */
export const USERS = {
  owner: { name: 'Ayesha Owner', email: 'owner@noctis.test', password: PASSWORD, role: 'OWNER', active: true },
  /** Second owner for the "role changed while signed in" (API 403) case. */
  owner2: { name: 'Omar Partner', email: 'partner@noctis.test', password: PASSWORD, role: 'OWNER', active: true },
  manager: { name: 'Hamza Manager', email: 'manager@noctis.test', password: PASSWORD, role: 'MANAGER', active: true },
  accountant: {
    name: 'Sana Accountant',
    email: 'accountant@noctis.test',
    password: PASSWORD,
    role: 'ACCOUNTANT',
    active: true,
  },
  staff: { name: 'Bilal Staff', email: 'staff@noctis.test', password: PASSWORD, role: 'STAFF', active: true },
  disabled: { name: 'Former Staff', email: 'gone@noctis.test', password: PASSWORD, role: 'STAFF', active: false },
  /** Only the reset-password spec signs in as these two, because it changes their passwords. */
  resetter: { name: 'Rida Reset', email: 'reset@noctis.test', password: PASSWORD, role: 'STAFF', active: true },
  changer: { name: 'Kamran Profile', email: 'profile@noctis.test', password: PASSWORD, role: 'MANAGER', active: true },
} as const satisfies Record<string, SeedUser>
