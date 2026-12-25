'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { signIn } from './actions';

export function SignInForm({ returnPath }: { returnPath: string | null }) {
  const [state, action, pending] = useActionState(signIn, { error: null, email: '' });
  const errorProps = state.error
    ? { 'aria-invalid': true, 'aria-describedby': 'sign-in-error' }
    : {};
  return (
    <form action={action} className="space-y-4">
      {returnPath ? <input type="hidden" name="next" value={returnPath} /> : null}
      <div className="space-y-1.5">
        <Label htmlFor="email">Email address</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          defaultValue={state.email}
          required
          {...errorProps}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          {...errorProps}
        />
      </div>
      <p id="sign-in-error" role="alert" className="text-sm text-destructive empty:hidden">
        {state.error}
      </p>
      <Button type="submit" disabled={pending} className="h-11 w-full">
        {pending ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}
