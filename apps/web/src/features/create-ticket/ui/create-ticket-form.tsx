'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { createTicketRequestSchema, ticketDescriptionMaxLength, ticketSubjectMaxLength, type CreateTicketRequest } from '@support-desk/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { type FormEvent, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { isUncertainMutation } from '../../../shared/api/api-error';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { ticketKeys } from '../../../entities/ticket/model/ticket-keys';
import { categoryLabel } from '../../../entities/ticket/model/category-label';
import { createTicket, listCategories, listOrders } from '../../../entities/ticket/api/tickets';
import styles from './create-ticket-form.module.css';

const orderDateFormatter = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short' });
const selectClassName = 'h-(--support-control-height) w-full rounded-(--support-control-radius) bg-panel px-4 py-2 text-foreground disabled:cursor-not-allowed disabled:bg-panel';

function validationMessage(path: PropertyKey | undefined, code: string) {
  if (path === 'subject') {
    if (code === 'too_small') return 'Укажите тему заявки.';
    if (code === 'too_big') return `Максимальная длина темы — ${ticketSubjectMaxLength} символов.`;
    return 'Проверьте тему заявки.';
  }
  if (path === 'description') {
    if (code === 'too_small') return 'Опишите проблему.';
    if (code === 'too_big') return `Максимальная длина описания — ${ticketDescriptionMaxLength} символов.`;
    return 'Проверьте описание заявки.';
  }
  if (path === 'categoryId') return 'Выберите категорию из списка.';
  if (path === 'orderNumber') return 'Выберите заказ из списка.';
  return undefined;
}

export function CreateTicketForm({ userId }: { userId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const creationIntent = useRef<{ fingerprint: string; id: string } | null>(null);
  const categoriesQuery = useQuery({
    queryKey: ticketKeys.categories,
    queryFn: ({ signal }) => listCategories(signal),
  });
  const ordersQuery = useQuery({
    queryKey: ticketKeys.orders(userId),
    queryFn: ({ signal }) => listOrders(signal),
  });
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateTicketRequest>({
    resolver: zodResolver(createTicketRequestSchema, {
      error: (issue) => validationMessage(issue.path?.[0], issue.code),
    }),
    defaultValues: { subject: '', description: '', categoryId: undefined },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    void handleSubmit(async (request) => {
      setSubmitError(null);
      const fingerprint = JSON.stringify(request);
      if (creationIntent.current?.fingerprint !== fingerprint) {
        creationIntent.current = { fingerprint, id: crypto.randomUUID() };
      }
      try {
        const ticket = await createTicket({
          ...request,
          clientRequestId: creationIntent.current.id,
        });
        await queryClient.invalidateQueries({ queryKey: ticketKeys.list('mine') });
        router.push(`/tickets/${ticket.id}`);
      } catch (error) {
        if (isUncertainMutation(error)) {
          setSubmitError('Не удалось проверить, создана ли заявка. Повторите отправку с теми же данными.');
        } else {
          creationIntent.current = null;
          setSubmitError('Не удалось создать заявку. Попробуйте ещё раз.');
        }
      }
    })(event);
  };

  return (
    <form className={styles.form} method="post" onSubmit={submit} noValidate aria-busy={isSubmitting}>
      <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="ticket-subject">Тема</label>
        <Input
          id="ticket-subject"
          placeholder="Например, где мой заказ?"
          maxLength={ticketSubjectMaxLength}
          required
          aria-invalid={Boolean(errors.subject)}
          aria-describedby={errors.subject ? 'ticket-subject-error' : undefined}
          {...register('subject')}
        />
        {errors.subject && (
          <p className="text-sm text-error" id="ticket-subject-error">
            {errors.subject.message ?? 'Укажите тему заявки.'}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="ticket-description">Описание</label>
        <textarea
          id="ticket-description"
          placeholder="Расскажите, что случилось"
          className="w-full rounded-(--support-control-radius) bg-panel px-4 py-3 text-foreground placeholder:text-muted disabled:cursor-not-allowed disabled:bg-panel"
          maxLength={ticketDescriptionMaxLength}
          required
          aria-invalid={Boolean(errors.description)}
          aria-describedby={errors.description ? 'ticket-description-error' : undefined}
          {...register('description')}
        />
        {errors.description && (
          <p className="text-sm text-error" id="ticket-description-error">
            {errors.description.message ?? 'Опишите проблему.'}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="ticket-category">Категория (необязательно)</label>
        <select
          id="ticket-category"
          className={selectClassName}
          disabled={categoriesQuery.isPending || categoriesQuery.isError}
          aria-invalid={Boolean(errors.categoryId)}
          aria-describedby={errors.categoryId ? 'ticket-category-error' : undefined}
          {...register('categoryId', { setValueAs: (value: string) => value || undefined })}
        >
          <option value="">Без категории</option>
          {categoriesQuery.data?.items.map((category) => (
            <option key={category.id} value={category.id}>{categoryLabel(category.name)}</option>
          ))}
        </select>
        {categoriesQuery.isPending && <p className="text-sm text-muted" role="status">Загружаем категории…</p>}
        {categoriesQuery.isError && (
          <div className="flex items-center gap-3" role="alert">
            <p className="text-sm text-error">Не удалось загрузить категории.</p>
            <Button type="button" variant="secondary" onClick={() => void categoriesQuery.refetch()}>
              Повторить
            </Button>
          </div>
        )}
        {errors.categoryId && (
          <p className="text-sm text-error" id="ticket-category-error">{errors.categoryId.message}</p>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="ticket-order">Заказ (необязательно)</label>
        <select
          id="ticket-order"
          className={selectClassName}
          disabled={!ordersQuery.data}
          aria-invalid={Boolean(errors.orderNumber)}
          aria-describedby={errors.orderNumber ? 'ticket-order-error' : undefined}
          {...register('orderNumber', { setValueAs: (value: string) => value ? Number(value) : undefined })}
        >
          <option value="">Без привязки</option>
          {ordersQuery.data?.items.map((order) => (
            <option key={order.number} value={order.number}>
              №{order.number} · {orderDateFormatter.format(new Date(order.createdAt))}
            </option>
          ))}
        </select>
        {ordersQuery.isPending && <p className="text-sm text-muted" role="status">Загружаем заказы…</p>}
        {ordersQuery.isError && (
          <div className="flex items-center gap-3" role="alert">
            <p className="text-sm text-error">Не удалось загрузить заказы.</p>
            <Button type="button" variant="secondary" onClick={() => void ordersQuery.refetch()}>
              Повторить
            </Button>
          </div>
        )}
        {errors.orderNumber && (
          <p className="text-sm text-error" id="ticket-order-error">{errors.orderNumber.message}</p>
        )}
      </div>

      <div className="space-y-3">
        {submitError && <p className="text-sm text-error" role="alert">{submitError}</p>}
        {isSubmitting && <p className="text-sm text-muted" role="status">Создаём заявку…</p>}
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Создаём заявку…' : 'Создать заявку'}
        </Button>
      </div>
    </form>
  );
}
