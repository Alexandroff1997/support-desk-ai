import Link from 'next/link';
import type { Theme } from '../../features/theme/model/theme-cookie';
import { ThemePicker } from '../../features/theme/ui/theme-picker';

export function AppHeader({ theme }: { theme: Theme }) {
  return (
    <header className="border-b border-border bg-surface pt-[env(safe-area-inset-top)]">
      <div className="content-container flex min-h-16 flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-lg font-semibold tracking-tight sm:gap-3">
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-action text-on-action">
            <span className="relative h-3.5 w-4.5 rounded-sm border-2 border-current after:absolute after:-bottom-1.5 after:left-0 after:size-1.5 after:rounded-bl-sm after:border-current after:border-b-2 after:border-l-2 after:bg-action" />
          </span>
          Support Desk
        </Link>
        <ThemePicker initialTheme={theme} />
      </div>
    </header>
  );
}
