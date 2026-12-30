interface Hasil<T> { data: T[] | null; error: { message: string; code?: string } | null }

/** Batas baris per respons bawaan Supabase: selebihnya dipotong tanpa pesan error. */
const PER_AMBIL = 1000
const MAKS_AMBIL = 50

/**
 * Ambil semua baris, 1.000 per permintaan; di bawah itu tetap satu permintaan.
 * Urutan query harus pasti (akhiri dengan kolom unik), supaya tidak ada baris terlewat antar halaman.
 * shortcut: berhenti di halaman pendek, jadi "Max rows" di Supabase tidak boleh disetel di bawah 1000.
 */
export async function fetchAllRows<T>(ambil: (dari: number, sampai: number) => PromiseLike<Hasil<T>>): Promise<Hasil<T>> {
  const semua: T[] = []
  for (let i = 0; i < MAKS_AMBIL; i++) {
    const { data, error } = await ambil(i * PER_AMBIL, (i + 1) * PER_AMBIL - 1)
    if (error) return { data: null, error }
    for (const baris of data ?? []) semua.push(baris)
    if ((data?.length ?? 0) < PER_AMBIL) return { data: semua, error: null }
  }
  // Lebih baik gagal daripada menampilkan data yang terpotong
  return { data: null, error: { code: 'TERLALU_BANYAK', message: `Lebih dari ${MAKS_AMBIL * PER_AMBIL} baris` } }
}
