// Kelas bersama untuk tombol dan isian. Tinggi sentuh minimal 44px.
const dasar = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold no-underline disabled:cursor-not-allowed'

export const TOMBOL = {
  utama: `${dasar} bg-primary-solid text-white hover:bg-primary-solid-hover disabled:bg-(--disabled)`,
  sekunder: `${dasar} border border-line-strong bg-surface text-body hover:bg-surface-2 disabled:opacity-60`,
  bahaya: `${dasar} bg-(--gagal-solid) text-white disabled:bg-(--disabled)`,
  bahayaLembut: `${dasar} border border-(--gagal-line) bg-gagal-soft text-gagal disabled:opacity-60`,
  peringatan: `${dasar} border border-(--proses-line) bg-(--proses-soft) text-(--proses) disabled:opacity-60`,
}
export const TOMBOL_IKON = 'inline-flex h-11 w-11 flex-shrink-0 cursor-pointer items-center justify-center rounded-xl text-body hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-60'

export const INPUT = 'w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-base text-heading sm:text-sm'
export const LABEL = 'mb-1.5 block text-sm font-semibold text-body'
export const JUDUL = 'text-2xl font-extrabold tracking-tight text-heading'
export const KARTU = 'rounded-2xl border border-line bg-surface'
export const LENCANA = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-bold'
