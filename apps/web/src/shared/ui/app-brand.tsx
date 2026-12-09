import Link from 'next/link';
import { Icon } from './icon';

export function AppBrand() {
  return (
    <Link href="/" className="app-brand">
      <Icon name="orbit" />
      <span>Support Desk</span>
    </Link>
  );
}
