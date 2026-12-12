import Link from 'next/link';
import { Icon } from './icon';

export function AppBrand({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="app-brand">
      <Icon name="orbit" />
      <span>Support Desk AI</span>
    </Link>
  );
}
