import './globals.css';
import './theme.css';
import Script from 'next/script';
import { ThemeProvider, themeInitScript } from '@/components/common/theme-provider';
import StoreProvider from '@/store/provider';
import AppToaster from '@/components/common/toaster';
import { LanguageProvider } from '@/i18n/language-provider';
import AppShell from '@/components/common/app-shell';
import ServiceWorkerRegistration from '@/components/common/service-worker-registration';

export const metadata = {
  title: 'PureBazar',
  description: 'Offline inventory and POS',
  icons: {
    icon: [
      { url: '/favicon-32.png?v=4', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-48.png?v=4', sizes: '48x48', type: 'image/png' },
      { url: '/favicon.ico?v=4', sizes: '16x16 32x32 48x48', type: 'image/x-icon' },
    ],
    shortcut: '/favicon.ico?v=4',
    apple: { url: '/apple-touch-icon.png?v=4', sizes: '180x180', type: 'image/png' },
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <Script src="/receipt-logo-path.js" strategy="beforeInteractive" />
      </head>
      <body>
        <ThemeProvider>
          <StoreProvider><LanguageProvider>
            <ServiceWorkerRegistration />
            <AppShell>{children}</AppShell>
            <AppToaster />
          </LanguageProvider></StoreProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}