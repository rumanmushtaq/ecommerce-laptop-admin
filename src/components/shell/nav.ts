import { can, type Permission, type Role } from '@/shared'
import {
  Boxes,
  ChartLine,
  Contact,
  FileText,
  FolderTree,
  Factory,
  ClipboardList,
  Tags,
  LayoutDashboard,
  Package,
  Receipt,
  Undo2,
  ShoppingBag,
  TicketPercent,
  Users,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  label: string
  href: string
  icon: LucideIcon
  /** Who may see it. No permission = every signed-in role (the overview). */
  permission?: Permission
  /** Build phase (spec §9). Only phase <= CURRENT_PHASE items are links; later ones show as "Soon". */
  phase: number
  section: 'Main' | 'Catalog' | 'Sales' | 'Money' | 'Store'
  description: string
}

export const CURRENT_PHASE = 5

export const NAV: NavItem[] = [
  { label: 'Overview', href: '/', icon: LayoutDashboard, phase: 1, section: 'Main', description: 'Your start page' },
  {
    label: 'Products',
    href: '/products',
    icon: Package,
    permission: 'catalog.view',
    phase: 2,
    section: 'Catalog',
    description: 'Laptops, PCs and displays with variants and photos',
  },
  {
    label: 'Categories',
    href: '/categories',
    icon: FolderTree,
    permission: 'catalog.view',
    phase: 2,
    section: 'Catalog',
    description: 'Category tree with images, subcategories and specs',
  },
  {
    label: 'Brands',
    href: '/brands',
    icon: Tags,
    permission: 'catalog.view',
    phase: 2,
    section: 'Catalog',
    description: 'Makers and their logos',
  },
  {
    label: 'Inventory',
    href: '/inventory',
    icon: Boxes,
    permission: 'catalog.view',
    phase: 2,
    section: 'Catalog',
    description: 'Stock levels, adjustments and movement history',
  },
  {
    label: 'Suppliers',
    href: '/suppliers',
    icon: Factory,
    permission: 'purchasing.manage',
    phase: 2,
    section: 'Catalog',
    description: 'Who you buy stock from',
  },
  {
    label: 'Purchase orders',
    href: '/purchase-orders',
    icon: ClipboardList,
    permission: 'purchasing.manage',
    phase: 2,
    section: 'Catalog',
    description: 'Order stock and receive it into inventory',
  },
  {
    label: 'Orders',
    href: '/orders',
    icon: ShoppingBag,
    permission: 'orders.view',
    phase: 4,
    section: 'Sales',
    description: 'Order timeline, status changes and invoices',
  },
  {
    label: 'Returns',
    href: '/returns',
    icon: Undo2,
    permission: 'orders.view',
    phase: 4,
    section: 'Sales',
    description: 'Approve, receive and refund returns',
  },
  {
    label: 'Customers',
    href: '/customers',
    icon: Contact,
    permission: 'customers.view',
    phase: 4,
    section: 'Sales',
    description: 'Customers, their orders and total spent',
  },
  {
    label: 'Discounts',
    href: '/discounts',
    icon: TicketPercent,
    permission: 'discounts.edit',
    phase: 5,
    section: 'Sales',
    description: 'Promo codes for checkout',
  },
  {
    label: 'Expenses',
    href: '/expenses',
    icon: Receipt,
    permission: 'expenses.view',
    phase: 5,
    section: 'Money',
    description: 'Expenses, receipts and recurring costs',
  },
  {
    label: 'Reports',
    href: '/reports',
    icon: ChartLine,
    permission: 'reports.profit',
    phase: 5,
    section: 'Money',
    description: 'Revenue, top sellers and profit by month',
  },
  {
    label: 'Content',
    href: '/content',
    icon: FileText,
    permission: 'content.edit',
    phase: 5,
    section: 'Store',
    description: 'Slider, hero text, announcement bar and testimonials',
  },
  {
    label: 'Team',
    href: '/team',
    icon: Users,
    permission: 'team.manage',
    phase: 1,
    section: 'Store',
    description: 'Add staff, set roles and disable accounts',
  },
]

export const isLive = (item: NavItem) => item.phase <= CURRENT_PHASE

/** The nav items a role may see, in display order. */
export function navFor(role: Role): NavItem[] {
  return NAV.filter((item) => !item.permission || can(role, item.permission))
}

/** Groups items by section, keeping the section order of NAV. */
export function groupNav(items: NavItem[]) {
  const groups = new Map<NavItem['section'], NavItem[]>()
  for (const item of items) groups.set(item.section, [...(groups.get(item.section) ?? []), item])
  return [...groups.entries()].map(([section, list]) => ({ section, items: list }))
}

export function isActive(item: NavItem, pathname: string) {
  return item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(`${item.href}/`)
}
