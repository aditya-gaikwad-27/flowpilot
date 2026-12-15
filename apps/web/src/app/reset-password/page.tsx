'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AuthSplitLayout } from '../../components/AuthSplitLayout';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useToast } from '../../components/ui/Toast';
import { ApiClientError, apiRequest } from '../../lib/apiClient';

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { pushToast } = useToast();

  const [token, setToken] = useState(searchParams.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
        skipAuthRetry: true,
      });
      pushToast('Password reset successful. Please sign in.', 'success');
      router.push('/login');
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to reset password'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Input
        label="Reset token"
        type="text"
        required
        placeholder="Paste single-use reset token"
        value={token}
        onChange={(e) => setToken(e.target.value)}
      />

      <Input
        label="New password"
        type="password"
        required
        minLength={8}
        placeholder="••••••••"
        helperText="Minimum 8 characters. All existing sessions will be revoked."
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />

      {error && (
        <p className="rounded-brand border border-red-200 bg-red-50 px-3 py-2 text-xs text-status-danger">
          {error}
        </p>
      )}

      <Button type="submit" loading={loading} className="w-full" size="lg">
        Update password
      </Button>

      <p className="text-center text-xs text-ink-secondary">
        <Link href="/login" className="text-teal hover:underline">
          Return to sign in
        </Link>
      </p>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthSplitLayout
      title="Set a new password"
      subtitle="Enter your single-use reset token and choose a strong password."
    >
      <Suspense fallback={<p className="text-sm text-ink-muted">Loading...</p>}>
        <ResetPasswordForm />
      </Suspense>
    </AuthSplitLayout>
  );
}
