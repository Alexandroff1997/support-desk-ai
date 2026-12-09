'use client';

import { useState } from 'react';
import { z } from 'zod';
import { logoutPath } from '../../../entities/session/api/endpoints';
import { ApiError } from '../../../shared/api/api-error';
import { browserClient } from '../../../shared/api/browser-client';
import { Button } from '../../../shared/ui/button';

export function SignOutButton() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setFailed(false);
    setPending(true);
    try {
      await browserClient(logoutPath, z.undefined(), { method: 'POST', notifyOnUnauthorized: false });
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        setFailed(true);
        setPending(false);
        return;
      }
    }

    window.location.replace('/login');
  }

  return (
    <div className="grid justify-items-start gap-2">
      <Button variant="secondary" onClick={signOut} disabled={pending}>{pending ? 'Выходим…' : 'Выйти'}</Button>
      {failed && <p role="alert" className="text-sm text-error">Не удалось выйти. Попробуйте ещё раз.</p>}
    </div>
  );
}
