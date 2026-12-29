import { dataOrThrow, requirePageAccess } from '@/lib/access'
import { STATUS_ORDER } from '@/types'
import { STATUS_ANTAR_CONFIG, STATUS_CONFIG } from '@/lib/statusLabels'
import { Layers, Users, Beef, PawPrint, PieChart, Truck } from 'lucide-react'
import type { StatusHewan, StatusAntar } from '@/types'

const G = {
  card: {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: '1.125rem',
    boxShadow: 'var(--shadow-kartu)',
  } as React.CSSProperties,
}

function NoPeriodeState({ namaWorkspace }: { namaWorkspace: string }) {
  return (
    <div className="animate-slide-up">
      <div className="mb-2">
        <h1 style={{ fontSize: 26, fontWeight: 800, color: 'var(--heading)', letterSpacing: '-0.5px', margin: 0 }}>Ringkasan</h1>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>{namaWorkspace}</p>
      </div>
      <div style={{ ...G.card, padding: 40, textAlign: 'center', marginTop: 32 }}>
        <p style={{ fontSize: 16, fontWeight: 700, color: 'var(--muted)', margin: 0 }}>Tidak Ada Periode Aktif</p>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 8 }}>Data analitik akan muncul setelah periode aktif tersedia.</p>
      </div>
    </div>
  )
}

