'use client'

import { can, formatPKR, type ProfitMonth, type ProfitReport } from '@/shared'
import { createColumnHelper, flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table'
import { clsx } from 'clsx'
import { ChevronLeft, ChevronRight, Download, PiggyBank, Receipt, TrendingUp, Wallet } from 'lucide-react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useMemo } from 'react'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { PageHeader } from '@/components/ui/PageHeader'
import { useMe } from '@/features/auth/useMe'
import { ListError, SummaryCard } from '@/features/inventory/ui'
import { isApiError } from '@/lib/api'
import { addMonths, formatMonth, formatMonthShort, formatMonthShortYear, karachiMonth } from '@/lib/karachi'
import { BarChart, Legend, SERIES } from './charts'
import { REPORT_MONTHS, useExportProfit, useProfitReport } from './useReports'

type Row = ProfitMonth & { total?: false }
const col = createColumnHelper<Row>()
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

const money = (v: number, strong = false) => (
  <span className={clsx('tabular-nums', strong ? 'font-semibold text-bone' : 'text-ice', v < 0 && 'text-plasma')}>{formatPKR(v)}</span>
)

type Totals = ProfitReport['totals']
const moneyColumn = (key: keyof Totals & keyof ProfitMonth, header: string, strong = false) =>
  col.accessor(key, {
    header,
    cell: (info) => money(info.getValue() as number, strong),
    footer: (ctx) => {
      const totals = (ctx.table.options.meta as { totals?: Totals } | undefined)?.totals
      return totals ? money(totals[key] as number, true) : null
    },
  })

const columns = [
  col.accessor('month', {
    header: 'Month',
    cell: (info) => <span className="font-medium text-bone">{formatMonth(info.getValue())}</span>,
    footer: () => <span className="font-semibold text-bone">Total</span>,
  }),
  col.accessor('deliveredOrders', {
    header: 'Orders',
    cell: (info) => <span className="text-ice tabular-nums">{info.getValue()}</span>,
    footer: (ctx) => {
      const totals = (ctx.table.options.meta as { totals?: Totals } | undefined)?.totals
      return <span className="font-semibold text-bone tabular-nums">{totals?.deliveredOrders ?? 0}</span>
    },
  }),
  moneyColumn('revenue', 'Revenue'),
  moneyColumn('refunds', 'Refunds'),
  moneyColumn('costOfGoods', 'Cost of goods'),
  moneyColumn('grossProfit', 'Gross profit'),
  moneyColumn('expenses', 'Expenses'),
  moneyColumn('netProfit', 'Net profit', true),
]

function ProfitTable({ report }: { report: ProfitReport }) {
  // Newest month first in the table (the chart reads left to right, oldest first)
  const data = useMemo(() => [...report.months].reverse() as Row[], [report.months])
  const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel(), meta: { totals: report.totals } as never })
  return (
    <div className="nx-scroll overflow-x-auto rounded-2xl border border-white/[0.08] bg-graphite">
      <table className="w-full min-w-[900px] border-collapse text-sm">
        <caption className="sr-only">Profit and loss by month</caption>
        <thead className="border-b border-white/[0.08] bg-coal/95">
          {table.getHeaderGroups().map((g) => (
            <tr key={g.id}>
              {g.headers.map((h, i) => (
                <th
                  key={h.id}
                  scope="col"
                  className={clsx('h-11 px-4 text-[12px] font-medium tracking-wide whitespace-nowrap text-mist uppercase', i === 0 ? 'text-left' : 'text-right')}
                >
                  {flexRender(h.column.columnDef.header, h.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((r) => (
            <tr key={r.id} data-month={r.original.month} className="border-b border-white/[0.05] hover:bg-white/[0.025]">
              {r.getVisibleCells().map((c, i) =>
                i === 0 ? (
                  <th key={c.id} scope="row" className="h-12 px-4 text-left font-normal whitespace-nowrap">
                    {flexRender(c.column.columnDef.cell, c.getContext())}
                  </th>
                ) : (
                  <td key={c.id} className="h-12 px-4 text-right whitespace-nowrap">
                    {flexRender(c.column.columnDef.cell, c.getContext())}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-white/15 bg-white/[0.025]">
          {table.getFooterGroups().map((g) => (
            <tr key={g.id} data-testid="totals-row">
              {g.headers.map((h, i) =>
                i === 0 ? (
                  <th key={h.id} scope="row" className="h-12 px-4 text-left whitespace-nowrap">
                    {flexRender(h.column.columnDef.footer, h.getContext())}
                  </th>
                ) : (
                  <td key={h.id} className="h-12 px-4 text-right whitespace-nowrap">
                    {flexRender(h.column.columnDef.footer, h.getContext())}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tfoot>
      </table>
    </div>
  )
}

function ExpenseBreakdown({ report }: { report: ProfitReport }) {
  const rows = report.expensesByCategory
  const total = rows.reduce((s, r) => s + r.amount, 0)
  return (
    <section aria-labelledby="by-category" className="rounded-2xl border border-white/[0.08] bg-graphite p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="by-category" className="text-base font-semibold">
          Expenses by category
        </h2>
        <span className="text-sm text-mist tabular-nums">{formatPKR(total)}</span>
      </div>
      {rows.length ? (
        <ul className="mt-4 flex flex-col gap-3.5">
          {rows.map((r) => {
            const pct = total ? (r.amount / total) * 100 : 0
            return (
              <li key={r.categoryId} data-testid="category-share">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <span aria-hidden className="size-2.5 shrink-0 rounded-sm" style={{ background: r.color }} />
                    <span className="truncate text-ice">{r.name}</span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    <span className="text-bone">{formatPKR(r.amount)}</span>
                    <span className="ml-2 inline-block w-10 text-right text-[12px] text-mist">{pct < 1 && pct > 0 ? '<1' : Math.round(pct)}%</span>
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                  <div className="h-full rounded-full" style={{ width: `${Math.max(pct, 0.5)}%`, background: r.color }} />
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-mist">No expenses in these months.</p>
      )}
    </section>
  )
}

function ProfitChart({ report }: { report: ProfitReport }) {
  const data = report.months.map((m) => ({
    key: m.month,
    label: formatMonthShort(m.month),
    values: [m.revenue, m.netProfit],
    tooltip: (
      <div className="flex flex-col gap-1">
        <span className="font-medium text-bone">{formatMonth(m.month)}</span>
        <span className="flex items-center justify-between gap-4 text-ice">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-sm" style={{ background: SERIES.revenue }} /> Revenue
          </span>
          <span className="tabular-nums">{formatPKR(m.revenue)}</span>
        </span>
        <span className="flex items-center justify-between gap-4 text-ice">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-sm" style={{ background: SERIES.profit }} /> Net profit
          </span>
          <span className={clsx('tabular-nums', m.netProfit < 0 && 'text-plasma')}>{formatPKR(m.netProfit)}</span>
        </span>
      </div>
    ),
  }))
  const first = report.months[0]
  const last = report.months[report.months.length - 1]
  return (
    <section aria-labelledby="pl-chart" className="rounded-2xl border border-white/[0.08] bg-graphite p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="pl-chart" className="text-base font-semibold">
          Revenue and net profit
        </h2>
        <Legend
          items={[
            { label: 'Revenue', color: SERIES.revenue },
            { label: 'Net profit', color: SERIES.profit },
          ]}
        />
      </div>
      <BarChart
        data={data}
        colors={[SERIES.revenue, SERIES.profit]}
        height={260}
        label={`Revenue and net profit per month${first && last ? `, ${formatMonthShortYear(first.month)} to ${formatMonthShortYear(last.month)}` : ''}. The table below has every number.`}
      />
    </section>
  )
}

export function ProfitPage() {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'reports.profit') : false
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const current = karachiMonth()
  const raw = params.get('to') ?? ''
  const to = MONTH.test(raw) && raw <= current ? raw : current
  const report = useProfitReport(to, allowed)
  const exporter = useExportProfit()

  if (!me) return null
  if (!allowed || (isApiError(report.error) && report.error.status === 403)) return <ForbiddenView />

  const setTo = (month: string) => {
    const next = new URLSearchParams(params.toString())
    if (!month || month === current) next.delete('to')
    else next.set('to', month)
    const qs = next.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }
  const from = addMonths(to, -(REPORT_MONTHS - 1))
  const data = report.data
  const t = data?.totals
  const margin = t && t.revenue ? Math.round((t.netProfit / t.revenue) * 100) : null

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <PageHeader
        eyebrow="Money"
        title="Profit & loss"
        description={`${formatMonth(from)} – ${formatMonth(to)}. Orders count in the month they were delivered; refunds in the month they were paid.`}
        actions={
          <Button
            variant="secondary"
            icon={<Download aria-hidden className="size-4" />}
            loading={exporter.isPending}
            onClick={() => exporter.mutate(to)}
          >
            Download CSV
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" aria-label="Previous month" icon={<ChevronLeft aria-hidden className="size-4" />} onClick={() => setTo(addMonths(to, -1))} />
        <div className="relative">
          <label htmlFor="report-to" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[12px] text-mist">
            Up to
          </label>
          <input
            id="report-to"
            type="month"
            value={to}
            max={current}
            onChange={(e) => {
              const v = e.target.value
              if (MONTH.test(v)) setTo(v > current ? current : v)
            }}
            className="h-10 rounded-lg border border-white/10 bg-graphite pr-2 pl-14 text-sm text-bone [color-scheme:dark] outline-none hover:border-white/20 focus-visible:border-ember/70 focus-visible:shadow-[0_0_0_3px_rgba(255,122,26,0.18)]"
          />
        </div>
        <Button
          variant="secondary"
          size="sm"
          aria-label="Next month"
          icon={<ChevronRight aria-hidden className="size-4" />}
          disabled={to >= current}
          onClick={() => setTo(addMonths(to, 1))}
        />
        {to !== current ? (
          <Button variant="ghost" size="sm" onClick={() => setTo(current)}>
            This month
          </Button>
        ) : null}
        {report.isFetching && data ? <span className="text-[12px] text-mist">Updating…</span> : null}
      </div>

      {exporter.error ? <Alert>{exporter.error.message}</Alert> : null}
      {report.isError && !data ? <ListError message={report.error.message} onRetry={() => void report.refetch()} /> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard label="Revenue" value={t ? formatPKR(t.revenue) : '—'} hint={t ? `${t.deliveredOrders} delivered orders` : undefined} icon={<TrendingUp className="size-4" />} loading={!data && report.isPending} />
        <SummaryCard label="Gross profit" value={t ? formatPKR(t.grossProfit) : '—'} hint={t ? `after ${formatPKR(t.costOfGoods)} cost of goods` : undefined} icon={<Wallet className="size-4" />} loading={!data && report.isPending} />
        <SummaryCard label="Expenses" value={t ? formatPKR(t.expenses) : '—'} hint="rent, salaries, bills…" icon={<Receipt className="size-4" />} loading={!data && report.isPending} />
        <SummaryCard
          label="Net profit"
          value={t ? <span data-testid="net-profit" className={clsx(t.netProfit < 0 && 'text-plasma')}>{formatPKR(t.netProfit)}</span> : '—'}
          hint={margin != null ? `${margin}% of revenue` : undefined}
          tone={t && t.netProfit < 0 ? 'danger' : 'neutral'}
          icon={<PiggyBank className="size-4" />}
          loading={!data && report.isPending}
        />
      </div>

      {data ? (
        <>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <ProfitChart report={data} />
            <ExpenseBreakdown report={data} />
          </div>
          <ProfitTable report={data} />
        </>
      ) : report.isPending ? (
        <div aria-hidden className="h-72 animate-shimmer rounded-2xl bg-white/[0.04]" />
      ) : null}
    </div>
  )
}
