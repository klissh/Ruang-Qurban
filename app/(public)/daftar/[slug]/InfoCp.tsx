'use client'

import { useState } from 'react'
import { Info, MessageCircle } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { TOMBOL } from '@/components/ui/gaya'
import { tautanWa } from '@/lib/lapangan'
import type { InfoDaftar } from '@/types'

/** Ketentuan masjid dan kontak panitia. Tombolnya hanya ada bila minimal satu info terisi. */
export default function InfoCp({ info }: { info: InfoDaftar }) {
  const [buka, setBuka] = useState(false)
  const isi = [['Pelaksanaan', info.info_pelaksanaan], ['Porsi Daging', info.info_porsi], ['Catatan Panitia', info.catatan_pendaftaran]].filter(([, teks]) => teks)
  if (isi.length + info.cp_panitia.length === 0) return null
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setBuka(true)} className={`${TOMBOL.sekunder} flex-shrink-0 px-3`}><Info size={16} aria-hidden className="max-sm:hidden" /> Info &amp; CP</button>
      {buka && (
        <Modal judul="Info & Kontak Panitia" keterangan={info.nama} onClose={() => setBuka(false)}>
          <div className="space-y-3 text-sm">
            {isi.map(([judul, teks]) => (
              <div key={judul}>
                <h3 className="font-bold text-heading">{judul}</h3>
                <p className="whitespace-pre-line break-words text-body">{teks}</p>
              </div>
            ))}
            {info.cp_panitia.map((k) => (
              <div key={k.no_hp} className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 break-words font-semibold text-heading">{k.nama}{k.peran && <span className="block text-xs font-normal text-muted">{k.peran}</span>}</p>
                <a href={tautanWa(k.no_hp)} target="_blank" rel="noopener noreferrer" className={`${TOMBOL.sekunder} px-3`}>
                  <MessageCircle size={16} aria-hidden /> Chat Panitia via WA<span className="sr-only"> ({k.nama})</span>
                </a>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  )
}
