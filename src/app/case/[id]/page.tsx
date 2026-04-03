import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { redirect, notFound } from 'next/navigation';
import Link from 'next/link';
import { format, formatDistanceToNow } from 'date-fns';
import RefreshButton from './RefreshButton';

export default async function CaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect('/login');

  const { id } = await params;

  const c = await prisma.trackedCase.findFirst({
    where: { id, userId: session.user.id },
    include: {
      parties: { orderBy: [{ role: 'asc' }, { partyIndex: 'asc' }] },
      hearings: { orderBy: { hearingDate: 'desc' } },
      orders: { orderBy: { orderDate: 'desc' } },
      ias: true,
      statusChanges: { orderBy: { detectedAt: 'desc' }, take: 10 },
    },
  });

  if (!c) notFound();

  const petitioners = c.parties.filter(
    (p) => p.role === 'PETITIONER' || p.role === 'PLAINTIFF'
  );
  const respondents = c.parties.filter(
    (p) => p.role === 'RESPONDENT' || p.role === 'DEFENDANT'
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="border-b border-gray-200 bg-white">
        <div className="container mx-auto flex items-center gap-3 px-4 py-3">
          <Link href="/dashboard" className="text-sm text-gray-500 hover:text-gray-700">
            ← Dashboard
          </Link>
          <span className="text-gray-300">/</span>
          <span className="text-sm font-medium text-gray-900 font-mono">{c.cnrNumber}</span>
        </div>
      </nav>

      <div className="container mx-auto max-w-4xl px-4 py-8 space-y-6">
        {/* Header card */}
        <div className="rounded-xl bg-white border border-gray-200 p-6 shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-xl font-bold text-gray-900 font-mono tracking-wide">
                {c.cnrNumber}
              </h1>
              {c.caseTitle && <p className="mt-1 text-gray-600">{c.caseTitle}</p>}
            </div>
            <div className="flex flex-col items-end gap-2">
              <span
                className={`rounded-full px-3 py-1 text-sm font-medium ${
                  c.caseDisposition
                    ? 'bg-gray-100 text-gray-600'
                    : 'bg-green-100 text-green-700'
                }`}
              >
                {c.caseDisposition ? 'Disposed' : 'Pending'}
              </span>
              {c.lastCheckedAt && (
                <p className="text-xs text-gray-400">
                  Checked {formatDistanceToNow(c.lastCheckedAt, { addSuffix: true })}
                </p>
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {c.nextHearingDate && (
              <div className="rounded-lg bg-blue-50 p-3">
                <p className="text-xs font-medium text-blue-600">Next Hearing</p>
                <p className="mt-1 font-semibold text-blue-900">
                  {format(c.nextHearingDate, 'dd MMM yyyy')}
                </p>
              </div>
            )}
            {c.currentStage && (
              <div className="rounded-lg bg-gray-50 p-3">
                <p className="text-xs font-medium text-gray-500">Stage</p>
                <p className="mt-1 font-semibold text-gray-800">{c.currentStage}</p>
              </div>
            )}
            {c.judgeName && (
              <div className="rounded-lg bg-gray-50 p-3">
                <p className="text-xs font-medium text-gray-500">Judge</p>
                <p className="mt-1 font-semibold text-gray-800">{c.judgeName}</p>
              </div>
            )}
            {c.courtNumber && (
              <div className="rounded-lg bg-gray-50 p-3">
                <p className="text-xs font-medium text-gray-500">Court No.</p>
                <p className="mt-1 font-semibold text-gray-800">{c.courtNumber}</p>
              </div>
            )}
          </div>

          <div className="mt-4 flex gap-2">
            <RefreshButton caseId={c.id} />
            {c.cnrNumber && (
              <a
                href={`https://services.ecourts.gov.in/ecourtindia_v6/?p=casestatus/index&cnr_no=${c.cnrNumber}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-gray-300 px-4 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
              >
                View on eCourts ↗
              </a>
            )}
          </div>
        </div>

        {/* Parties */}
        {(petitioners.length > 0 || respondents.length > 0) && (
          <div className="rounded-xl bg-white border border-gray-200 p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Parties</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {petitioners.length > 0 && (
                <div>
                  <h3 className="mb-2 text-sm font-medium text-gray-500 uppercase tracking-wide">
                    Petitioners / Plaintiffs
                  </h3>
                  <div className="space-y-2">
                    {petitioners.map((p) => (
                      <div key={p.id} className="text-sm">
                        <p className="font-medium text-gray-800">{p.name}</p>
                        {p.advocateName && (
                          <p className="text-gray-500">Adv. {p.advocateName}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {respondents.length > 0 && (
                <div>
                  <h3 className="mb-2 text-sm font-medium text-gray-500 uppercase tracking-wide">
                    Respondents / Defendants
                  </h3>
                  <div className="space-y-2">
                    {respondents.map((p) => (
                      <div key={p.id} className="text-sm">
                        <p className="font-medium text-gray-800">{p.name}</p>
                        {p.advocateName && (
                          <p className="text-gray-500">Adv. {p.advocateName}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Hearing history */}
        {c.hearings.length > 0 && (
          <div id="hearings" className="rounded-xl bg-white border border-gray-200 p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">
              Hearing History ({c.hearings.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100">
                    <th className="pb-2 text-left font-medium text-gray-500">Date</th>
                    <th className="pb-2 text-left font-medium text-gray-500">Purpose</th>
                    <th className="pb-2 text-left font-medium text-gray-500">Judge</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {c.hearings.map((h) => (
                    <tr key={h.id}>
                      <td className="py-2 font-medium text-gray-800">
                        {format(h.hearingDate, 'dd MMM yyyy')}
                      </td>
                      <td className="py-2 text-gray-600">{h.purpose}</td>
                      <td className="py-2 text-gray-500">{h.judgeName ?? '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Orders */}
        {c.orders.length > 0 && (
          <div className="rounded-xl bg-white border border-gray-200 p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">
              Orders ({c.orders.length})
            </h2>
            <div className="space-y-3">
              {c.orders.map((o) => (
                <div key={o.id} className="flex items-center justify-between border-b border-gray-50 pb-2">
                  <div>
                    <p className="font-medium text-gray-800">{format(o.orderDate, 'dd MMM yyyy')}</p>
                    {o.orderDetails && (
                      <p className="text-sm text-gray-500">{o.orderDetails}</p>
                    )}
                  </div>
                  {o.pdfUrl && (
                    <a
                      href={o.pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 transition-colors"
                    >
                      View PDF
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* IAs */}
        {c.ias.length > 0 && (
          <div className="rounded-xl bg-white border border-gray-200 p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">
              Interlocutory Applications ({c.ias.length})
            </h2>
            <div className="space-y-2">
              {c.ias.map((ia) => (
                <div key={ia.id} className="flex items-center justify-between text-sm">
                  <span className="font-medium text-gray-800">{ia.iaNumber}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      ia.iaStatus.toLowerCase() === 'pending'
                        ? 'bg-yellow-100 text-yellow-700'
                        : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {ia.iaStatus}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recent changes */}
        {c.statusChanges.length > 0 && (
          <div className="rounded-xl bg-white border border-gray-200 p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Recent Changes</h2>
            <div className="space-y-2">
              {c.statusChanges.map((sc) => (
                <div key={sc.id} className="flex items-start justify-between text-sm">
                  <div>
                    <p className="font-medium text-gray-800">
                      {sc.changeType.replace(/_/g, ' ')}
                    </p>
                    {sc.oldValue && sc.newValue && (
                      <p className="text-gray-500">
                        {sc.oldValue} → {sc.newValue}
                      </p>
                    )}
                  </div>
                  <span className="text-xs text-gray-400">
                    {formatDistanceToNow(sc.detectedAt, { addSuffix: true })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
