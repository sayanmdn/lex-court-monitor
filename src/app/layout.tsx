import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'eCourts Tracker — Indian Court Case Status Notifications',
  description:
    'Get WhatsApp and email alerts when your Indian court case status changes. Never miss a hearing date again.',
  keywords: 'ecourts, court case, hearing date, India, litigation, case status, notifications',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>{children}</body>
    </html>
  );
}
