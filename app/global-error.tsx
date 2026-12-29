'use client'

import ErrorPage from './error'

// Dipakai hanya bila root layout sendiri yang gagal, jadi wajib punya <html> dan <body>
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="id">
      <body style={{ margin: 0 }}>
        <ErrorPage error={error} />
      </body>
    </html>
  )
}
