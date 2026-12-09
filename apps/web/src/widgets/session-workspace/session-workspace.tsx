import type { User } from '@support-desk/contracts';
import type { ReactNode } from 'react';
import { SignOutButton } from '../../features/sign-out/ui/sign-out-button';
import { Icon } from '../../shared/ui/icon';

export function SessionWorkspace({ title, user, children }: { title: string; user: User; children: ReactNode }) {
  return (
    <div className="page-frame grid gap-4">
      <h1 className="page-heading">{title}</h1>
      <section aria-label="Аккаунт" className="app-panel flex flex-wrap items-start justify-between gap-4 p-5 sm:p-7">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-panel"><Icon name="user" className="size-6" /></span>
          <div className="min-w-0 wrap-anywhere">
            {user.displayName && <p className="font-semibold">{user.displayName}</p>}
            <p className="text-muted">{user.email}</p>
          </div>
        </div>
        <SignOutButton />
      </section>
      {children}
    </div>
  );
}
