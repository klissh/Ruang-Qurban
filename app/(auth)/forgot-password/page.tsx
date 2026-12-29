'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Mail, ArrowLeft, CheckCircle } from 'lucide-react'

const BG = 'var(--canvas)'

export default function ForgotPasswordPage() {
  const supabase = createClient()
  const [email, setEmail]     = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState('')
  const [sent, setSent]       = useState(false)

  async function handleSend() {
    if (!email) { setError('Email wajib diisi'); return }
    setError('')
    setLoading(true)
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback`,
    })
    setLoading(false)
    if (resetError) {
      setError('Gagal mengirim email. Periksa kembali alamat email Anda.')
      return
    }
    setSent(true)
  }

  if (sent) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6" style={{ background: BG }}>
        <div className="w-full max-w-[400px] relative z-10 text-center">
          <div className="inline-flex mb-8">
            <div className="w-[74px] h-[74px] rounded-3xl flex items-center justify-center" style={{ background:'#ffffff',boxShadow: 'var(--shadow-kartu)',padding:'10px' }}>
              <img src="/logo.png" alt="Ruang Qurban" style={{ width:'100%',height:'100%',objectFit:'contain' }} />
            </div>
          </div>
          <div className="w-16 h-16 rounded-2xl mx-auto mb-5 flex items-center justify-center"
            style={{ background:'var(--primary-soft)',border:'1px solid var(--primary-line)' }}>
            <CheckCircle size={28} color="var(--primary-text)" />
          </div>
          <h2 className="text-xl font-extrabold mb-3" style={{ color:'var(--heading)',letterSpacing:'-0.4px' }}>
            Email Terkirim
          </h2>
          <p className="text-sm leading-relaxed mb-6" style={{ color:'var(--muted)' }}>
            Link reset password telah dikirim ke<br />
            <span style={{ color:'var(--primary-text)',fontWeight:600 }}>{email}</span>
          </p>
          <div className="rounded-2xl p-4" style={{ background:'var(--surface)',border:'1px solid var(--border)' }}>
            <p className="text-xs" style={{ color:'var(--muted)',lineHeight:1.8 }}>
              Tidak menerima email? Periksa folder Spam.<br />
              Link berlaku selama 1 jam.
            </p>
          </div>
          <a href="/login" className="inline-flex items-center gap-2 mt-7 text-sm font-semibold" style={{ color:'var(--muted)' }}>
            <ArrowLeft size={14} /> Kembali ke halaman masuk
          </a>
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
            Lupa Password?
          </h1>
          <p className="text-sm mt-2" style={{ color:'var(--muted)' }}>
            Masukkan email Anda untuk mereset password
          </p>
        </div>

        <div className="rounded-3xl p-8"
          style={{ background:'var(--surface)',border:'1px solid var(--border)',boxShadow: 'var(--shadow-modal)' }}>

          <p className="text-xs font-bold uppercase tracking-widest mb-6" style={{ color:'var(--muted)',letterSpacing:'0.8px' }}>
            Reset Kata Sandi
          </p>

          {error && (
            <div className="text-sm rounded-xl px-4 py-3 mb-5"
              style={{ background:'var(--gagal-soft)',border:'1px solid var(--gagal-line)',color:'var(--gagal)' }}>
              {error}
            </div>
          )}

          <div className="mb-7">
            <label className="block text-xs font-bold uppercase tracking-widest mb-2"
              style={{ color:'var(--muted)',letterSpacing:'0.8px' }}>Email</label>
            <div className="relative">
              <Mail size={15} className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color:'var(--muted)' }} />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                placeholder="panitia@masjid.com"
                className="w-full rounded-xl pl-11 pr-4 py-3 text-sm outline-none"
                style={{ background:'var(--surface)',border:'1px solid var(--border)',color:'var(--heading)' }}
              />
            </div>
          </div>

          <button
            onClick={handleSend}
            disabled={loading}
            className="w-full rounded-2xl py-3.5 text-sm font-bold text-white transition-all disabled:opacity-60"
            style={{ background:loading?'var(--disabled)':'var(--primary-solid)' }}>
            {loading ? 'Mengirim...' : 'Kirim Link Reset'}
          </button>
        </div>

        <div className="text-center mt-6">
          <a href="/login" className="inline-flex items-center gap-2 text-sm font-semibold"
            style={{ color:'var(--muted)' }}>
            <ArrowLeft size={14} /> Kembali ke halaman masuk
          </a>
        </div>
      </div>
    </div>
  )
}
