import type { Metadata } from 'next';
import { Fraunces, Instrument_Sans } from 'next/font/google';
import { AuthProvider } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import NavHeader from '@/components/NavHeader';
import { ToastProvider } from '@/components/Toast';
import CommandMenu from '@/components/CommandMenu';
import './globals.css';

const fraunces = Fraunces({ subsets: ['latin'], display: 'swap', variable: '--font-fraunces' });
const instrumentSans = Instrument_Sans({ subsets: ['latin'], display: 'swap', variable: '--font-instrument' });

export const metadata: Metadata = {
  title: 'Konnect: crew, jobs and last-minute calls for film sets',
  description: 'Find crew in your city, post a job for any of the 24 film crafts, and get pitches from people with Raves from past sets.',
};

// Runs before first paint so a saved Light or Dark choice never flashes the other theme.
const NO_FLASH = `try{var t=localStorage.getItem('konnect-theme');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${instrumentSans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH }} />
      </head>
      <body>
        <AuthProvider>
          <ThemeProvider>
            <ToastProvider>
              <NavHeader />
              <main>{children}</main>
              <CommandMenu />
            </ToastProvider>
          </ThemeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
