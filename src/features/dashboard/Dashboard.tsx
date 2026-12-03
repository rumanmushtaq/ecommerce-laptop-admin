'use client'

import { DASHBOARD_RANGES, formatPKR, ORDER_STATUSES, type DashboardStats, type OrderStatus } from '@/shared'
import { clsx } from 'clsx'
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  CalendarDays,
  PackageCheck,
  Receipt,
  ShoppingBag,
  TrendingUp,
  Undo2,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import type { ReactNode } from 'react'
import { Thumb } from '@/features/catalog/ui'
import { ListError } from '@/features/inventory/ui'
import { StockLevel } from '@/features/inventory/ui'
import { OrderStatusBadge } from '@/features/orders/ui'
import { timeAgo } from '@/lib/format'
import { formatDayLong, formatDayShort } from '@/lib/karachi'
import { BarChart, SERIES } from '@/features/reports/charts'
import { useDashboard } from '@/features/reports/useReports'

type Range = (typeof DASHBOARD_RANGES)[number]
const DEFAULT_RANGE: Range = 30

function useRange(): [Range, (r: Range) => void] {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const raw = Number(params.get('days'))
  const range = ((DASHBOARD_RANGES as readonly number[]).includes(raw) ? raw : DEFAULT_RANGE) as Range
  const set = (r: Range) => {
    const next = new URLSearchParams(params.toString())
    if (r === DEFAULT_RANGE) next.delete('days')
    else next.set('days', String(r))
    const qs = next.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }
  return [range, set]
}

function RangeSwitch({ value, onChange }: { value: Range; onChange(r: Range): void }) {
  return (
    <div role="radiogroup" aria-label="Date range" className="inline-flex rounded-lg border border-white/10 bg-graphite p-0.5">
      {DASHBOARD_RANGES.map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={value === r}
          onClick={() => onChange(r)}
          className={clsx(
            'h-8 rounded-md px-3 text-[13px] font-medium transition-colors',
            value === r ? 'bg-ember text-ink' : 'text-mist hover:text-bone',
          )}
        >
          {r} days
        </button>
      ))}
    </div>
  )
}

/** % change vs the previous window: green up, red down, "new" when there was nothing before. */
function Change({ current, previous, days }: { current: number; previous: number; days: number }) {
  if (previous === 0) {
    return current > 0 ? (
      <span data-testid="change" data-direction="new" className="text-[12px] font-medium text-emerald-300">
        New vs previous {days} days
      </span>
    ) : (
      <span data-testid="change" data-direction="flat" className="text-[12px] text-mist">
        No change
      </span>
    )
  }
  const pct = ((current - previous) / previous) * 100
  const rounded = Math.abs(pct) < 10 ? Math.round(pct * 10) / 10 : Math.round(pct)
  const dir = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat'
  const Icon = dir === 'down' ? ArrowDownRight : ArrowUpRight
  return (
    <span
      data-testid="change"
      data-direction={dir}
      className={clsx(
        'inline-flex items-center gap-1 text-[12px] font-medium',
        dir === 'up' && 'text-emerald-300',
        dir === 'down' && 'text-plasma',
        dir === 'flat' && 'text-mist',
      )}
    >
      {dir !== 'flat' ? <Icon aria-hidden className="size-3.5" /> : null}
      <span className="tabular-nums">{dir === 'flat' ? '0%' : `${dir === 'up' ? '+' : '−'}${Math.abs(rounded)}%`}</span>
      <span className="font-normal text-mist">vs previous {days} days</span>
    </span>
  )
}

function Stat({
  id,
  label,
  value,
  footer,
  icon: Icon,
  href,
  loading,
}: {
  id: string
  label: string
  value: ReactNode
  footer?: ReactNode
  icon: LucideIcon
  href?: string
  loading?: boolean
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p id={`${id}-label`} className="text-[12px] font-medium tracking-wide text-mist uppercase">
          {label}
        </p>
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg border border-ember/30 bg-ember/10 text-ember">
          <Icon className="size-4" />
        </span>
      </div>
      <p className="mt-2 text-[24px] leading-none font-semibold tracking-tight tabular-nums sm:text-[28px]">
        {loading ? <span className="inline-block h-7 w-24 animate-shimmer rounded-md bg-white/[0.07] align-middle" /> : value}
      </p>
      <div className="mt-2.5 min-h-4">{loading ? null : footer}</div>
    </>
  )
  const cls = 'block min-w-0 rounded-2xl border border-white/[0.08] bg-graphite px-4 py-4 sm:px-5'
  return href ? (
    <Link href={href} data-testid={`stat-${id}`} aria-labelledby={`${id}-label`} className={clsx(cls, 'transition-colors hover:border-ember/40')}>
      {body}
    </Link>
  ) : (
    <section data-testid={`stat-${id}`} aria-labelledby={`${id}-label`} className={cls}>
      {body}
    </section>
  )
}

