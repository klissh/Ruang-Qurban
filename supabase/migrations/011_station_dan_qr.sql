-- ============================================================
-- MIGRATION 011: Station Belakang-Depan, checklist bagian, packing, dan token QR
-- ============================================================
-- Jalankan setelah 010, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Data lama tidak diubah, hanya diberi token QR.
-- ============================================================
BEGIN;

-- ------------------------------------------------------------
-- 1. Status hewan: 8 tahap menjadi 10. Kedelapan nilai lama tetap berlaku.
-- ------------------------------------------------------------
ALTER TABLE hewan DROP CONSTRAINT IF EXISTS hewan_status_check;
ALTER TABLE hewan ADD CONSTRAINT hewan_status_check
  CHECK (status IN (
    'TERDAFTAR', 'SAMPAI_MASJID', 'MENUNGGU_SEMBELIH', 'DIPANGGIL', 'SEDANG_DISEMBELIH',
    'SUDAH_DISEMBELIH', 'PENGULITAN', 'PENCACAHAN', 'PACKING', 'SELESAI'
  ));

-- ------------------------------------------------------------
-- 2. Kolom baru
--    Token QR = 24 digit heksadesimal acak. gen_random_uuid() memakai pembangkit acak kriptografis
--    yang sama dengan gen_random_bytes(), tetapi tidak bergantung pada letak ekstensi pgcrypto.
--    DEFAULT dihitung per baris, jadi baris lama langsung mendapat token yang berbeda-beda.
-- ------------------------------------------------------------
ALTER TABLE hewan
  ADD COLUMN IF NOT EXISTS qr_token VARCHAR(32) NOT NULL
    DEFAULT right(replace(gen_random_uuid()::TEXT, '-', ''), 24)
    CONSTRAINT hewan_qr_token_format CHECK (qr_token ~ '^[0-9a-f]{24}$'),
  ADD COLUMN IF NOT EXISTS bagian_terverifikasi JSONB NOT NULL
    DEFAULT '{"kepala":false,"kaki":false,"buntut":false,"kulit_jeroan":false,"karkas":false}'::JSONB,
  ADD COLUMN IF NOT EXISTS dipanggil_pada TIMESTAMPTZ;

ALTER TABLE jamaah
  ADD COLUMN IF NOT EXISTS qr_token VARCHAR(32) NOT NULL
    DEFAULT right(replace(gen_random_uuid()::TEXT, '-', ''), 24)
    CONSTRAINT jamaah_qr_token_format CHECK (qr_token ~ '^[0-9a-f]{24}$'),
  ADD COLUMN IF NOT EXISTS sudah_dipacking BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS waktu_packing   TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS dipacking_oleh  VARCHAR(255);

CREATE UNIQUE INDEX IF NOT EXISTS idx_hewan_qr_token  ON hewan(qr_token);
CREATE UNIQUE INDEX IF NOT EXISTS idx_jamaah_qr_token ON jamaah(qr_token);

-- Tepat lima bagian, semuanya benar/salah
ALTER TABLE hewan DROP CONSTRAINT IF EXISTS hewan_bagian_terverifikasi_check;
ALTER TABLE hewan ADD CONSTRAINT hewan_bagian_terverifikasi_check CHECK (
  bagian_terverifikasi ?& ARRAY['kepala', 'kaki', 'buntut', 'kulit_jeroan', 'karkas']
  AND bagian_terverifikasi - ARRAY['kepala', 'kaki', 'buntut', 'kulit_jeroan', 'karkas'] = '{}'::JSONB
  AND jsonb_typeof(bagian_terverifikasi->'kepala') = 'boolean'
  AND jsonb_typeof(bagian_terverifikasi->'kaki') = 'boolean'
  AND jsonb_typeof(bagian_terverifikasi->'buntut') = 'boolean'
  AND jsonb_typeof(bagian_terverifikasi->'kulit_jeroan') = 'boolean'
  AND jsonb_typeof(bagian_terverifikasi->'karkas') = 'boolean'
);

-- ------------------------------------------------------------
-- 3. Penjaga kolom (dari 010) mengenal kolom baru.
--    qr_token sengaja tidak masuk daftar mana pun, jadi tidak bisa diubah siapa pun yang login.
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
  IF v_status THEN
    v_boleh := v_boleh || ARRAY['status', 'url_dokumentasi', 'bagian_terverifikasi', 'dipanggil_pada'];
  END IF;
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
  IF public.has_perm('status') THEN
    v_boleh := v_boleh || ARRAY['sudah_dipacking', 'waktu_packing', 'dipacking_oleh'];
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
-- 4. Jamaah pindah hewan: tanda kantongnya batal, karena label lama memakai kode hewan sebelumnya
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION lepas_packing()
RETURNS TRIGGER AS $$
BEGIN
  NEW.sudah_dipacking := false;
  NEW.waktu_packing   := NULL;
  NEW.dipacking_oleh  := NULL;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- Trigger BEFORE berjalan urut abjad: "lepas_packing" harus setelah "jaga_kolom"
DROP TRIGGER IF EXISTS trg_jamaah_lepas_packing ON jamaah;
CREATE TRIGGER trg_jamaah_lepas_packing BEFORE UPDATE ON jamaah
  FOR EACH ROW WHEN (OLD.id_hewan IS DISTINCT FROM NEW.id_hewan)
  EXECUTE FUNCTION lepas_packing();

-- ------------------------------------------------------------
-- 5. Centang satu bagian dalam satu UPDATE, supaya dua petugas yang mencentang bersamaan
--    tidak saling menimpa. Bukan SECURITY DEFINER: RLS dan penjaga kolom tetap berlaku.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION tandai_bagian(p_hewan UUID, p_bagian TEXT, p_nilai BOOLEAN)
RETURNS JSONB AS $$
  UPDATE public.hewan
  SET bagian_terverifikasi = jsonb_set(bagian_terverifikasi, ARRAY[p_bagian], to_jsonb(p_nilai))
  WHERE id = p_hewan AND status = 'PENGULITAN' AND deleted_at IS NULL
    AND id_workspace = public.get_my_workspace_id()
  RETURNING bagian_terverifikasi;
$$ LANGUAGE sql SET search_path = '';

-- ------------------------------------------------------------
-- 6. Hak akses eksplisit, lalu minta Data API memuat ulang skema
-- ------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON hewan, jamaah TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON hewan, jamaah TO service_role;
REVOKE EXECUTE ON FUNCTION lepas_packing(), tandai_bagian(UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION lepas_packing(), tandai_bagian(UUID, TEXT, BOOLEAN) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
