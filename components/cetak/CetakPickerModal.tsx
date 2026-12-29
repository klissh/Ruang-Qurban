'use client'

import { Tag, List, FileText, X } from 'lucide-react'

type CetakType = 'label' | 'marbot' | 'penyembelihan'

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
    <div className="fixed inset-0 bg-(--overlay) z-50 flex items-center justify-center p-4">
      <div className="bg-surface rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-line">
          <h2 className="font-bold text-heading text-lg">Pilih Jenis Cetak</h2>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full bg-surface-2 text-body hover:bg-surface-3">
            <X size={16} />
          </button>
        </div>

        <div className="p-4 space-y-2">
          {OPTIONS.map(({ type, icon, label, desc }) => (
            <button
              key={type}
              onClick={() => onPilih(type)}
              className="w-full flex items-center gap-4 p-4 rounded-xl border-2 border-line hover:border-primary-line hover:bg-primary-soft transition text-left group"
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
      </div>
    </div>
  )
}
