import Link from 'next/link';
import { requireSession } from '../../../../entities/session/api/get-me.server';
import { CreateTicketForm } from '../../../../features/create-ticket/ui/create-ticket-form';
import { Icon } from '../../../../shared/ui/icon';
import styles from './new-ticket.module.css';

export default async function NewTicketPage() {
  const user = await requireSession('customer', '/tickets/new');

  return (
    <div className={styles.page}>
      <div className={styles.heading}>
        <h1>Новая заявка</h1>
        <Link href="/tickets" className={styles.back} aria-label="Мои заявки"><Icon name="close" className="size-5" /></Link>
      </div>
      <CreateTicketForm userId={user.id} />
    </div>
  );
}
