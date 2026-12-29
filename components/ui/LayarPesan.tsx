/** Layar penuh untuk error dan 404. Gaya inline dengan warna cadangan: global-error tidak memuat globals.css. */
export default function LayarPesan({ judul, pesan, children }: {
  judul: string; pesan: string; children: React.ReactNode
}) {
  return (
    <main style={{
      minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      gap: 12, padding: 24, textAlign: 'center', fontFamily: 'system-ui, sans-serif', color: 'var(--heading, #0F172A)',
      background: 'var(--canvas, #F6F8F7)',
    }}>
      <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>{judul}</h1>
      <p style={{ fontSize: 14, color: 'var(--body, #334155)', margin: 0, maxWidth: 420, lineHeight: 1.6 }}>{pesan}</p>
      <div style={{ marginTop: 12 }}>{children}</div>
    </main>
  )
}

export const gayaTombol: React.CSSProperties = {
  display: 'inline-block', padding: '11px 22px', borderRadius: 12, border: 'none', cursor: 'pointer',
  background: '#047857', color: 'white', fontSize: 14, fontWeight: 700, textDecoration: 'none',
}
