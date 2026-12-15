import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { Providers } from '../components/Providers';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'FlowPilot — Website Audit & AI Optimization SaaS',
  description:
    'Automated website audits, scheduled background monitoring, and AI optimization suggestions.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-surface-page text-ink-primary antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
