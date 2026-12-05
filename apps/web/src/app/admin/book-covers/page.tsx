import { redirect } from 'next/navigation';

export default function LegacyAdminBookCoversRedirect() {
  redirect('/admin/catalog/covers');
}
