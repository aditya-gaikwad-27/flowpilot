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

export default function SignupPage() {
  const { user, signup } = useAuth();
  const router = useRouter();
  const { pushToast } = useToast();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const justSignedUpRef = React.useRef(false);

  useEffect(() => {
    if (user && !justSignedUpRef.current) {
      router.replace('/dashboard');
    }
  }, [user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      justSignedUpRef.current = true;
      await signup(name, email, password);
      pushToast('Account created! Choose a plan or add your first site.', 'success');
      router.push('/billing');
    } catch (err) {
      justSignedUpRef.current = false;
      const msg =
        err instanceof ApiClientError ? err.message : 'Unable to create account';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout
      title="Create your FlowPilot account"
      subtitle="Start on the Free plan or test Pro/Business checkout right away."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Full name"
          type="text"
          required
          minLength={2}
          autoComplete="name"
          placeholder="Aditya Gaikwad"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        <Input
          label="Work email"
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
          minLength={8}
          autoComplete="new-password"
          helperText="Minimum 8 characters"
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
          variant="teal"
          loading={submitting}
          className="w-full"
          size="lg"
        >
          Create account
        </Button>

        <p className="text-center text-xs text-ink-secondary">
          Already have an account?{' '}
          <Link href="/login" className="font-medium text-teal hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthSplitLayout>
  );
}
