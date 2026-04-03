'use client';

import { useEffect, useState } from 'react';
import { signOut } from 'next-auth/react';
import Link from 'next/link';

interface Preferences {
  whatsappOptIn: boolean;
  email: string | null;
  language: string;
}

export default function SettingsPage() {
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch('/api/notifications/preferences')
      .then((r) => r.json())
      .then((data) => setPrefs(data as Preferences))
      .catch(() => {});
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!prefs) return;

    setSaving(true);
    try {
      const res = await fetch('/api/notifications/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(prefs),
      });
      if (res.ok) {
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="border-b border-gray-200 bg-white">
        <div className="container mx-auto flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="text-sm text-gray-500 hover:text-gray-700">
              ← Dashboard
            </Link>
            <span className="text-gray-300">/</span>
            <span className="text-sm font-medium text-gray-900">Settings</span>
          </div>
        </div>
      </nav>

      <div className="container mx-auto max-w-2xl px-4 py-8 space-y-6">
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>

        {prefs && (
          <form onSubmit={handleSave} className="rounded-xl bg-white border border-gray-200 p-6 shadow-sm space-y-5">
            <h2 className="text-lg font-semibold text-gray-900">Notification Preferences</h2>

            {/* Language */}
            <div>
              <label className="block text-sm font-medium text-gray-700">Notification Language</label>
              <select
                value={prefs.language}
                onChange={(e) => setPrefs({ ...prefs, language: e.target.value })}
                className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              >
                <option value="en">English</option>
                <option value="hi">हिंदी (Hindi)</option>
              </select>
            </div>

            {/* WhatsApp */}
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-700">WhatsApp Notifications</p>
                <p className="text-xs text-gray-500">Get case updates on WhatsApp</p>
              </div>
              <button
                type="button"
                onClick={() => setPrefs({ ...prefs, whatsappOptIn: !prefs.whatsappOptIn })}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  prefs.whatsappOptIn ? 'bg-blue-600' : 'bg-gray-200'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    prefs.whatsappOptIn ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Email */}
            <div>
              <label className="block text-sm font-medium text-gray-700">Email for notifications</label>
              <input
                type="email"
                value={prefs.email ?? ''}
                onChange={(e) => setPrefs({ ...prefs, email: e.target.value || null })}
                placeholder="your@email.com"
                className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-lg bg-blue-600 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {saved ? 'Saved!' : saving ? 'Saving...' : 'Save preferences'}
            </button>
          </form>
        )}

        {/* Account */}
        <div className="rounded-xl bg-white border border-gray-200 p-6 shadow-sm">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">Account</h2>
          <button
            onClick={() => signOut({ callbackUrl: '/' })}
            className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
          >
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
