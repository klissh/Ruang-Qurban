-- ============================================================
-- MIGRATION 010: Fondasi lapangan dan integritas data
-- ============================================================
-- Jalankan setelah 009, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Data lama tidak diubah.
-- ============================================================
BEGIN;

-- ------------------------------------------------------------
-- 1. kode_jamaah permanen: nomor tidak bergeser setelah label dicetak
--    Jamaah baru atau pindahan mengisi nomor kosong terkecil di hewannya;
--    jamaah lain tidak pernah dinomori ulang.
-- ------------------------------------------------------------
DROP TRIGGER  IF EXISTS trg_jamaah_kode_jamaah_aiu ON jamaah;
DROP TRIGGER  IF EXISTS trg_jamaah_lepas_kode ON jamaah;
DROP FUNCTION IF EXISTS trg_jamaah_kode_jamaah();
DROP FUNCTION IF EXISTS recompute_kode_jamaah(UUID);
DROP FUNCTION IF EXISTS lepas_kode_jamaah();

CREATE OR REPLACE FUNCTION isi_kode_jamaah()
RETURNS TRIGGER AS $$
DECLARE
  v_kode  TEXT;
  v_jenis TEXT;
  v_nomor INT;
BEGIN
  -- Terhapus atau tanpa hewan: nomornya dilepas supaya bisa dipakai jamaah pengganti
  IF NEW.deleted_at IS NOT NULL OR NEW.id_hewan IS NULL THEN
    NEW.kode_jamaah := NULL;
    RETURN NEW;
  END IF;

  -- Masih di hewan yang sama: nomor lama melekat, apa pun yang dikirim klien
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id_hewan = OLD.id_hewan AND OLD.deleted_at IS NULL AND OLD.kode_jamaah IS NOT NULL THEN
      NEW.kode_jamaah := OLD.kode_jamaah;
      RETURN NEW;
    END IF;
  END IF;

  -- Baris hewan dikunci agar dua input bersamaan tidak mendapat nomor yang sama
  SELECT kode_resi, jenis_hewan INTO v_kode, v_jenis
    FROM public.hewan
    WHERE id = NEW.id_hewan AND id_workspace = NEW.id_workspace
    FOR UPDATE;

  -- Kambing 1:1. Saat ditukar, isi lamanya belum pindah; kelebihan ditolak cek_slot_hewan() di akhir transaksi
  IF v_jenis = 'KAMBING' THEN
    NEW.kode_jamaah := v_kode;
    RETURN NEW;
  END IF;

  SELECT min(n) INTO v_nomor
    FROM generate_series(1, 7) n
    WHERE NOT EXISTS (
      SELECT 1 FROM public.jamaah j
      WHERE j.id_hewan = NEW.id_hewan AND j.deleted_at IS NULL AND j.id <> NEW.id
        AND j.kode_jamaah = v_kode || '-' || n
    );
  IF v_kode IS NOT NULL AND v_nomor IS NULL THEN
    RAISE EXCEPTION 'Slot hewan penuh (maks. 7)' USING ERRCODE = '23514';
  END IF;

  NEW.kode_jamaah := v_kode || '-' || v_nomor;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Trigger BEFORE berjalan urut abjad: "kode" harus setelah "jaga_kolom"
DROP TRIGGER IF EXISTS trg_jamaah_kode ON jamaah;
CREATE TRIGGER trg_jamaah_kode BEFORE INSERT OR UPDATE ON jamaah
  FOR EACH ROW EXECUTE FUNCTION isi_kode_jamaah();

-- ------------------------------------------------------------
-- 2. Kolom penerimaan hewan, metode ambil, dan permintaan khusus
-- ------------------------------------------------------------
ALTER TABLE hewan
  ADD COLUMN IF NOT EXISTS sumber_hewan      VARCHAR(20) CHECK (sumber_hewan IN ('PEDAGANG', 'BAWA_SENDIRI')),
  ADD COLUMN IF NOT EXISTS status_penerimaan VARCHAR(25) NOT NULL DEFAULT 'BELUM_TIBA'
    CHECK (status_penerimaan IN ('BELUM_TIBA', 'TERVERIFIKASI', 'PERLU_KONFIRMASI', 'SALAH_ALAMAT')),
  ADD COLUMN IF NOT EXISTS nama_pengirim     VARCHAR(255),
  ADD COLUMN IF NOT EXISTS no_hp_pengirim    VARCHAR(20),
  ADD COLUMN IF NOT EXISTS ciri_fisik        TEXT,
  ADD COLUMN IF NOT EXISTS nametag_terpasang BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS waktu_tiba        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS diterima_oleh     VARCHAR(255);

