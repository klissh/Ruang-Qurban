'use client'

import { useRouter } from 'next/navigation'
import { Moon, Building2, User } from 'lucide-react'

const BG = 'var(--canvas)'

export default function RegisterPage() {
  const router = useRouter()

  return (
    <div
      className="min-h-screen flex items-center justify-center p-6"
      style={{ background: BG }}
    >

      <div className="w-full max-w-[420px] relative z-10">

        {/* Logo */}
        <div className="text-center mb-10">
          <div className="inline-flex relative mb-5">
            <div className="w-[74px] h-[74px] rounded-3xl flex items-center justify-center" style={{ background: '#ffffff', boxShadow: 'var(--shadow-kartu)', padding: '10px' }}>
              <img src="/logo.png" alt="Ruang Qurban" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </div>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight" style={{ color: 'var(--heading)', letterSpacing: '-0.5px' }}>
            Daftar ke Portal Qurban
          </h1>
          <p className="text-sm mt-2" style={{ color: 'var(--muted)' }}>
            Pilih jenis pendaftaran Anda
          </p>
        </div>

        {/* Card */}
        <div className="rounded-3xl p-8 space-y-4" style={{ background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-modal)' }}>

          {/* Opsi Buat Workspace */}
          <button
            onClick={() => router.push('/register/workspace')}
            className="w-full rounded-2xl p-5 text-left transition-all group"
            style={{ background: 'var(--primary-soft)', border: '1px solid var(--primary-line)', cursor: 'pointer' }}
          >
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: 'var(--primary-soft)', border: '1px solid var(--primary-line)' }}>
                <Building2 size={22} color="var(--primary-text)" />
              </div>
              <div>
                <p className="font-bold text-sm" style={{ color: 'var(--heading)' }}>Buat Workspace Masjid</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                  Saya administrator — buat workspace baru untuk masjid saya
                </p>
              </div>
            </div>
          </button>

          {/* Opsi Daftar Biasa */}
          <button
            onClick={() => router.push('/register/member')}
            className="w-full rounded-2xl p-5 text-left transition-all"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', cursor: 'pointer' }}
          >
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
                <User size={22} color="var(--muted)" />
              </div>
              <div>
                <p className="font-bold text-sm" style={{ color: 'var(--heading)' }}>Daftar sebagai Anggota</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                  Saya panitia — Super Admin akan menambahkan saya ke workspace
                </p>
              </div>
            </div>
          </button>
        </div>

        <p className="text-center text-sm mt-6" style={{ color: 'var(--muted)' }}>
          Sudah punya akun?{' '}
          <a href="/login" className="font-semibold" style={{ color: 'var(--primary-text)' }}>Masuk</a>
        </p>
      </div>
    </div>
  )
}
