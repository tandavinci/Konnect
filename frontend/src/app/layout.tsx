import type { Metadata } from 'next';
import { AuthProvider } from '@/context/AuthContext';
import NavHeader from '@/components/NavHeader';
import './globals.css';

export const metadata: Metadata = {
  title: 'Konnect - Filmmakers Network',
  description: 'The professional networking, hiring, and portfolio platform for filmmakers and crew across all 24 film crafts.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <NavHeader />
          <main>{children}</main>
        </AuthProvider>
      </body>
    </html>
  );
}
