import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { fieldErrors, loginSchema, registerSchema } from '@/features/checkout/schemas';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useApiMode } from '@/lib/queries';
import { useLogin, useRegister } from './auth';

export function AuthForm({ intro }: { intro?: string }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const login = useLogin();
  const register = useRegister();
  const apiMode = useApiMode();
  const mutation = mode === 'login' ? login : register;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = (mode === 'login' ? loginSchema : registerSchema).safeParse({ email, password });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    mutation.mutate(parsed.data);
  };

  return (
    <div className="border border-line bg-surface">
      <div className="grid grid-cols-2 border-b border-line" role="tablist">
        {(['login', 'register'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => {
              setMode(m);
              setErrors({});
              login.reset();
              register.reset();
            }}
            className={cn('h-12 text-sm font-semibold', mode === m ? 'bg-surface shadow-[inset_0_-2px_0_#111]' : 'bg-paper text-muted hover:text-ink')}
          >
            {m === 'login' ? 'Sign in' : 'Create account'}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-4 p-6" noValidate>
        {intro ? <p className="text-sm text-muted">{intro}</p> : null}
        <TextField label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <TextField
          label="Password"
          type="password"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
          hint={mode === 'register' ? '8+ characters with a letter and a number.' : undefined}
        />
        {mutation.isError ? (
          <p className="text-sm text-accent" role="alert">
            {errorMessage(mutation.error)}
          </p>
        ) : null}
        <Button type="submit" size="lg" block loading={mutation.isPending}>
          {mode === 'login' ? 'Sign in' : 'Create account'}
        </Button>
        {apiMode.data?.kind === 'mock' ? <p className="text-center font-mono text-[11px] text-subtle">Demo mode: any new email signs you in.</p> : null}
      </form>
    </div>
  );
}
