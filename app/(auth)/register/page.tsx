import Link from 'next/link'
import { Building2, ChevronRight, User } from 'lucide-react'
import KerangkaAuth, { TAUTAN } from '@/components/auth/KerangkaAuth'

const PILIHAN = [
  { href: '/register/workspace', ikon: Building2, judul: 'Daftarkan Masjid', isi: 'Saya pengurus dan masjid saya belum memakai Ruang Qurban.' },
  { href: '/register/member', ikon: User, judul: 'Bergabung sebagai Panitia', isi: 'Masjid saya sudah terdaftar. Pengurus akan menambahkan saya.' },
]

export default function RegisterPage() {
  return (
    <KerangkaAuth judul="Daftar ke Ruang Qurban" keterangan="Pilih yang sesuai dengan Anda"
      kaki={<p>Sudah punya akun? <Link href="/login" className={TAUTAN}>Masuk</Link></p>}>
      <ul className="space-y-3">
        {PILIHAN.map(({ href, ikon: Ikon, judul, isi }) => (
          <li key={href}>
            <Link href={href} className="flex items-center gap-3.5 rounded-xl border border-line-strong p-4 hover:border-primary-line hover:bg-primary-soft">
              <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-text"><Ikon size={20} aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-heading">{judul}</span>
                <span className="mt-0.5 block text-sm text-body">{isi}</span>
              </span>
              <ChevronRight size={18} aria-hidden className="flex-shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </KerangkaAuth>
  )
}
