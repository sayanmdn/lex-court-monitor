'use client';

import { useState } from 'react';
import Link from 'next/link';
import { formatDistanceToNow, format } from 'date-fns';
import type { TrackedCase } from '@prisma/client';

type Props = {
  c: TrackedCase & { _count: { hearings: number; orders: number } };
  onRemoved: (id: string) => void;
};

export default function CaseCard({ c, onRemoved }: Props) {
  const [removing, setRemoving] = useState(false);

  const nextHearing = c.nextHearingDate
    ? format(new Date(c.nextHearingDate), 'dd MMM yyyy')
    : null;
  const lastChecked = c.lastCheckedAt
    ? formatDistanceToNow(new Date(c.lastCheckedAt), { addSuffix: true })
    : 'Never checked';

  async function handleRemove() {
    if (!confirm('Remove this case from tracking?')) return;
    setRemoving(true);
    try {
      await fetch(`/api/cases/${c.id}`, { method: 'DELETE' });
      onRemoved(c.id);
    } catch {
      setRemoving(false);
    }
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm hover:shadow-md transition-shadow">
      <div className="mb-3 flex items-start justify-between">
        <div>
          <h3 className="font-semibold text-gray-900 font-mono tracking-wide">{c.cnrNumber}</h3>
          {c.caseTitle && <p className="mt-1 text-sm text-gray-700 font-medium">{c.caseTitle}</p>}
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
            c.caseDisposition
              ? 'bg-gray-100 text-gray-600'
              : 'bg-green-100 text-green-700'
          }`}
        >
          {c.caseDisposition ? 'Disposed' : 'Pending'}
        </span>
      </div>

      <div className="space-y-1 text-sm">
        {nextHearing && (
          <div className="flex items-center gap-2 text-gray-700">
            <span className="text-base">📅</span>
            <span>
              <span className="font-medium">Next Hearing:</span> {nextHearing}
            </span>
          </div>
        )}
        {c.currentStage && (
          <div className="flex items-center gap-2 text-gray-700">
            <span className="text-base">📋</span>
            <span>
              <span className="font-medium">Stage:</span> {c.currentStage}
            </span>
          </div>
        )}
        {c.judgeName && (
          <div className="flex items-center gap-2 text-gray-700">
            <span className="text-base">👨‍⚖️</span>
            <span>
              {c.judgeName}
              {c.courtNumber ? `, Court No. ${c.courtNumber}` : ''}
            </span>
          </div>
        )}
        <div className="flex items-center gap-2 text-gray-500">
          <span className="text-base">🔄</span>
          <span>Last checked: {lastChecked}</span>
        </div>
      </div>

      <div className="mt-4 flex gap-2">
        <Link
          href={`/case/${c.id}`}
          className="flex-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-center text-sm font-medium text-blue-700 hover:bg-blue-100 transition-colors"
        >
          View Details
        </Link>
        <Link
          href={`/case/${c.id}#hearings`}
          className="flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-center text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
        >
          Hearings ({c._count.hearings})
        </Link>
        <button
          onClick={handleRemove}
          disabled={removing}
          className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-40 transition-colors"
          title="Remove case"
        >
          {removing ? '…' : 'Remove'}
        </button>
      </div>
    </div>
  );
}
