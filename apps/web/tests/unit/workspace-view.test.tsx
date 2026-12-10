import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ViewButton, WorkspaceView } from '../../src/widgets/ticket-workspace/workspace-view';

it('moves focus into the newly selected view when its active control disappears', async () => {
  render(<WorkspaceView>
    <ViewButton view="ticket">Заявка</ViewButton>
    <div className="conversation" tabIndex={-1}><button>Ответить</button></div>
    <section className="ticket-details" tabIndex={-1}>
      <ViewButton view="chat">Вернуться в диалог</ViewButton>
    </section>
  </WorkspaceView>);

  fireEvent.click(screen.getByRole('button', { name: 'Заявка' }));
  fireEvent.click(screen.getByRole('button', { name: 'Вернуться в диалог' }));
  await waitFor(() => expect(document.activeElement).toBe(document.querySelector('.conversation')));
});
