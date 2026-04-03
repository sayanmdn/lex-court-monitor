'use client';

import { useState } from 'react';

export default function RefreshButton({ caseId }: { caseId: string }) {
  const [refreshed, setRefreshed] = useState(false);

  async function handleRefresh() {
    if (refreshed) return;
    await fetch(`/api/cases/${caseId}/refresh`, { method: 'POST' });
    setRefreshed(true);
    setTimeout(() => setRefreshed(false), 2000);
  }

  return (
    <button
      onClick={handleRefresh}
      disabled={refreshed}
      className="rounded-lg border border-gray-300 px-4 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-70"
    >
      {refreshed ? '✅ Refreshed' : '🔄 Refresh now'}
    </button>
  );
}
