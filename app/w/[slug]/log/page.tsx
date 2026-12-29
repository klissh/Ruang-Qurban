import { dataOrThrow, requirePageAccess } from '@/lib/access'
import { STATUS_CONFIG } from '@/lib/statusLabels'
import { formatTanggal } from '@/lib/utils'
import { Clock, Beef, PawPrint } from 'lucide-react'
import type { JenisHewan, StatusHewan } from '@/types'

const G = {
  card: {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: '1.125rem',
    overflow: 'hidden',
    boxShadow: 'var(--shadow-kartu)',
  } as React.CSSProperties,
}

export default async function LogPage() {
  const { supabase, workspaceId } = await requirePageAccess('log')

  const logs = dataOrThrow(await supabase
    .from('status_log')
    .select('id, nama_user, status_lama, status_baru, created_at, hewan!inner(kode_resi, jenis_hewan)')
    .eq('hewan.id_workspace', workspaceId)
    .order('created_at', { ascending: false })
    .limit(100))

  return (
    <div className="animate-slide-up">
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 26, fontWeight: 800, color: 'var(--heading)', letterSpacing: '-0.5px', margin: 0 }}>
          Log Aktivitas
        </h1>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>
          {logs?.length ?? 0} aktivitas terakhir
        </p>
      </div>

      <div style={G.card}>
        {logs && logs.length > 0 ? (
          logs.map((log, idx) => {
            const hewan = log.hewan as unknown as { kode_resi: string; jenis_hewan: JenisHewan } | null
            const statusBaru = log.status_baru as StatusHewan
            const statusLama = log.status_lama as StatusHewan | null
            const { dot, color, label } = STATUS_CONFIG[statusBaru]
            const oldLabel = statusLama ? STATUS_CONFIG[statusLama]?.label : null
            const isSapi = hewan?.jenis_hewan === 'SAPI'

            return (
              <div
                key={log.id}
                style={{
                  display: 'flex', alignItems: 'flex-start', gap: 14,
                  padding: '16px 22px',
                  borderBottom: idx < logs.length - 1 ? '1px solid var(--border)' : 'none',
                  transition: 'background 0.15s',
                }}
              >
                {/* Dot */}
                <div style={{ marginTop: 7, flexShrink: 0 }}>
                  <div style={{
                    width: 8, height: 8, borderRadius: '50%',
                    background: dot,
                  }} />
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 13.5, color: 'var(--body)', lineHeight: 1.6, margin: '0 0 5px' }}>
                    <span style={{ fontWeight: 700 }}>{log.nama_user ?? 'Sistem'}</span>
                    {' '}mengubah{' '}
                    <span style={{
                      fontFamily: 'ui-monospace,monospace', fontWeight: 700,
                      color: 'var(--heading)',
                      background: 'var(--surface)',
                      padding: '1px 7px', borderRadius: 5,
                      border: '1px solid var(--border)',
                    }}>
                      {hewan?.kode_resi ?? '?'}
                    </span>
                    {' '}ke{' '}
                    <span style={{ fontWeight: 700, color }}>{label}</span>
                  </p>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {oldLabel && (
                      <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                        dari: {oldLabel}
                      </span>
                    )}
                    {oldLabel && <span style={{ width: 3, height: 3, borderRadius: '50%', background: 'var(--surface-3)', display: 'inline-block' }} />}
                    <Clock size={11} color="var(--muted)" />
                    <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                      {formatTanggal(log.created_at)}
                    </span>
                    {hewan && (
                      <>
                        <span style={{ width: 3, height: 3, borderRadius: '50%', background: 'var(--surface-3)', display: 'inline-block' }} />
                        {isSapi
                          ? <Beef size={11} color="var(--muted)" />
                          : <PawPrint size={11} color="var(--muted)" />
                        }
                        <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{hewan.jenis_hewan}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )
          })
        ) : (
          <div style={{ padding: '64px 0', textAlign: 'center' }}>
            <Clock size={32} color="var(--muted)" style={{ margin: '0 auto 12px', display: 'block' }} />
            <p style={{ fontSize: 14, color: 'var(--muted)', margin: 0 }}>Belum ada aktivitas yang tercatat</p>
          </div>
        )}
      </div>
    </div>
  )
}
