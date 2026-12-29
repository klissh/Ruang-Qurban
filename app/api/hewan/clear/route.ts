import { NextResponse } from 'next/server'
import { dbErrorResponse, requireApiAccess } from '@/lib/access'

/**
 * DELETE /api/hewan/clear
 * Hapus SEMUA data hewan + jamaah di periode aktif workspace (termasuk soft-deleted).
 * Periode arsip dilindungi RLS. Hanya boleh dilakukan oleh SUPER_ADMIN.
 */
export async function DELETE() {
  const { access, response } = await requireApiAccess('super_admin')
  if (response) return response
  const { supabase, workspaceId } = access

  // Jamaah dulu: menghapus hewan lebih dulu akan menyisakan jamaah tanpa hewan
  const { count: jamaahDeleted, error: jamaahErr } = await supabase
    .from('jamaah')
    .delete({ count: 'exact' })
    .eq('id_workspace', workspaceId)
  if (jamaahErr) return dbErrorResponse(jamaahErr, 'Gagal hapus jamaah')

  const { count: hewanDeleted, error: hewanErr } = await supabase
    .from('hewan')
    .delete({ count: 'exact' })
    .eq('id_workspace', workspaceId)
  if (hewanErr) return dbErrorResponse(hewanErr, 'Gagal hapus hewan')

  return NextResponse.json({ deleted: hewanDeleted ?? 0, jamaahDeleted: jamaahDeleted ?? 0 })
}
