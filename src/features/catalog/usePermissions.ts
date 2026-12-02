'use client'

import { can } from '@/shared'
import { useMe } from '@/features/auth/useMe'

/** What the signed-in role may do in the catalog. Everything is false until /auth/me has answered. */
export function useCatalogPermissions() {
  const { data: me } = useMe()
  return {
    me,
    canView: me ? can(me.role, 'catalog.view') : false,
    canEdit: me ? can(me.role, 'catalog.edit') : false,
    canSeeCosts: me ? can(me.role, 'costs.view') : false,
    canAdjustStock: me ? can(me.role, 'inventory.adjust') : false,
  }
}
