import { Moon, Mail } from 'lucide-react'

export default function VerifyEmailPage() {
  return (
    <div
      className="min-h-screen flex items-center justify-center p-6"
      style={{ background: 'var(--canvas)' }}
    >

      <div className="w-full max-w-[400px] relative z-10 text-center">
        <div className="inline-flex mb-6">
          <div className="w-20 h-20 rounded-3xl flex items-center justify-center" style={{ background: '#ffffff', boxShadow: 'var(--shadow-kartu)', padding: '10px' }}>
            <img src="/logo.png" alt="Ruang Qurban" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          </div>
        </div>

        <h1 className="text-2xl font-extrabold mb-3" style={{ color: 'var(--heading)', letterSpacing: '-0.5px' }}>
          Cek Email Anda
        </h1>
        <p className="text-sm leading-relaxed mb-8" style={{ color: 'var(--muted)' }}>
          Kami telah mengirimkan link verifikasi ke email Anda.<br />
          Klik link tersebut untuk menyelesaikan pendaftaran.
        </p>

        <div className="rounded-2xl p-5" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
          <p className="text-xs" style={{ color: 'var(--muted)', lineHeight: 1.8 }}>
            Tidak menerima email? Periksa folder Spam.<br />
            Link verifikasi berlaku selama 1 jam.
          </p>
        </div>

        <a href="/login" className="inline-block mt-6 text-sm font-semibold" style={{ color: 'var(--primary-text)' }}>
          Kembali ke halaman masuk
        </a>
      </div>
    </div>
  )
}
