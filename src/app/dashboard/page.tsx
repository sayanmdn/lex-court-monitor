'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { TrackedCase } from '@prisma/client';
import CaseCard from './CaseCard';

type CaseWithCount = TrackedCase & { _count: { hearings: number; orders: number } };

export default function DashboardPage() {
  const router = useRouter();
  const [cases, setCases] = useState<CaseWithCount[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/cases')
      .then((r) => {
        if (r.status === 401) { router.push('/login'); return null; }
        return r.json() as Promise<CaseWithCount[]>;
      })
      .then((data) => { if (data) setCases(data); })
      .finally(() => setLoading(false));
  }, [router]);

  function handleRemoved(id: string) {
    setCases((prev) => prev.filter((c) => c.id !== id));
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="border-b border-gray-200 bg-white">
        <div className="container mx-auto flex items-center justify-between px-4 py-3">
          <Link href="/" className="text-lg font-bold text-blue-700">
            eCourts Tracker
          </Link>
          <div className="flex items-center gap-4">
            <Link href="/case/add" className="text-sm font-medium text-blue-600 hover:underline">
              + Add Case
            </Link>
            <Link href="/settings" className="text-sm text-gray-500 hover:text-gray-700">
              Settings
            </Link>
          </div>
        </div>
      </nav>

      <div className="container mx-auto px-4 py-8">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-bold text-gray-900">My Cases</h1>
          <Link
            href="/case/add"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
          >
            Track New Case
          </Link>
        </div>

        {loading ? (
          <div className="text-center py-12 text-gray-400">Loading cases...</div>
        ) : cases.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-white p-12 text-center">
            <div className="text-4xl mb-3">⚖️</div>
            <h3 className="text-lg font-semibold text-gray-700">No cases tracked yet</h3>
            <p className="mt-1 text-gray-500">
              Add your first case to start receiving notifications.
            </p>
            <Link
              href="/case/add"
              className="mt-4 inline-block rounded-lg bg-blue-600 px-6 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
            >
              Add a case
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cases.map((c) => (
              <CaseCard key={c.id} c={c} onRemoved={handleRemoved} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
