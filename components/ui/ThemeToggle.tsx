'use client'

import { Moon, Sun } from 'lucide-react'

function gantiTema() {
  const gelap = document.documentElement.classList.toggle('dark')
  // Penyimpanan bisa diblokir (mode privat); tema tetap berganti untuk kunjungan ini
  try { localStorage.setItem('rq-theme', gelap ? 'dark' : 'light') } catch {}
}

/** Ikon dan teks dipilih lewat CSS, jadi tidak ada state yang berbeda antara server dan browser. */
export default function ThemeToggle({ denganLabel = false }: { denganLabel?: boolean }) {
  const teks = denganLabel ? '' : 'sr-only'
  return (
    <button
      type="button"
      onClick={gantiTema}
      className={`flex items-center min-h-11 rounded-xl text-sm font-medium text-body hover:bg-surface-2 cursor-pointer ${denganLabel ? 'w-full gap-3 px-3' : 'w-11 justify-center'}`}
    >
      <Moon size={18} aria-hidden className="dark:hidden" />
      <Sun size={18} aria-hidden className="hidden dark:block" />
      <span className={`dark:hidden ${teks}`}>Mode Gelap</span>
      <span className={`hidden dark:inline ${teks}`}>Mode Terang</span>
    </button>
  )
}
