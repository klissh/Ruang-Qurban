/** Layar penuh untuk error dan 404. Gaya inline: global-error tidak memuat globals.css. */
export default function LayarPesan({ judul, pesan, children }: {
  judul: string; pesan: string; children: React.ReactNode
}) {
  return (
    <main style={{
      minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      gap: 12, padding: 24, textAlign: 'center', fontFamily: 'system-ui, sans-serif', color: 'rgba(255,255,255,0.92)',
      background: 'linear-gradient(145deg, #030d07 0%, #091a0f 52%, #060e1a 100%)',
    }}>
      <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>{judul}</h1>
      <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.65)', margin: 0, maxWidth: 420, lineHeight: 1.6 }}>{pesan}</p>
      <div style={{ marginTop: 12 }}>{children}</div>
    </main>
  )
}

export const gayaTombol: React.CSSProperties = {
  display: 'inline-block', padding: '11px 22px', borderRadius: 12, border: 'none', cursor: 'pointer',
  background: '#047857', color: 'white', fontSize: 14, fontWeight: 700, textDecoration: 'none',
}
