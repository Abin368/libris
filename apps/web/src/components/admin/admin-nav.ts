import {
  BookImage,
  LayoutDashboard,
  Shield,
  type LucideIcon,
} from 'lucide-react';

export interface AdminNavItem {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  {
    href: '/admin',
    label: 'Overview',
    description: 'Admin portal home',
    icon: LayoutDashboard,
  },
  {
    href: '/admin/catalog/covers',
    label: 'Cover catalog',
    description: 'Review cover reports and overrides',
    icon: BookImage,
  },
  {
    href: '/admin/admins',
    label: 'Administrators',
    description: 'Create and list administrators',
    icon: Shield,
  },
];

export function isAdminNavActive(pathname: string, href: string): boolean {
  if (href === '/admin') {
    return pathname === '/admin';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
