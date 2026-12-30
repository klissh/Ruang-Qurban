-- ============================================================
-- MIGRATION 016: Keterangan porsi daging per paket
-- ============================================================
-- Jalankan setelah 015, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Hanya menambah kolom, jadi kode Sprint 6.3 yang masih terpasang tetap jalan.
-- ============================================================
BEGIN;

SET LOCAL search_path = public, pg_temp;

ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS porsi_sapi    TEXT,  -- mis. "2 kg daging + 5 kantong"
  ADD COLUMN IF NOT EXISTS porsi_kambing TEXT;  -- mis. "1/3 bagian daging"

-- Lebih dari 200 karakter tidak disalin karena melewati batas isian Pengaturan dan akan menahan tombol Simpan.
-- Yang panjang tetap tampil ke jamaah: aplikasi memakai info_porsi selama porsi_sapi kosong.
UPDATE workspaces SET porsi_sapi = btrim(info_porsi)
  WHERE porsi_sapi IS NULL AND btrim(info_porsi) <> '' AND char_length(btrim(info_porsi)) <= 200;

-- Baris tetap dibatasi policy "workspaces_update_super_admin" (004) dan "demo_tanpa_update" (013)
GRANT UPDATE (porsi_sapi, porsi_kambing) ON workspaces TO authenticated;

COMMIT;