export default async function AnalitikPage() {
  const { supabase, workspaceId: wid, workspace } = await requirePageAccess('analitik')
  const namaWorkspace = workspace.nama

  const periodeAktif = dataOrThrow(await supabase
    .from('periode_qurban')
    .select('id, tahun, nama_event')
    .eq('id_workspace', wid)
    .eq('status', 'aktif')
    .maybeSingle())

  if (!periodeAktif) return <NoPeriodeState namaWorkspace={namaWorkspace} />

  const [hewanRes, jamaahRes, antarRes] = await Promise.all([
    supabase
    .from('hewan')
    .select('jenis_hewan, status')
    .eq('id_workspace', wid)
    .eq('periode_id', periodeAktif.id)
    .is('deleted_at', null),
    supabase
    .from('jamaah')
    .select('id', { count: 'exact', head: true })
    .eq('id_workspace', wid)
    .eq('periode_id', periodeAktif.id)
    .is('deleted_at', null),
  // Status pengantaran — hanya jamaah dari hewan berstatus SELESAI (yang masuk halaman Pengantaran)
    supabase
    .from('jamaah')
    .select('status_antar')
    .eq('id_workspace', wid)
    .eq('periode_id', periodeAktif.id)
    .is('deleted_at', null)
    .not('id_hewan', 'is', null),
  ])
  dataOrThrow(jamaahRes)
  const totalJamaah = jamaahRes.count
  const jamaahAntar = dataOrThrow(antarRes) ?? []
  const antarCounts: Record<StatusAntar, number> = {
    BELUM_DIANTAR:  jamaahAntar.filter((j) => j.status_antar === 'BELUM_DIANTAR').length,
    SEDANG_DIANTAR: jamaahAntar.filter((j) => j.status_antar === 'SEDANG_DIANTAR').length,
    SUDAH_DIANTAR:  jamaahAntar.filter((j) => j.status_antar === 'SUDAH_DIANTAR').length,
    GAGAL_DIANTAR:  jamaahAntar.filter((j) => j.status_antar === 'GAGAL_DIANTAR').length,
  }
  const totalAntar   = jamaahAntar.length
  const persenAntar  = totalAntar > 0 ? Math.round((antarCounts.SUDAH_DIANTAR / totalAntar) * 100) : 0

  const hewan = dataOrThrow(hewanRes) ?? []
  const totalSapi    = hewan.filter((h) => h.jenis_hewan === 'SAPI').length
  const totalKambing = hewan.filter((h) => h.jenis_hewan === 'KAMBING').length
  const totalHewan   = hewan.length

  const perStatus = STATUS_ORDER.reduce((acc, status) => {
    acc[status] = hewan.filter((h) => h.status === status).length
    return acc
  }, {} as Record<StatusHewan, number>)
  const persenSelesai = totalHewan > 0 ? Math.round((perStatus.SELESAI / totalHewan) * 100) : 0
  const labelPeriode = periodeAktif.nama_event ?? `Qurban ${periodeAktif.tahun}`

  const statCards = [
    { label: 'Total Hewan',  value: totalHewan,        icon: <Layers size={18} color="var(--primary-text)" />, accent: 'var(--primary-line)',   iconBg: 'var(--primary-soft)' },
    { label: 'Total Jamaah', value: totalJamaah ?? 0,  icon: <Users size={18} color="var(--idle)" />,  accent: 'var(--idle-line)',   iconBg: 'var(--idle-soft)' },
    { label: 'Sapi',         value: totalSapi,          icon: <Beef size={18} color="var(--idle)" />,   accent: 'var(--idle-line)',  iconBg: 'var(--idle-soft)' },
    { label: 'Kambing',      value: totalKambing,       icon: <PawPrint size={18} color="var(--idle)" />, accent: 'var(--idle-line)', iconBg: 'var(--idle-soft)' },
  ]

  return (
    <div className="space-y-5 animate-slide-up">
      <div className="mb-2">
        <h1 style={{ fontSize: 26, fontWeight: 800, color: 'var(--heading)', letterSpacing: '-0.5px', margin: 0 }}>Ringkasan</h1>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>{namaWorkspace} · {labelPeriode}</p>
      </div>

      {/* ── Progress bar row: Penyembelihan + Pengantaran ── */}
      <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: 16 }}>

        {/* Progress Penyembelihan */}
        <div style={{ ...G.card, padding: 28, position: 'relative', overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
            <div>
              <p style={{ fontWeight: 700, fontSize: 15, color: 'var(--heading)', margin: 0 }}>Progress Penyembelihan</p>
              <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{perStatus.SELESAI} dari {totalHewan} hewan siap distribusi</p>
            </div>
            <p style={{ fontSize: 46, fontWeight: 800, color: 'var(--primary-text)', margin: 0, lineHeight: 1, letterSpacing: -2 }}>
              {persenSelesai}<span style={{ fontSize: 20, fontWeight: 600 }}>%</span>
            </p>
          </div>
          <div style={{ height: 10, background: 'var(--surface-3)', borderRadius: 99, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${persenSelesai}%`, background: 'var(--primary)', borderRadius: 99, transition: 'width 0.8s ease' }} />
          </div>
        </div>

        {/* Progress Pengantaran */}
        <div style={{ ...G.card, padding: 28, position: 'relative', overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
            <div>
              <p style={{ fontWeight: 700, fontSize: 15, color: 'var(--heading)', margin: 0 }}>Progress Pengantaran</p>
              <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{antarCounts.SUDAH_DIANTAR} dari {totalAntar} jamaah sudah menerima</p>
            </div>
            <p style={{ fontSize: 46, fontWeight: 800, color: 'var(--primary-text)', margin: 0, lineHeight: 1, letterSpacing: -2 }}>
              {persenAntar}<span style={{ fontSize: 20, fontWeight: 600 }}>%</span>
            </p>
          </div>
          <div style={{ height: 10, background: 'var(--surface-3)', borderRadius: 99, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${persenAntar}%`, background: 'var(--primary)', borderRadius: 99, transition: 'width 0.8s ease' }} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4" style={{ gap: 16 }}>
        {statCards.map((s) => (
          <div key={s.label} className="stat-mini" style={{ ...G.card, borderTop: `2px solid ${s.accent}`, padding: 20 }}>
            <div className="s-icon" style={{ width: 38, height: 38, borderRadius: 11, background: s.iconBg, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>{s.icon}</div>
            <p className="s-value" style={{ fontSize: 32, fontWeight: 800, color: 'var(--heading)', margin: '0 0 6px', lineHeight: 1, letterSpacing: -1 }}>{s.value}</p>
            <p className="s-label" style={{ fontSize: 12, color: 'var(--muted)', margin: 0, fontWeight: 500 }}>{s.label}</p>
          </div>
        ))}
      </div>

      {/* ── Breakdown row: Status Proses + Status Pengantaran ── */}
      <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: 16, alignItems: 'start' }}>

        {/* Breakdown Per Status Proses */}
        <div style={{ ...G.card, padding: 26 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
            <h2 style={{ fontSize: 14, fontWeight: 700, color: 'var(--body)', margin: 0 }}>Breakdown Per Status</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 20 }}>
              <PieChart size={12} color="var(--muted)" />
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>{totalHewan} hewan</span>
            </div>
          </div>
          {(Object.keys(perStatus) as StatusHewan[]).map((status) => {
            const count = perStatus[status]
            const persen = totalHewan > 0 ? Math.round((count / totalHewan) * 100) : 0
            const acc = STATUS_CONFIG[status]
            const label = acc.label
            return (
              <div key={status} style={{ marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ width: 6, height: 6, borderRadius: '50%', background: acc.dot }} />
                    <span style={{ fontSize: 13, fontWeight: 600, color: acc.color }}>{label}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--body)' }}>{count}</span>
                    <span style={{ fontSize: 11, color: 'var(--muted)', minWidth: 38, textAlign: 'right' }}>({persen}%)</span>
                  </div>
                </div>
                <div style={{ height: 6, background: 'var(--surface-3)', borderRadius: 99, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${persen}%`, background: acc.dot, borderRadius: 99, transition: 'width 0.8s ease' }} />
                </div>
              </div>
            )
          })}
        </div>

        {/* Breakdown Status Pengantaran */}
        <div style={{ ...G.card, padding: 26 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
            <h2 style={{ fontSize: 14, fontWeight: 700, color: 'var(--body)', margin: 0 }}>Status Pengantaran</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 20 }}>
              <Truck size={12} color="var(--muted)" />
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>{totalAntar} jamaah</span>
            </div>
          </div>

          {/* 3 stat mini cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10, marginBottom: 28 }}>
            {([
              { key: 'BELUM_DIANTAR',  label: 'Belum',   color: 'var(--idle)', bg: 'var(--idle-soft)', border: 'var(--idle-line)' },
              { key: 'SEDANG_DIANTAR', label: 'Diantar', color: 'var(--proses)', bg: 'var(--proses-soft)',  border: 'var(--proses-line)'  },
              { key: 'SUDAH_DIANTAR',  label: 'Sudah Diterima', color: 'var(--primary-text)', bg: 'var(--primary-soft)',  border: 'var(--primary-line)'  },
            ] as const).map(({ key, label, color, bg, border }) => (
              <div key={key} style={{ background: bg, border: `1px solid ${border}`, borderRadius: 12, padding: '14px 12px', textAlign: 'center' }}>
                <p style={{ fontSize: 26, fontWeight: 800, color, margin: '0 0 4px', lineHeight: 1, letterSpacing: -1 }}>{antarCounts[key as StatusAntar]}</p>
                <p style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', margin: 0 }}>{label}</p>
              </div>
            ))}
          </div>

          {/* 3 progress bars */}
          {([
            'BELUM_DIANTAR', 'SEDANG_DIANTAR', 'SUDAH_DIANTAR',
          ] as const).map((key) => {
            const { label, color, dot: bar } = STATUS_ANTAR_CONFIG[key]
            const count  = antarCounts[key as StatusAntar]
            const persen = totalAntar > 0 ? Math.round((count / totalAntar) * 100) : 0
            return (
              <div key={key} style={{ marginBottom: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ width: 6, height: 6, borderRadius: '50%', background: bar }} />
                    <span style={{ fontSize: 13, fontWeight: 600, color }}>{label}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--body)' }}>{count}</span>
                    <span style={{ fontSize: 11, color: 'var(--muted)', minWidth: 38, textAlign: 'right' }}>({persen}%)</span>
                  </div>
                </div>
                <div style={{ height: 6, background: 'var(--surface-3)', borderRadius: 99, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${persen}%`, background: bar, borderRadius: 99, transition: 'width 0.8s ease' }} />
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