ALTER TABLE jamaah
  ADD COLUMN IF NOT EXISTS metode_ambil   VARCHAR(20) NOT NULL DEFAULT 'DIANTAR'
    CHECK (metode_ambil IN ('DIANTAR', 'AMBIL_SENDIRI', 'DISEDEKAHKAN')),
  ADD COLUMN IF NOT EXISTS catatan_khusus TEXT;

-- ------------------------------------------------------------
-- 3. Penjaga kolom (dari 008) mengenal kolom baru
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION jaga_kolom_hewan()
RETURNS TRIGGER AS $$
DECLARE
  v_boleh  TEXT[] := ARRAY['updated_at'];
  v_data   BOOLEAN;
  v_status BOOLEAN;
BEGIN
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;
  v_data   := public.has_perm('data_hewan');
  v_status := public.has_perm('status');

  IF v_data THEN v_boleh := v_boleh || ARRAY['deleted_at']; END IF;
  IF v_status THEN v_boleh := v_boleh || ARRAY['status', 'url_dokumentasi']; END IF;
  IF v_data OR v_status THEN
    v_boleh := v_boleh || ARRAY['sumber_hewan', 'status_penerimaan', 'nama_pengirim', 'no_hp_pengirim',
                                'ciri_fisik', 'nametag_terpasang', 'waktu_tiba', 'diterima_oleh'];
  END IF;
  -- Check-in menaikkan status tepat satu tahap, juga oleh petugas data hewan
  IF v_data AND OLD.status = 'TERDAFTAR' AND NEW.status = 'SAMPAI_MASJID' AND NEW.status_penerimaan = 'TERVERIFIKASI' THEN
    v_boleh := v_boleh || ARRAY['status'];
  END IF;

  IF to_jsonb(NEW) - v_boleh IS DISTINCT FROM to_jsonb(OLD) - v_boleh THEN
    RAISE EXCEPTION 'Tidak punya izin mengubah kolom ini pada hewan' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

CREATE OR REPLACE FUNCTION jaga_kolom_jamaah()
RETURNS TRIGGER AS $$
DECLARE
  v_boleh TEXT[] := ARRAY['updated_at'];
BEGIN
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;

  -- kode_jamaah tidak ada di sini: hanya trg_jamaah_kode yang mengisinya
  IF public.has_perm('data_hewan') THEN
    v_boleh := v_boleh || ARRAY['deleted_at', 'id_hewan', 'nama_lengkap', 'atas_nama', 'no_hp', 'alamat_lengkap',
                                'metode_ambil', 'catatan_khusus'];
  END IF;
  -- Petugas status hanya boleh mengosongkan data antar (saat status hewan dimundurkan)
  IF public.has_perm('pengantaran') OR (
    public.has_perm('status') AND NEW.status_antar = 'BELUM_DIANTAR'
    AND num_nonnulls(NEW.waktu_antar, NEW.diantar_oleh, NEW.keterangan_gagal) = 0
  ) THEN
    v_boleh := v_boleh || ARRAY['status_antar', 'waktu_antar', 'diantar_oleh', 'keterangan_gagal'];
  END IF;

  IF to_jsonb(NEW) - v_boleh IS DISTINCT FROM to_jsonb(OLD) - v_boleh THEN
    RAISE EXCEPTION 'Tidak punya izin mengubah kolom ini pada jamaah' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- ------------------------------------------------------------
