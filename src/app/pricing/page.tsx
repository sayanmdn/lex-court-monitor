import Link from 'next/link';
import { SUBSCRIPTION_PLANS } from '@/config/constants';

export default function PricingPage() {
  const plans = [
    { key: 'FREE', ...SUBSCRIPTION_PLANS.FREE, popular: false },
    { key: 'BASIC', ...SUBSCRIPTION_PLANS.BASIC, popular: true },
    { key: 'PRO', ...SUBSCRIPTION_PLANS.PRO, popular: false },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="border-b border-gray-200 bg-white">
        <div className="container mx-auto flex items-center justify-between px-4 py-3">
          <Link href="/" className="text-lg font-bold text-blue-700">
            eCourts Tracker
          </Link>
          <Link href="/login" className="text-sm font-medium text-blue-600 hover:underline">
            Sign in
          </Link>
        </div>
      </nav>

      <div className="container mx-auto max-w-5xl px-4 py-16">
        <div className="mb-12 text-center">
          <h1 className="text-3xl font-bold text-gray-900 sm:text-4xl">Simple, fair pricing</h1>
          <p className="mt-3 text-lg text-gray-500">
            Track your Indian court cases. Get notified on WhatsApp and email.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-3">
          {plans.map((plan) => (
            <div
              key={plan.key}
              className={`rounded-2xl border p-6 ${
                plan.popular
                  ? 'border-blue-500 bg-white shadow-lg ring-2 ring-blue-500'
                  : 'border-gray-200 bg-white shadow-sm'
              }`}
            >
              {plan.popular && (
                <div className="mb-3 inline-block rounded-full bg-blue-600 px-3 py-0.5 text-xs font-semibold text-white">
                  Most Popular
                </div>
              )}
              <h2 className="text-xl font-bold text-gray-900">{plan.name}</h2>
              <div className="mt-2 mb-4">
                {plan.priceINR === 0 ? (
                  <span className="text-3xl font-bold text-gray-900">Free</span>
                ) : (
                  <>
                    <span className="text-3xl font-bold text-gray-900">₹{plan.priceINR}</span>
                    <span className="text-gray-500">/month</span>
                  </>
                )}
              </div>

              <ul className="space-y-2 mb-6">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-center gap-2 text-sm text-gray-600">
                    <span className="text-green-500">✓</span>
                    {f}
                  </li>
                ))}
              </ul>

              <Link
                href="/login"
                className={`block w-full rounded-lg py-2.5 text-center text-sm font-semibold transition-colors ${
                  plan.popular
                    ? 'bg-blue-600 text-white hover:bg-blue-700'
                    : 'border border-gray-300 text-gray-700 hover:bg-gray-50'
                }`}
              >
                Get started
              </Link>
            </div>
          ))}
        </div>

        <p className="mt-8 text-center text-sm text-gray-500">
          Prices in Indian Rupees. Cancel anytime. No hidden fees.
        </p>
      </div>
    </div>
  );
}
