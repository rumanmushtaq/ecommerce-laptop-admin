'use client'

import type { DashboardStats, ProfitReport } from '@/shared'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { toQuery } from '@/features/inventory/cache'
import { apiFetch } from '@/lib/api'
import { downloadFile } from '@/lib/download'

export const reportKeys = {
  all: ['reports'] as const,
  dashboard: (days: number) => ['reports', 'dashboard', days] as const,
  profit: (to: string, months: number) => ['reports', 'profit', { to, months }] as const,
}

/** GET /reports/dashboard?days= — refreshed every two minutes while the overview is open. */
export function useDashboard(days: number, enabled = true) {
  return useQuery({
    queryKey: reportKeys.dashboard(days),
    queryFn: ({ signal }) => apiFetch<DashboardStats>(`/reports/dashboard${toQuery({ days })}`, { signal }),
    // Switching the range keeps the old numbers on screen until the new ones arrive
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    refetchInterval: 120_000,
    enabled,
  })
}

export const REPORT_MONTHS = 12

/** GET /reports/profit?to=YYYY-MM&months=12 */
export function useProfitReport(to: string, enabled = true) {
  return useQuery({
    queryKey: reportKeys.profit(to, REPORT_MONTHS),
    queryFn: ({ signal }) => apiFetch<ProfitReport>(`/reports/profit${toQuery({ to, months: REPORT_MONTHS })}`, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
    enabled,
  })
}

export function useExportProfit() {
  return useMutation({
    mutationFn: (to: string) =>
      downloadFile(`/reports/profit.csv${toQuery({ to, months: REPORT_MONTHS })}`, `profit-and-loss-${to}.csv`),
  })
}
