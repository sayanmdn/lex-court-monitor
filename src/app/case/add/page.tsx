'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function AddCasePage() {
  const router = useRouter();

  const [cnrNumber, setCnrNumber] = useState('');
  const [checkFrequency, setCheckFrequency] = useState<'DAILY' | 'TWICE_DAILY' | 'WEEKLY'>('DAILY');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cnrNumber: cnrNumber.trim().toUpperCase(), checkFrequency }),
      });

      const data = await res.json() as { error?: unknown; id?: string };

      if (!res.ok) {
        const msg = typeof data.error === 'string'
          ? data.error
          : (data.error as { formErrors?: string[] })?.formErrors?.[0] ?? 'Failed to add case';
        setError(msg);
        return;
      }

      router.push('/dashboard');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    'mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono tracking-widest focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500';
  const selectClass =
    'mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500';

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="border-b border-gray-200 bg-white">
        <div className="container mx-auto flex items-center gap-3 px-4 py-3">
          <Link href="/dashboard" className="text-sm text-gray-500 hover:text-gray-700">
            ← Dashboard
          </Link>
          <span className="text-gray-300">/</span>
          <span className="text-sm font-medium text-gray-900">Add Case</span>
        </div>
      </nav>

      <div className="container mx-auto max-w-lg px-4 py-8">
        <h1 className="mb-1 text-2xl font-bold text-gray-900">Track a New Case</h1>
        <p className="mb-6 text-gray-500">
          Enter the CNR number from the eCourts portal. All case details will be fetched automatically.
        </p>

        <form onSubmit={handleSubmit} className="rounded-xl bg-white border border-gray-200 p-6 shadow-sm space-y-5">
          <div>
            <label className="block text-sm font-medium text-gray-700">
              CNR Number <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={cnrNumber}
              onChange={(e) => setCnrNumber(e.target.value.toUpperCase())}
              placeholder="e.g. WBWM040015002017"
              required
              maxLength={16}
              spellCheck={false}
              autoComplete="off"
              className={inputClass}
            />
            <p className="mt-1 text-xs text-gray-400">
              16-character code found on the eCourts portal case page (4 letters + 12 digits).
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">Check Frequency</label>
            <select
              value={checkFrequency}
              onChange={(e) => setCheckFrequency(e.target.value as typeof checkFrequency)}
              className={selectClass}
            >
              <option value="DAILY">Daily</option>
              <option value="TWICE_DAILY">Twice a day</option>
              <option value="WEEKLY">Weekly</option>
            </select>
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {loading ? 'Adding case...' : 'Track This Case'}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-gray-400">
          Case details are scraped from the eCourts portal and may take a minute to appear.
        </p>
      </div>
    </div>
  );
}
