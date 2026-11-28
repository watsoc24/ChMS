import type { Metadata, Viewport } from 'next';
import { DM_Sans, DM_Serif_Display } from 'next/font/google';
import './globals.css';

const sans = DM_Sans({ subsets: ['latin'], variable: '--font-sans', weight: ['400', '500', '700'] });
const serif = DM_Serif_Display({ subsets: ['latin'], variable: '--font-serif', weight: '400' });

export const metadata: Metadata = {
  title: 'Next Step — Horizon (Pilot)',
  description: 'Discipleship follow-up for Horizon Church staff.',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'Next Step', statusBarStyle: 'black-translucent' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#1c4a39' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
