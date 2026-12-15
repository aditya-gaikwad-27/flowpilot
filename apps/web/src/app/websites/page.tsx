'use client';

import React from 'react';
import { AppShell } from '../../components/AppShell';
import { WebsitesManager } from '../../components/WebsitesManager';

export default function WebsitesPage() {
  return (
    <AppShell eyebrow="Monitoring" title="Websites">
      <WebsitesManager />
    </AppShell>
  );
}
