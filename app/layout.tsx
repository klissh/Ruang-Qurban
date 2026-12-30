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

const DESKRIPSI = 'Aplikasi untuk panitia qurban masjid: pendaftaran, penyembelihan, pengantaran, dan pelacakan untuk jamaah dalam satu tempat.'

// Gambar pratinjau tautan: app/opengraph-image.png
export const metadata: Metadata = {
  title: { default: 'Ruang Qurban: kelola qurban masjid, dari pendaftaran sampai diterima', template: '%s | Ruang Qurban' },
  description: DESKRIPSI,
  applicationName: 'Ruang Qurban',
  openGraph: { type: 'website', siteName: 'Ruang Qurban', locale: 'id_ID', title: 'Ruang Qurban', description: DESKRIPSI },
  twitter: { card: 'summary_large_image', title: 'Ruang Qurban', description: DESKRIPSI },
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
