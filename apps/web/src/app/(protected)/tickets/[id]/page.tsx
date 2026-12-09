import { messageHistoryResponseSchema, sessionCookieName, ticketParamsSchema, ticketSchema } from '@support-desk/contracts';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { requireSession } from '../../../../entities/session/api/get-me.server';
import { ticketMessagesPath, ticketPath } from '../../../../entities/ticket/api/tickets';
import { parseTheme, themeCookieName } from '../../../../features/theme/model/theme-cookie';
import { ApiError } from '../../../../shared/api/api-error';
import { serverClient } from '../../../../shared/api/server-client';
import { LiveTicketWorkspace } from '../../../../widgets/ticket-workspace/live-ticket-workspace';

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSession();
  const { id } = await params;
  if (!ticketParamsSchema.safeParse({ ticketId: id }).success) notFound();
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (!token) redirect('/login');

  const [ticket, history] = await Promise.all([
    serverClient(ticketPath(id), ticketSchema, token),
    serverClient(ticketMessagesPath(id), messageHistoryResponseSchema, token),
  ]).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    if (error instanceof ApiError && error.status === 401) redirect('/login?reason=expired');
    throw error;
  });

  const theme = parseTheme(cookieStore.get(themeCookieName)?.value);
  return <LiveTicketWorkspace key={id} initialTicket={ticket} initialHistory={history} user={user} theme={theme} />;
}
