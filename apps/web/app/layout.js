// app/layout.js
import '@adminlte/react/css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import 'tabulator-tables/dist/css/tabulator_bootstrap5.min.css';
import './globals.css';
import './dashboard-saas.css';
import './theme-dark.css';
import './jadwal.css';
import './program-ajar.css';
import './tema-tabler.css';
import './mobile.css';
import './editor-kaya.css';
import Script from 'next/script';
import PengamanHtml from '@/components/PengamanHtml';
import { THEME_INIT_SCRIPT } from './lib/themeScript';

export const metadata = {
  title: 'SAPrapor - School Platform',
  description: 'Sistem Informasi Manajemen Sekolah',
  applicationName: 'SAPrapor',
  // PWA: dipasang ke layar utama (manifest dari app/manifest.js)
  appleWebApp: { capable: true, title: 'SAPrapor', statusBarStyle: 'default' },
  // Ikon lewat API: logo sekolah bila diaktifkan admin (Pengaturan Sekolah), selain itu dialihkan ke /icons bawaan
  icons: {
    icon: [{ url: '/api/ikon-aplikasi/favicon-32.png', sizes: '32x32', type: 'image/png' }, { url: '/api/ikon-aplikasi/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: '/api/ikon-aplikasi/apple-touch-icon.png',
  },
};

export const viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#2563eb' },
    { media: '(prefers-color-scheme: dark)', color: '#1e293b' },
  ],
};

export default function RootLayout({ children }) {
  return (
    // data-bs-theme, data-accent & data-gaya diisi skrip tema sebelum halaman tampil
    <html lang="id" data-bs-theme="light" data-accent="biru" data-gaya="tabler" suppressHydrationWarning>
      <head>
        {/* beforeInteractive: disisipkan Next.js sebelum hidrasi, bukan dirender React (tag <script> biasa
            memicu peringatan saat pohon dibangun ulang di klien) */}
        <Script id="tema-awal" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="layout-fixed sidebar-expand-lg bg-body-tertiary">
        <PengamanHtml />
        {children}
        {/* Script Bootstrap JS untuk dropdown, modal, dll */}
        <Script
          src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
