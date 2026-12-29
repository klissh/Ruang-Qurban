'use client'

import { useState, Suspense } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Lock, Eye, EyeOff, CheckCircle } from 'lucide-react'

const BG = 'var(--canvas)'

function ResetPasswordContent() {
  const router  = useRouter()
  const supabase = createClient()
  const [password, setPassword]             = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPw, setShowPw]                 = useState(false)
  const [showConfirm, setShowConfirm]       = useState(false)
  const [loading, setLoading]               = useState(false)
  const [error, setError]                   = useState('')
  const [success, setSuccess]               = useState(false)

  // Strength helpers
  const strength = password.length === 0 ? 0
    : password.length < 6 ? 1
    : password.length < 10 ? 2
    : 3
  const strengthLabel = ['', 'Terlalu pendek', 'Cukup', 'Kuat'][strength]
  const strengthColor = ['', 'var(--gagal)', 'var(--proses)', 'var(--primary-text)'][strength]

  async function handleReset() {
    if (!password || !confirmPassword) { setError('Semua field wajib diisi'); return }
    if (password.length < 6)           { setError('Password minimal 6 karakter'); return }
    if (password !== confirmPassword)  { setError('Konfirmasi password tidak cocok'); return }
    setError('')
    setLoading(true)
    const { error: updateError } = await supabase.auth.updateUser({ password })
    setLoading(false)
    if (updateError) { setError('Gagal memperbarui password. Coba lagi.'); return }
    setSuccess(true)
    setTimeout(() => router.push('/login'), 2500)
  }

  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6" style={{ background: BG }}>
        <div className="w-full max-w-[400px] relative z-10 text-center">
          <div className="inline-flex mb-8">
            <div className="w-[74px] h-[74px] rounded-3xl flex items-center justify-center"
              style={{ background:'#ffffff',boxShadow: 'var(--shadow-kartu)',padding:'10px' }}>
              <img src="/logo.png" alt="Ruang Qurban" style={{ width:'100%',height:'100%',objectFit:'contain' }} />
            </div>
          </div>
          <div className="w-16 h-16 rounded-2xl mx-auto mb-5 flex items-center justify-center"
            style={{ background:'var(--primary-soft)',border:'1px solid var(--primary-line)' }}>
            <CheckCircle size={28} color="var(--primary-text)" />
          </div>
          <h2 className="text-xl font-extrabold mb-3" style={{ color:'var(--heading)',letterSpacing:'-0.4px' }}>
            Password Berhasil Diperbarui
          </h2>
          <p className="text-sm" style={{ color:'var(--muted)' }}>
            Mengalihkan ke halaman masuk...
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: BG }}>

      <div className="w-full max-w-[400px] relative z-10">
        <div className="text-center mb-10">
          <div className="inline-flex relative mb-5">
            <div className="w-[74px] h-[74px] rounded-3xl flex items-center justify-center"
              style={{ background:'#ffffff',boxShadow: 'var(--shadow-kartu)',padding:'10px' }}>
              <img src="/logo.png" alt="Ruang Qurban" style={{ width:'100%',height:'100%',objectFit:'contain' }} />
            </div>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight" style={{ color:'var(--heading)',letterSpacing:'-0.5px' }}>
            Buat Password Baru
          </h1>
          <p className="text-sm mt-2" style={{ color:'var(--muted)' }}>
            Masukkan password baru untuk akun Anda
          </p>
        </div>

        <div className="rounded-3xl p-8"
          style={{ background:'var(--surface)',border:'1px solid var(--border)',boxShadow: 'var(--shadow-modal)' }}>

          <p className="text-xs font-bold uppercase tracking-widest mb-6" style={{ color:'var(--muted)',letterSpacing:'0.8px' }}>
            Kata Sandi Baru
          </p>

          {error && (
            <div className="text-sm rounded-xl px-4 py-3 mb-5"
              style={{ background:'var(--gagal-soft)',border:'1px solid var(--gagal-line)',color:'var(--gagal)' }}>
              {error}
            </div>
          )}

          {/* Password Baru */}
          <div className="mb-2">
            <label className="block text-xs font-bold uppercase tracking-widest mb-2"
              style={{ color:'var(--muted)',letterSpacing:'0.8px' }}>Password Baru</label>
            <div className="relative">
              <Lock size={15} className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color:'var(--muted)' }} />
              <input
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 6 karakter"
                className="w-full rounded-xl pl-11 pr-11 py-3 text-sm outline-none"
                style={{ background:'var(--surface)',border:'1px solid var(--border)',color:'var(--heading)' }}
              />
              <button type="button" onClick={() => setShowPw(v => !v)}
                className="absolute right-4 top-1/2 -translate-y-1/2"
                style={{ background:'none',border:'none',cursor:'pointer',padding:0,color:'var(--muted)',display:'flex',alignItems:'center' }}>
                {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {/* Strength bar */}
          {password.length > 0 && (
            <div className="mb-4">
              <div className="flex gap-1 mb-1">
                {[1,2,3].map(i => (
                  <div key={i} className="h-1 flex-1 rounded-full transition-all"
                    style={{ background: i <= strength ? strengthColor : 'var(--surface-3)' }} />
                ))}
              </div>
              <p className="text-xs" style={{ color: strengthColor }}>{strengthLabel}</p>
            </div>
          )}

          {/* Konfirmasi Password */}
          <div className="mb-7">
            <label className="block text-xs font-bold uppercase tracking-widest mb-2"
              style={{ color:'var(--muted)',letterSpacing:'0.8px' }}>Konfirmasi Password</label>
            <div className="relative">
              <Lock size={15} className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color:'var(--muted)' }} />
              <input
                type={showConfirm ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleReset()}
                placeholder="Ulangi password baru"
                className="w-full rounded-xl pl-11 pr-11 py-3 text-sm outline-none"
                style={{
                  background:'var(--surface)',
                  border: confirmPassword.length > 0
                    ? password === confirmPassword
                      ? '1px solid var(--primary-line)'
                      : '1px solid var(--gagal-line)'
                    : '1px solid var(--border)',
                  color:'var(--heading)'
                }}
              />
              <button type="button" onClick={() => setShowConfirm(v => !v)}
                className="absolute right-4 top-1/2 -translate-y-1/2"
                style={{ background:'none',border:'none',cursor:'pointer',padding:0,color:'var(--muted)',display:'flex',alignItems:'center' }}>
                {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            {confirmPassword.length > 0 && password !== confirmPassword && (
              <p className="text-xs mt-1.5" style={{ color:'var(--gagal)' }}>Password tidak cocok</p>
            )}
            {confirmPassword.length > 0 && password === confirmPassword && (
              <p className="text-xs mt-1.5" style={{ color:'var(--primary-text)' }}>Password cocok</p>
            )}
          </div>

          <button
            onClick={handleReset}
            disabled={loading}
            className="w-full rounded-2xl py-3.5 text-sm font-bold text-white transition-all disabled:opacity-60"
            style={{ background:loading?'var(--disabled)':'var(--primary-solid)' }}>
            {loading ? 'Menyimpan...' : 'Simpan Password Baru'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordContent />
    </Suspense>
  )
}
