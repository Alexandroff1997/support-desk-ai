import Link from 'next/link';
import { requireSession } from '../../../../entities/session/api/get-me.server';
import { CreateTicketForm } from '../../../../features/create-ticket/ui/create-ticket-form';
import { Icon } from '../../../../shared/ui/icon';

export default async function NewTicketPage() {
  const user = await requireSession('customer', '/tickets/new');

  return (
    <div className="page-frame grid max-w-2xl gap-4">
      <Link href="/tickets" className="app-action w-fit gap-2 bg-panel text-action hover:bg-selection">
        <Icon name="arrowLeft" className="size-5" /> Мои заявки
      </Link>
      <h1 className="page-heading">Новая заявка</h1>
      <CreateTicketForm userId={user.id} />
    </div>
  );
}
