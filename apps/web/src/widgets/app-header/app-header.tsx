import Link from 'next/link';

export function AppHeader() {
  return (
    <header className="border-b border-border bg-surface">
      <div className="content-container flex min-h-16 items-center">
        <Link href="/" className="inline-flex min-h-11 items-center gap-3 rounded-lg font-semibold tracking-tight">
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-action text-on-action">
            <span className="relative h-3.5 w-4.5 rounded-sm border-2 border-current after:absolute after:-bottom-1.5 after:left-0 after:size-1.5 after:rounded-bl-sm after:border-current after:border-b-2 after:border-l-2 after:bg-action" />
          </span>
          Support Desk
        </Link>
      </div>
    </header>
  );
}
