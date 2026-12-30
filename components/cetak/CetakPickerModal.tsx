'use client'

import { Tag, Tags, List, FileText } from 'lucide-react'
import Modal from '@/components/ui/Modal'

type CetakType = 'label' | 'tag' | 'marbot' | 'penyembelihan'

interface Props {
  onPilih: (type: CetakType) => void
  onClose: () => void
}

const OPTIONS = [
  {
    type: 'label' as CetakType,
    icon: <Tag size={24} />,
    label: 'Label PVC',
    desc: 'Label untuk kantong daging (85.6 × 53.98 mm)',
  },
  {
    type: 'tag' as CetakType,
    icon: <Tags size={24} />,
    label: 'Tag Kalung & Bagian Hewan',
    desc: 'PVC / kabel tis: 1 tag kalung dan 4 tag bagian per hewan, dengan QR',
  },
  {
    type: 'marbot' as CetakType,
    icon: <List size={24} />,
    label: 'Daftar Nama',
    desc: 'Daftar nama pengurban untuk dibacakan',
  },
  {
    type: 'penyembelihan' as CetakType,
    icon: <FileText size={24} />,
    label: 'Kertas Penyembelihan',
    desc: 'Kertas nama per hewan untuk dokumentasi video',
  },
]

export default function CetakPickerModal({ onPilih, onClose }: Props) {
  return (
    <Modal judul="Pilih Jenis Cetak" onClose={onClose}>
      <div className="space-y-2">
          {OPTIONS.map(({ type, icon, label, desc }) => (
            <button
              key={type}
              type="button"
              onClick={() => onPilih(type)}
              className="w-full cursor-pointer flex items-center gap-4 p-4 rounded-xl border-2 border-line hover:border-primary-line hover:bg-primary-soft transition text-left group"
            >
              <div className="w-12 h-12 rounded-xl bg-surface-2 group-hover:bg-primary-soft flex items-center justify-center text-muted group-hover:text-primary-text flex-shrink-0 transition">
                {icon}
              </div>
              <div>
                <p className="font-semibold text-heading text-sm">{label}</p>
                <p className="text-xs text-muted mt-0.5">{desc}</p>
              </div>
            </button>
          ))}
      </div>
    </Modal>
  )
}
