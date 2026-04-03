import Link from 'next/link';

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-blue-50 to-white">
      {/* Hero */}
      <div className="container mx-auto px-4 py-20 text-center">
        <div className="mb-4 inline-block rounded-full bg-blue-100 px-4 py-1 text-sm font-medium text-blue-700">
          Free for the first case
        </div>
        <h1 className="mb-6 text-4xl font-bold tracking-tight text-gray-900 sm:text-6xl">
          Never miss a court date again
        </h1>
        <p className="mx-auto mb-8 max-w-2xl text-lg text-gray-600">
          Stop manually checking eCourts every week. We monitor your case 24/7 and send you
          WhatsApp or email alerts the moment anything changes — new hearing date, order uploaded,
          or case disposed.
        </p>
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-center">
          <Link
            href="/login"
            className="rounded-lg bg-blue-600 px-8 py-3 text-lg font-semibold text-white hover:bg-blue-700 transition-colors"
          >
            Start tracking for free
          </Link>
          <Link
            href="/pricing"
            className="rounded-lg border border-gray-300 px-8 py-3 text-lg font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
          >
            View pricing
          </Link>
        </div>
      </div>

      {/* Features */}
      <div className="container mx-auto px-4 py-16">
        <div className="grid gap-8 sm:grid-cols-3">
          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="mb-3 text-3xl">📅</div>
            <h3 className="mb-2 text-lg font-semibold">Hearing Reminders</h3>
            <p className="text-gray-600">
              Get reminders 3 days and 1 day before every hearing. Never be caught unprepared.
            </p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="mb-3 text-3xl">📱</div>
            <h3 className="mb-2 text-lg font-semibold">WhatsApp Alerts</h3>
            <p className="text-gray-600">
              Get notifications on WhatsApp in Hindi or English — wherever you are.
            </p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="mb-3 text-3xl">🔄</div>
            <h3 className="mb-2 text-lg font-semibold">Auto-monitoring</h3>
            <p className="text-gray-600">
              We check eCourts multiple times a day so you don&apos;t have to solve captchas anymore.
            </p>
          </div>
        </div>
      </div>

      {/* How it works */}
      <div className="container mx-auto px-4 py-16">
        <h2 className="mb-12 text-center text-3xl font-bold text-gray-900">How it works</h2>
        <div className="mx-auto max-w-2xl space-y-6">
          {[
            {
              step: '1',
              title: 'Register with your phone number',
              desc: 'Sign in with your Indian mobile number — no password needed.',
            },
            {
              step: '2',
              title: 'Add your case',
              desc: 'Enter your court, case type, and case number — same details you use on eCourts.',
            },
            {
              step: '3',
              title: 'Get notified automatically',
              desc: 'We check your case status daily and alert you on WhatsApp or email the moment something changes.',
            },
          ].map((item) => (
            <div key={item.step} className="flex items-start gap-4">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
                {item.step}
              </div>
              <div>
                <h3 className="font-semibold text-gray-900">{item.title}</h3>
                <p className="text-gray-600">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Footer */}
      <footer className="border-t border-gray-200 bg-gray-50 py-8 text-center text-sm text-gray-500">
        <div className="container mx-auto px-4">
          <p>
            eCourts Tracker is an independent service. Case data is sourced from the public eCourts
            portal (services.ecourts.gov.in). Not affiliated with NIC or the Government of India.
          </p>
          <p className="mt-2">
            <Link href="/pricing" className="hover:underline">
              Pricing
            </Link>{' '}
            &middot;{' '}
            <Link href="/privacy" className="hover:underline">
              Privacy
            </Link>{' '}
            &middot;{' '}
            <Link href="/terms" className="hover:underline">
              Terms
            </Link>
          </p>
        </div>
      </footer>
    </main>
  );
}