function Card({ id, title, action, children, className }: { id: string; title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={clsx('min-w-0 rounded-2xl border border-white/[0.08] bg-graphite', className)}>
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}

const SeeAll = ({ href, label }: { href: string; label: string }) => (
  <Link href={href} className="inline-flex items-center gap-1 text-[13px] text-mist hover:text-ember">
    {label} <ArrowRight aria-hidden className="size-3.5" />
  </Link>
)

function SalesChart({ stats }: { stats: DashboardStats }) {
  const days = stats.salesByDay
  const best = days.reduce<(typeof days)[number] | null>((b, d) => (!b || d.revenue > b.revenue ? d : b), null)
  const data = days.map((d) => ({
    key: d.date,
    label: formatDayShort(d.date),
    values: [d.revenue],
    tooltip: (
      <div className="flex flex-col gap-0.5">
        <span className="font-medium text-bone">{formatDayLong(d.date)}</span>
        <span className="text-ice tabular-nums">{formatPKR(d.revenue)}</span>
        <span className="text-mist tabular-nums">
          {d.orders} {d.orders === 1 ? 'order' : 'orders'}
        </span>
      </div>
    ),
  }))
  return (
    <Card
      id="sales-by-day"
      title="Sales by day"
      className="lg:col-span-2"
      action={
        best && best.revenue > 0 ? (
          <span className="text-[12.5px] text-mist">
            Best day <span className="text-ice">{formatDayShort(best.date)}</span> ·{' '}
            <span className="text-ice tabular-nums">{formatPKR(best.revenue)}</span>
          </span>
        ) : null
      }
    >
      <div className="px-3 pt-4 pb-3 sm:px-4">
        {days.some((d) => d.revenue > 0) ? (
          <BarChart
            data={data}
            colors={[SERIES.revenue]}
            height={240}
            maxLabels={stats.rangeDays > 30 ? 9 : 8}
            label={`Revenue per day over the last ${stats.rangeDays} days, ${formatPKR(stats.revenue)} in total.`}
          />
        ) : (
          <div className="grid h-60 place-items-center text-center">
            <div>
              <TrendingUp aria-hidden className="mx-auto size-7 text-mist" />
              <p className="mt-3 text-sm font-medium">No sales in the last {stats.rangeDays} days</p>
              <p className="mt-1 text-[13px] text-mist">Orders from the store show up here day by day.</p>
            </div>
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>Sales by day</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Revenue</th>
            <th scope="col">Orders</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.date}>
              <th scope="row">{formatDayLong(d.date)}</th>
              <td>{formatPKR(d.revenue)}</td>
              <td>{d.orders}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

function TopProducts({ stats }: { stats: DashboardStats }) {
  const max = Math.max(1, ...stats.topProducts.map((p) => p.units))
  return (
    <Card id="top-products" title="Top products">
      {stats.topProducts.length ? (
        <ol className="divide-y divide-white/[0.05]">
          {stats.topProducts.map((p, i) => (
            <li key={p.productId} data-testid="top-product">
              <Link href={`/products/${encodeURIComponent(p.productId)}`} className="flex items-center gap-3 px-5 py-3 hover:bg-white/[0.025]">
                <span className="w-4 text-[12px] text-mist tabular-nums">{i + 1}</span>
                <Thumb url={p.image} alt="" size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-bone">{p.name}</span>
                  <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/[0.06]">
                    <span className="block h-full rounded-full bg-ember/70" style={{ width: `${(p.units / max) * 100}%` }} />
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-sm font-medium text-bone tabular-nums">{p.units} sold</span>
                  <span className="block text-[12px] text-mist tabular-nums">{formatPKR(p.revenue)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <p className="px-5 py-8 text-center text-sm text-mist">Nothing sold in this range yet.</p>
      )}
    </Card>
  )
}

function RecentOrders({ stats }: { stats: DashboardStats }) {
  return (
    <Card id="recent-orders" title="Recent orders" className="lg:col-span-2" action={<SeeAll href="/orders" label="All orders" />}>
      {stats.recentOrders.length ? (
        <ul className="divide-y divide-white/[0.05]">
          {stats.recentOrders.map((o) => (
            <li key={o.id}>
              <Link
                href={`/orders/${encodeURIComponent(o.id)}`}
                aria-label={`Order ${o.number}, ${o.customerName}`}
                className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-white/[0.025] sm:grid-cols-[110px_1fr_auto_150px]"
              >
                <span className="font-mono text-[13px] font-medium text-bone">{o.number}</span>
                <span className="min-w-0 truncate text-sm text-ice sm:order-none">
                  {o.customerName} <span className="text-[12px] text-mist">· {timeAgo(o.createdAt)}</span>
                </span>
                <span className="text-sm font-medium text-bone tabular-nums sm:text-right">{formatPKR(o.total)}</span>
                <span className="sm:text-right">
                  {(ORDER_STATUSES as readonly string[]).includes(o.status) ? (
                    <OrderStatusBadge status={o.status as OrderStatus} />
                  ) : (
                    <span className="text-[12px] text-mist">{o.status}</span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-8 text-center text-sm text-mist">No orders yet.</p>
      )}
    </Card>
  )
}

function LowStock({ stats }: { stats: DashboardStats }) {
  return (
    <Card id="low-stock" title="Low stock" action={<SeeAll href="/inventory?low=1" label="Inventory" />}>
      {stats.lowStock.length ? (
        <ul className="divide-y divide-white/[0.05]">
          {stats.lowStock.map((v) => (
            <li key={v.variantId} data-testid="low-stock-item">
              <Link
                href={`/inventory?q=${encodeURIComponent(v.sku)}`}
                className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-white/[0.025]"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm text-bone">{v.productName}</span>
                  <span className="block truncate text-[12px] text-mist">
                    {v.variantName} · <span className="font-mono">{v.sku}</span>
                  </span>
                </span>
                <StockLevel stock={v.stock} lowStockAt={v.lowStockAt} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center px-5 py-8 text-center">
          <PackageCheck aria-hidden className="size-6 text-emerald-300" />
          <p className="mt-2 text-sm text-ice">Everything is well stocked.</p>
        </div>
      )}
    </Card>
  )
}

/** Overview dashboard for roles with dashboard.view (GET /reports/dashboard). */
export function Dashboard() {
  const [range, setRange] = useRange()
  const query = useDashboard(range)
  const stats = query.data
  const loading = !stats
  const days = stats?.rangeDays ?? range

  return (
    <div className="flex flex-col gap-5" aria-busy={query.isFetching || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-ice">
          Last {range} days
          {query.isFetching && stats ? <span className="ml-2 text-[12px] font-normal text-mist">Updating…</span> : null}
        </h2>
        <RangeSwitch value={range} onChange={setRange} />
      </div>

      {query.isError && !stats ? <ListError message={query.error.message} onRetry={() => void query.refetch()} /> : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          id="revenue"
          label="Revenue"
          icon={TrendingUp}
          loading={loading}
          value={stats ? formatPKR(stats.revenue) : null}
          footer={stats ? <Change current={stats.revenue} previous={stats.previousRevenue} days={days} /> : null}
        />
        <Stat
          id="orders"
          label="Orders"
          icon={ShoppingBag}
          href="/orders"
          loading={loading}
          value={stats?.orderCount}
          footer={stats ? <Change current={stats.orderCount} previous={stats.previousOrderCount} days={days} /> : null}
        />
        <Stat
          id="aov"
          label="Average order"
          icon={Wallet}
          loading={loading}
          value={stats ? formatPKR(stats.averageOrderValue) : null}
          footer={<span className="text-[12px] text-mist">Cancelled orders left out</span>}
        />
        <Stat
          id="today"
          label="Today"
          icon={CalendarDays}
          loading={loading}
          value={stats ? formatPKR(stats.revenueToday) : null}
          footer={
            stats ? (
              <span className="text-[12px] text-mist">
                {stats.ordersToday} {stats.ordersToday === 1 ? 'order' : 'orders'} so far
              </span>
            ) : null
          }
        />
        <Stat
          id="to-ship"
          label="To ship"
          icon={Boxes}
          href="/orders?status=PENDING"
          loading={loading}
          value={stats?.toShip}
          footer={<span className="text-[12px] text-mist">Pending, confirmed or packed</span>}
        />
        <Stat
          id="returns"
          label="Open returns"
          icon={Undo2}
          href="/returns"
          loading={loading}
          value={stats?.openReturns}
          footer={<span className="text-[12px] text-mist">Waiting for a decision or refund</span>}
        />
        {stats?.grossProfit !== undefined ? (
          <Stat
            id="gross-profit"
            label="Gross profit"
            icon={TrendingUp}
            href="/reports"
            value={<span className={clsx(stats.grossProfit < 0 && 'text-plasma')}>{formatPKR(stats.grossProfit)}</span>}
            footer={
              <span className="text-[12px] text-mist">
                {stats.revenue ? `${Math.round((stats.grossProfit / stats.revenue) * 100)}% margin after cost of goods` : 'After cost of goods'}
              </span>
            }
          />
        ) : null}
        {stats?.expenses !== undefined ? (
          <Stat
            id="expenses"
            label="Expenses"
            icon={Receipt}
            href="/expenses"
            value={formatPKR(stats.expenses)}
            footer={<span className="text-[12px] text-mist">Dated in the last {days} days</span>}
          />
        ) : null}
      </div>

      {stats ? (
        <>
          <div className="grid gap-5 lg:grid-cols-3">
            <SalesChart stats={stats} />
            <TopProducts stats={stats} />
          </div>
          <div className="grid gap-5 lg:grid-cols-3">
            <RecentOrders stats={stats} />
            <LowStock stats={stats} />
          </div>
        </>
      ) : query.isPending ? (
        <div aria-hidden className="h-72 animate-shimmer rounded-2xl bg-white/[0.04]" />
      ) : null}
    </div>
  )
}
