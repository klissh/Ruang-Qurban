import type { Metadata, Viewport } from 'next'
import { Plus_Jakarta_Sans } from 'next/font/google'
import { Toaster } from 'sonner'
import { Suspense } from 'react'
import NavigationProgress from '@/components/NavigationProgress'
import './globals.css'

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-plus-jakarta',
})

export const metadata: Metadata = {
  title: 'Portal Qurban',
  description: 'Sistem Manajemen & Tracking Qurban',
}

// viewport-fit=cover membuat env(safe-area-inset-bottom) terisi di iPhone
export const viewport: Viewport = { viewportFit: 'cover' }

// Dijalankan sebelum halaman tergambar supaya mode gelap tidak berkedip terang
const SKRIP_TEMA = `try{if(localStorage.getItem('rq-theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="id" className={plusJakartaSans.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SKRIP_TEMA }} />
      </head>
      <body className={plusJakartaSans.className}>
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        {children}
        <Toaster position="top-right" richColors />
      </body>
    </html>
  )
}
