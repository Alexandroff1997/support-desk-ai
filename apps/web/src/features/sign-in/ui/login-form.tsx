'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { loginRequestSchema, type LoginRequest, type User } from '@support-desk/contracts';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ApiError } from '../../../shared/api/api-error';
import { Button } from '../../../shared/ui/button';
import { Input } from '../../../shared/ui/input';
import { signIn } from '../api/sign-in';

type LoginFormProps = {
  onSignedIn: (user: User) => void;
};

export function LoginForm({ onSignedIn }: LoginFormProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginRequest>({
    resolver: zodResolver(loginRequestSchema, {
      error: (issue) => {
        if (issue.path?.[0] === 'email') {
          return issue.code === 'too_big'
            ? 'Адрес электронной почты слишком длинный.'
            : 'Введите корректный адрес электронной почты.';
        }
        if (issue.path?.[0] === 'password') {
          return issue.code === 'too_small'
            ? 'Введите пароль.'
            : 'Пароль не должен превышать 128 символов.';
        }
        return undefined;
      },
    }),
    defaultValues: { email: '', password: '' },
  });

  const submit = handleSubmit(async (credentials) => {
    setSubmitError(null);
    try {
      const user = await signIn(credentials);
      onSignedIn(user);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'INVALID_CREDENTIALS') {
        setSubmitError('Неверная почта или пароль.');
      } else if (
        error instanceof ApiError &&
        (error.status === 429 || error.code === 'RATE_LIMITED')
      ) {
        setSubmitError('Слишком много попыток. Попробуйте позже.');
      } else if (error instanceof ApiError && (error.status === 0 || error.status >= 500)) {
        setSubmitError('Сервис временно недоступен. Попробуйте позже.');
      } else {
        setSubmitError('Не удалось выполнить вход. Попробуйте ещё раз.');
      }
    }
  });

  return (
    <form
      className="space-y-5"
      method="post"
      onSubmit={submit}
      noValidate
      aria-busy={isSubmitting}
    >
      <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="login-email">
          Электронная почта
        </label>
        <Input
          id="login-email"
          type="email"
          autoComplete="username"
          inputMode="email"
          spellCheck={false}
          required
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? 'login-email-error' : undefined}
          {...register('email')}
        />
        {errors.email && (
          <p className="text-sm text-error" id="login-email-error">
            {errors.email.message ?? 'Введите корректный адрес электронной почты.'}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium" htmlFor="login-password">
          Пароль
        </label>
        <Input
          id="login-password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={Boolean(errors.password)}
          aria-describedby={errors.password ? 'login-password-error' : undefined}
          {...register('password')}
        />
        {errors.password && (
          <p className="text-sm text-error" id="login-password-error">
            {errors.password.message ?? 'Введите пароль.'}
          </p>
        )}
      </div>

      <div className="space-y-3">
        {submitError && <p className="text-sm text-error" role="alert">{submitError}</p>}
        {isSubmitting && <p className="text-sm text-muted" role="status">Выполняется вход…</p>}
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          Войти
        </Button>
      </div>
    </form>
  );
}
