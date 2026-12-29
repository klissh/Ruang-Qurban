import { z } from 'zod'
import { PERMISSION_KEYS } from '@/lib/permissions'

// Kunci yang tidak dikirim dianggap "none"; kunci tak dikenal dibuang
export const roleSchema = z.object({
  nama: z.string().trim().min(1, 'Nama role wajib diisi').max(100),
  permissions: z.partialRecord(z.enum(PERMISSION_KEYS), z.enum(['full', 'visitor', 'none'])).default({}),
})