-- 4. Riwayat pengantaran: hanya bisa ditambah, tidak bisa diubah atau dihapus
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pengantaran_log (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_jamaah    UUID NOT NULL REFERENCES jamaah(id) ON DELETE CASCADE,
  id_workspace UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  id_user      UUID REFERENCES profiles(id) ON DELETE SET NULL,
  nama_user    VARCHAR(255),
  status_lama  VARCHAR(20),
  status_baru  VARCHAR(20) NOT NULL,
  kurir        VARCHAR(255),
  keterangan   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pengantaran_log_jamaah    ON pengantaran_log(id_jamaah);
CREATE INDEX IF NOT EXISTS idx_pengantaran_log_workspace ON pengantaran_log(id_workspace);

ALTER TABLE pengantaran_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pengantaran_log FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON pengantaran_log TO authenticated;
GRANT ALL ON pengantaran_log TO service_role;

DROP POLICY IF EXISTS "pengantaran_log_select" ON pengantaran_log;
CREATE POLICY "pengantaran_log_select" ON pengantaran_log FOR SELECT TO authenticated
  USING (id_workspace = get_my_workspace_id());
DROP POLICY IF EXISTS "pengantaran_log_insert" ON pengantaran_log;
CREATE POLICY "pengantaran_log_insert" ON pengantaran_log FOR INSERT TO authenticated
  WITH CHECK (id_workspace = get_my_workspace_id() AND has_perm('pengantaran')
    AND id_jamaah IN (SELECT id FROM jamaah WHERE id_workspace = get_my_workspace_id()));

-- ------------------------------------------------------------
-- 5. S3: pelaku dan waktu di kedua log ditentukan database, bukan klien.
--    Sengaja bukan SECURITY DEFINER: current_user harus tetap peran pemanggil.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION isi_pelaku_log()
RETURNS TRIGGER AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    NEW.id_user    := auth.uid();
    NEW.nama_user  := (SELECT nama_lengkap FROM public.profiles WHERE id = auth.uid());
    NEW.created_at := now();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

DROP TRIGGER IF EXISTS trg_status_log_pelaku ON status_log;
CREATE TRIGGER trg_status_log_pelaku BEFORE INSERT ON status_log
  FOR EACH ROW EXECUTE FUNCTION isi_pelaku_log();
DROP TRIGGER IF EXISTS trg_pengantaran_log_pelaku ON pengantaran_log;
CREATE TRIGGER trg_pengantaran_log_pelaku BEFORE INSERT ON pengantaran_log
  FOR EACH ROW EXECUTE FUNCTION isi_pelaku_log();

-- Petugas data hewan hanya boleh mencatat kenaikan status akibat check-in
DROP POLICY IF EXISTS "status_log_insert" ON status_log;
CREATE POLICY "status_log_insert" ON status_log FOR INSERT TO authenticated
  WITH CHECK (id_user = auth.uid()
    AND (has_perm('status')
      OR (has_perm('data_hewan') AND status_lama = 'TERDAFTAR' AND status_baru = 'SAMPAI_MASJID'))
    AND id_hewan IN (SELECT id FROM hewan WHERE id_workspace = get_my_workspace_id()));

-- ------------------------------------------------------------
-- 6. S1: hapus permanen hanya Super Admin. Hapus biasa memakai UPDATE deleted_at.
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "hewan_delete" ON hewan;
CREATE POLICY "hewan_delete" ON hewan FOR DELETE TO authenticated
  USING (id_workspace = get_my_workspace_id() AND is_periode_aktif(periode_id) AND get_my_role() = 'SUPER_ADMIN');
DROP POLICY IF EXISTS "jamaah_delete" ON jamaah;
CREATE POLICY "jamaah_delete" ON jamaah FOR DELETE TO authenticated
  USING (id_workspace = get_my_workspace_id() AND is_periode_aktif(periode_id) AND get_my_role() = 'SUPER_ADMIN');

-- ------------------------------------------------------------
-- 7. S4: link dokumentasi hanya Google Drive atau Google Photos.
--    Bila ada link lama yang melanggar, migrasi berhenti tanpa mengubah apa pun dan menyebut hewannya.
-- ------------------------------------------------------------
DO $$
DECLARE
  v_langgar TEXT;
BEGIN
  SELECT string_agg(kode_resi, ', ') INTO v_langgar FROM (
    SELECT kode_resi FROM hewan
    WHERE url_dokumentasi <> '' AND url_dokumentasi !~ '^https://(drive\.google\.com|photos\.app\.goo\.gl|photos\.google\.com)/'
    LIMIT 20
  ) x;
  IF v_langgar IS NOT NULL THEN
    RAISE EXCEPTION 'Perbaiki dulu link dokumentasi yang bukan Google Drive/Photos pada: %', v_langgar;
  END IF;
END $$;

ALTER TABLE hewan DROP CONSTRAINT IF EXISTS hewan_url_dokumentasi_google;
ALTER TABLE hewan ADD CONSTRAINT hewan_url_dokumentasi_google CHECK (
  url_dokumentasi IS NULL OR url_dokumentasi = ''
  OR url_dokumentasi ~ '^https://(drive\.google\.com|photos\.app\.goo\.gl|photos\.google\.com)/'
);

-- ------------------------------------------------------------
-- 8. Hak EXECUTE fungsi baru, lalu minta Data API memuat ulang skema
-- ------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION isi_kode_jamaah(), isi_pelaku_log() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION isi_kode_jamaah(), isi_pelaku_log() TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
