'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthSplitLayout } from '../../components/AuthSplitLayout';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../context/AuthContext';
import { ApiClientError } from '../../lib/apiClient';

export default function LoginPage() {
  const { user, login } = useAuth();
  const router = useRouter();
  const { pushToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      router.replace('/dashboard');
    }
  }, [user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      pushToast('Signed in to FlowPilot', 'success');
      router.push('/dashboard');
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Unable to sign in';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout
      title="Welcome back"
      subtitle="Sign in to manage your websites, audit reports, and subscription."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Email address"
          type="email"
          required
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <Input
          label="Password"
          type="password"
          required
          autoComplete="current-password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        {error && (
          <p className="rounded-brand border border-red-200 bg-red-50 px-3 py-2 text-xs text-status-danger">
            {error}
          </p>
        )}

        <Button
          type="submit"
          loading={submitting}
          className="w-full"
          size="lg"
        >
          Sign in
        </Button>

        <div className="flex items-center justify-between text-xs text-ink-secondary">
          <Link href="/forgot-password" className="text-teal hover:underline">
            Forgot password?
          </Link>
          <span>
            New here?{' '}
            <Link href="/signup" className="font-medium text-teal hover:underline">
              Create account
            </Link>
          </span>
        </div>
      </form>
    </AuthSplitLayout>
  );
}
