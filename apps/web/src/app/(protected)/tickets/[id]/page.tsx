import { messageHistoryResponseSchema, sessionCookieName, ticketParamsSchema, ticketSchema } from '@support-desk/contracts';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requireSession } from '../../../../entities/session/api/get-me.server';
import { ticketMessagesPath, ticketPath } from '../../../../entities/ticket/api/endpoints';
import { ApiError } from '../../../../shared/api/api-error';
import { serverClient } from '../../../../shared/api/server-client';
import { EmptyState } from '../../../../shared/ui/empty-state';
import { LiveTicketWorkspace } from '../../../../widgets/ticket-workspace/live-ticket-workspace';

export default async function TicketPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!ticketParamsSchema.safeParse({ ticketId: id }).success) notFound();
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(await searchParams)) {
    for (const item of typeof value === 'string' ? [value] : value ?? []) search.append(name, item);
  }
  const returnTo = `/tickets/${id}${search.size ? `?${search}` : ''}`;
  const user = await requireSession(undefined, returnTo);
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (!token) redirect(`/login?returnTo=${encodeURIComponent(returnTo)}`);

  const result = await Promise.all([
    serverClient(ticketPath(id), ticketSchema, token),
    serverClient(ticketMessagesPath(id), messageHistoryResponseSchema, token),
  ]).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    if (error instanceof ApiError && error.status === 403) return null;
    if (error instanceof ApiError && error.status === 401) redirect(`/login?reason=expired&returnTo=${encodeURIComponent(returnTo)}`);
    throw error;
  });

  if (!result) {
    return (
      <div className="page-frame max-w-xl">
        <EmptyState heading="h1" title="Недостаточно прав" description="У вас нет доступа к этой переписке."
          action={<Link className="app-action bg-action text-on-action hover:bg-action-hover"
            href={user.role === 'agent' ? '/desk' : '/tickets'}>К списку заявок</Link>} />
      </div>
    );
  }
  const [ticket, history] = result;
  return <LiveTicketWorkspace key={id} initialTicket={ticket} initialHistory={history} user={user} />;
}
