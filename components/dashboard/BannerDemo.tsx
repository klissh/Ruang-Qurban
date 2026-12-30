'use client'

import Link from 'next/link'
import { useWorkspace } from '@/context/WorkspaceContext'
import { keluar } from './Sidebar'

/** Pita tipis di atas dashboard demo. */
export default function BannerDemo() {
  const { namaWorkspace } = useWorkspace()
  return (
    <aside aria-label="Mode demo" className="flex items-center gap-3 border-b border-primary-line bg-primary-soft pl-4 pr-1.5 text-xs text-primary-text sm:text-sm">
      <p className="min-w-0 flex-1">
        <strong>Mode Demo (Baca Saja).</strong>{' '}
        <span className="max-sm:hidden">Data contoh {namaWorkspace.replace(' (Demo)', '')}. </span>
        <span className="whitespace-nowrap">Coba juga kode lacak{' '}
          <Link href="/tracking?kode=DEMO-2026" className="inline-flex min-h-11 items-center font-bold underline">DEMO-2026</Link>
        </span>
      </p>
      <button type="button" onClick={() => keluar('/')}
        className="min-h-11 flex-shrink-0 cursor-pointer rounded-xl px-3 font-bold hover:bg-surface">Keluar Demo</button>
    </aside>
  )
}
