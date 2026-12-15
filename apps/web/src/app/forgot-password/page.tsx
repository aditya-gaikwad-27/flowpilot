'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AuthSplitLayout } from '../../components/AuthSplitLayout';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { ApiClientError, apiRequest } from '../../lib/apiClient';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submittedMsg, setSubmittedMsg] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmittingMessage('');
    setLoading(true);
    try {
      const data = await apiRequest<{ message: string }>(
        '/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ email }),
          skipAuthRetry: true,
        }
      );
      setSubmittingMessage(data.message);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to request password reset'
      );
    } finally {
      setLoading(false);
    }
  };

  function setSubmittingMessage(msg: string) {
    setSubmittedMsg(msg);
  }

  return (
    <AuthSplitLayout
      title="Reset your password"
      subtitle="Enter your account email and we will generate a single-use reset link."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Email address"
          type="email"
          required
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          helperText="In local development, reset links are written to the API dev outbox (/api/v1/auth/dev-outbox)."
        />

        {error && (
          <p className="rounded-brand border border-red-200 bg-red-50 px-3 py-2 text-xs text-status-danger">
            {error}
          </p>
        )}

        {submittedMsg && (
          <div className="rounded-brand border border-teal/30 bg-teal-light px-3 py-2.5 text-xs text-navy">
            {submittedMsg}
          </div>
        )}

        <Button type="submit" loading={loading} className="w-full" size="lg">
          Send reset link
        </Button>

        <div className="flex items-center justify-between text-xs text-ink-secondary">
          <Link href="/login" className="text-teal hover:underline">
            Back to sign in
          </Link>
          <Link href="/reset-password" className="text-teal hover:underline">
            Have a reset token?
          </Link>
        </div>
      </form>
    </AuthSplitLayout>
  );
}
