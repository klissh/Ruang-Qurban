-- ============================================================
-- MIGRATION 012: Pendaftaran online, antrean verifikasi, dan status pembayaran
-- ============================================================
-- Jalankan setelah 011, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Data lama tidak diubah.
-- Bucket foto bukti transfer dibuat terpisah: supabase/storage_bukti_transfer.sql
-- ============================================================
BEGIN;

-- ------------------------------------------------------------
-- 1. Pengaturan pendaftaran dan rekening per masjid. Bawaannya tertutup.
-- ------------------------------------------------------------
ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS pendaftaran_dibuka  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS harga_sapi_a        INTEGER CHECK (harga_sapi_a >= 0),
  ADD COLUMN IF NOT EXISTS harga_sapi_b        INTEGER CHECK (harga_sapi_b >= 0),
  ADD COLUMN IF NOT EXISTS harga_kambing       INTEGER CHECK (harga_kambing >= 0),
  ADD COLUMN IF NOT EXISTS info_rekening       TEXT,
  ADD COLUMN IF NOT EXISTS catatan_pendaftaran TEXT;

-- Baris tetap dibatasi policy "workspaces_update_super_admin" (004)
GRANT UPDATE (pendaftaran_dibuka, harga_sapi_a, harga_sapi_b, harga_kambing, info_rekening, catatan_pendaftaran)
  ON workspaces TO authenticated;

-- ------------------------------------------------------------
-- 2. Status pembayaran jamaah
-- ------------------------------------------------------------
ALTER TABLE jamaah
  ADD COLUMN IF NOT EXISTS nominal_tagihan   INTEGER NOT NULL DEFAULT 0 CHECK (nominal_tagihan >= 0),
  ADD COLUMN IF NOT EXISTS nominal_terbayar  INTEGER NOT NULL DEFAULT 0 CHECK (nominal_terbayar >= 0),
  ADD COLUMN IF NOT EXISTS status_bayar      VARCHAR(20) NOT NULL DEFAULT 'BELUM_BAYAR'
    CHECK (status_bayar IN ('BELUM_BAYAR', 'DP', 'LUNAS')),
  ADD COLUMN IF NOT EXISTS bukti_bayar_path  TEXT,
  ADD COLUMN IF NOT EXISTS diverifikasi_oleh VARCHAR(255),
  ADD COLUMN IF NOT EXISTS diverifikasi_pada TIMESTAMPTZ;

-- Path bukti wajib berada di folder masjidnya sendiri: signed URL dibuat dengan service_role,
-- jadi path milik masjid lain tidak boleh bisa disimpan di sini.
ALTER TABLE jamaah DROP CONSTRAINT IF EXISTS jamaah_bukti_bayar_path_check;
ALTER TABLE jamaah ADD CONSTRAINT jamaah_bukti_bayar_path_check
  CHECK (bukti_bayar_path ~ ('^' || id_workspace || '/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'));

-- Penjaga kolom (dari 011) mengenal kolom pembayaran.
-- diverifikasi_* sengaja tidak masuk daftar: hanya trigger di bawah yang mengisinya.
CREATE OR REPLACE FUNCTION jaga_kolom_jamaah()
RETURNS TRIGGER AS $$
DECLARE
  v_boleh TEXT[] := ARRAY['updated_at'];
BEGIN
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;

  -- kode_jamaah tidak ada di sini: hanya trg_jamaah_kode yang mengisinya
  IF public.has_perm('data_hewan') THEN
    v_boleh := v_boleh || ARRAY['deleted_at', 'id_hewan', 'nama_lengkap', 'atas_nama', 'no_hp', 'alamat_lengkap',
                                'metode_ambil', 'catatan_khusus',
                                'nominal_tagihan', 'nominal_terbayar', 'status_bayar', 'bukti_bayar_path'];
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

-- Nama dan waktu verifikasi ditentukan database, bukan klien
CREATE OR REPLACE FUNCTION isi_verifikasi_bayar()
RETURNS TRIGGER AS $$
BEGIN
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.diverifikasi_oleh := NULL;
    NEW.diverifikasi_pada := NULL;
    IF NEW.status_bayar = 'BELUM_BAYAR' AND NEW.nominal_terbayar = 0 THEN RETURN NEW; END IF;
  ELSIF (NEW.nominal_tagihan, NEW.nominal_terbayar, NEW.status_bayar)
      IS NOT DISTINCT FROM (OLD.nominal_tagihan, OLD.nominal_terbayar, OLD.status_bayar) THEN
    RETURN NEW;
  END IF;
  NEW.diverifikasi_oleh := (SELECT nama_lengkap FROM public.profiles WHERE id = auth.uid());
  NEW.diverifikasi_pada := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- Trigger BEFORE berjalan urut abjad: "verifikasi" harus setelah "jaga_kolom"
DROP TRIGGER IF EXISTS trg_jamaah_verifikasi_bayar ON jamaah;
CREATE TRIGGER trg_jamaah_verifikasi_bayar BEFORE INSERT OR UPDATE ON jamaah
  FOR EACH ROW EXECUTE FUNCTION isi_verifikasi_bayar();

-- ------------------------------------------------------------
-- 3. Antrean verifikasi. Data dari form publik berhenti di sini sampai disetujui panitia.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pendaftaran_masuk (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_workspace      UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  periode_id        UUID NOT NULL,
  kode_pendaftaran  VARCHAR(24) NOT NULL UNIQUE,
  jenis_pilihan     VARCHAR(20) NOT NULL CHECK (jenis_pilihan IN ('SAPI_A', 'SAPI_B', 'KAMBING')),
  nama_lengkap      VARCHAR(255) NOT NULL,
  atas_nama         VARCHAR(255),
  no_hp             VARCHAR(20) NOT NULL,
  alamat_lengkap    TEXT,
  metode_ambil      VARCHAR(20) NOT NULL DEFAULT 'DIANTAR'
    CHECK (metode_ambil IN ('DIANTAR', 'AMBIL_SENDIRI', 'DISEDEKAHKAN')),
  catatan_khusus    TEXT,
  nominal_transfer  INTEGER NOT NULL DEFAULT 0 CHECK (nominal_transfer >= 0),
  bukti_bayar_path  TEXT,
  status            VARCHAR(20) NOT NULL DEFAULT 'MENUNGGU' CHECK (status IN ('MENUNGGU', 'DISETUJUI', 'DITOLAK')),
  alasan_tolak      TEXT,
  id_jamaah_hasil   UUID REFERENCES jamaah(id) ON DELETE SET NULL,
  diproses_oleh     UUID REFERENCES profiles(id) ON DELETE SET NULL,
  diproses_nama     VARCHAR(255),
  diproses_pada     TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Satu FK komposit saja: FK kedua ke tabel yang sama membuat embed PostgREST ambigu (lihat 008)
  CONSTRAINT pendaftaran_periode_fkey FOREIGN KEY (periode_id, id_workspace)
    REFERENCES periode_qurban (id, id_workspace) ON DELETE RESTRICT,
  CONSTRAINT pendaftaran_bukti_bayar_path_check
    CHECK (bukti_bayar_path ~ ('^' || id_workspace || '/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'))
);
CREATE INDEX IF NOT EXISTS idx_pendaftaran_workspace_status
  ON pendaftaran_masuk (id_workspace, periode_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_pendaftaran_jamaah_hasil ON pendaftaran_masuk (id_jamaah_hasil);

DROP TRIGGER IF EXISTS trg_pendaftaran_updated_at ON pendaftaran_masuk;
CREATE TRIGGER trg_pendaftaran_updated_at BEFORE UPDATE ON pendaftaran_masuk
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE pendaftaran_masuk ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pendaftaran_masuk FROM PUBLIC, anon, authenticated;
GRANT SELECT ON pendaftaran_masuk TO authenticated;
-- Isian jamaah dan path bukti tidak bisa diubah panitia, hanya hasil verifikasinya
GRANT UPDATE (status, alasan_tolak, id_jamaah_hasil) ON pendaftaran_masuk TO authenticated;
GRANT ALL ON pendaftaran_masuk TO service_role;

DROP POLICY IF EXISTS "pendaftaran_select" ON pendaftaran_masuk;
CREATE POLICY "pendaftaran_select" ON pendaftaran_masuk FOR SELECT TO authenticated
  USING (id_workspace = get_my_workspace_id() AND has_perm('data_hewan'));
DROP POLICY IF EXISTS "pendaftaran_update" ON pendaftaran_masuk;
CREATE POLICY "pendaftaran_update" ON pendaftaran_masuk FOR UPDATE TO authenticated
  USING (id_workspace = get_my_workspace_id() AND has_perm('data_hewan') AND is_periode_aktif(periode_id));

-- Hanya MENUNGGU yang bisa diproses, sekali saja, dan pelakunya ditentukan database
CREATE OR REPLACE FUNCTION jaga_pendaftaran()
RETURNS TRIGGER AS $$
BEGIN
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;
  IF OLD.status <> 'MENUNGGU' OR NEW.status = 'MENUNGGU' THEN
    RAISE EXCEPTION 'Pendaftaran ini sudah diproses' USING ERRCODE = '42501';
  END IF;
  IF NEW.status = 'DITOLAK' AND (COALESCE(btrim(NEW.alasan_tolak), '') = '' OR NEW.id_jamaah_hasil IS NOT NULL) THEN
    RAISE EXCEPTION 'Penolakan wajib menyertakan alasan' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'DISETUJUI' AND NOT EXISTS (
    SELECT 1 FROM public.jamaah WHERE id = NEW.id_jamaah_hasil AND id_workspace = NEW.id_workspace AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Persetujuan wajib menghasilkan data jamaah' USING ERRCODE = '23514';
  END IF;
  NEW.diproses_oleh := auth.uid();
  NEW.diproses_nama := (SELECT nama_lengkap FROM public.profiles WHERE id = auth.uid());
  NEW.diproses_pada := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

DROP TRIGGER IF EXISTS trg_pendaftaran_jaga ON pendaftaran_masuk;
CREATE TRIGGER trg_pendaftaran_jaga BEFORE UPDATE ON pendaftaran_masuk
  FOR EACH ROW EXECUTE FUNCTION jaga_pendaftaran();

-- ------------------------------------------------------------
-- 4. Setujui dan tempatkan dalam satu transaksi: jamaah (dan hewan baru bila perlu) tercatat bersama
--    perubahan status, atau tidak sama sekali. p_id_hewan NULL = buat hewan baru.
--    Bukan SECURITY DEFINER: RLS dan penjaga kolom tetap berlaku. NULL = sudah diproses orang lain.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION setujui_pendaftaran(
  p_id UUID, p_id_hewan UUID, p_status_bayar TEXT, p_terbayar INTEGER
)
RETURNS JSONB AS $$
DECLARE
  d        public.pendaftaran_masuk;
  h        public.hewan;
  j        public.jamaah;
  v_awalan TEXT;
  v_nomor  TEXT;
  v_harga  INTEGER;
BEGIN
  -- Penyetuju kedua menunggu di kunci ini, lalu tidak lagi menemukan status MENUNGGU
  SELECT * INTO d FROM public.pendaftaran_masuk
    WHERE id = p_id AND status = 'MENUNGGU' AND id_workspace = public.get_my_workspace_id()
    FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;

  v_awalan := CASE d.jenis_pilihan WHEN 'SAPI_A' THEN 'SAPI-A' WHEN 'SAPI_B' THEN 'SAPI-B' ELSE 'KMB-' END;

  IF p_id_hewan IS NULL THEN
    -- Dua persetujuan "hewan baru" bersamaan mengantre, supaya nomornya tidak sama
    PERFORM pg_advisory_xact_lock(hashtextextended(d.periode_id::TEXT, 0));
    -- Hewan terhapus ikut dihitung supaya nomornya tidak dipakai ulang
    SELECT (COALESCE(max(substring(kode_resi FROM '\d+$')::INT), 0) + 1)::TEXT INTO v_nomor
      FROM public.hewan
      WHERE id_workspace = d.id_workspace AND periode_id = d.periode_id AND starts_with(kode_resi, v_awalan);
    -- Sama dengan generateKodeResi() di lib/utils.ts: SAPI-A01, KMB-001
    v_nomor := lpad(v_nomor, greatest(length(v_nomor), CASE d.jenis_pilihan WHEN 'KAMBING' THEN 3 ELSE 2 END), '0');
    INSERT INTO public.hewan (id_workspace, periode_id, kode_resi, kode_publik, jenis_hewan)
      VALUES (d.id_workspace, d.periode_id, v_awalan || v_nomor, '', CASE d.jenis_pilihan WHEN 'KAMBING' THEN 'KAMBING' ELSE 'SAPI' END)
      RETURNING * INTO h;
  ELSE
    SELECT * INTO h FROM public.hewan
      WHERE id = p_id_hewan AND id_workspace = d.id_workspace AND periode_id = d.periode_id AND deleted_at IS NULL
        AND starts_with(kode_resi, v_awalan) AND status IN ('TERDAFTAR', 'SAMPAI_MASJID', 'MENUNGGU_SEMBELIH')
      FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'hewan tujuan tidak sesuai pilihan jamaah atau sudah masuk proses sembelih' USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT CASE d.jenis_pilihan WHEN 'SAPI_A' THEN harga_sapi_a WHEN 'SAPI_B' THEN harga_sapi_b ELSE harga_kambing END
    INTO v_harga FROM public.workspaces WHERE id = d.id_workspace;

  INSERT INTO public.jamaah (id_workspace, periode_id, id_hewan, nama_lengkap, atas_nama, no_hp, alamat_lengkap,
                             metode_ambil, catatan_khusus, nominal_tagihan, nominal_terbayar, status_bayar, bukti_bayar_path)
    VALUES (d.id_workspace, d.periode_id, h.id, d.nama_lengkap, d.atas_nama, d.no_hp, d.alamat_lengkap,
            d.metode_ambil, d.catatan_khusus,
            -- Harga belum diatur: tagihan baru diketahui bila bendahara menyatakan lunas
            COALESCE(v_harga, CASE p_status_bayar WHEN 'LUNAS' THEN p_terbayar ELSE 0 END), p_terbayar, p_status_bayar, d.bukti_bayar_path)
    RETURNING * INTO j;

  UPDATE public.pendaftaran_masuk SET status = 'DISETUJUI', id_jamaah_hasil = j.id WHERE id = d.id;

  RETURN jsonb_build_object('id_jamaah', j.id, 'kode_jamaah', j.kode_jamaah, 'nama_lengkap', j.nama_lengkap,
                            'no_hp', j.no_hp, 'id_hewan', h.id, 'kode_resi', h.kode_resi, 'kode_publik', h.kode_publik);
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- ------------------------------------------------------------
-- 5. Hak akses eksplisit, lalu minta Data API memuat ulang skema
-- ------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON jamaah TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON jamaah, workspaces TO service_role;
REVOKE EXECUTE ON FUNCTION isi_verifikasi_bayar(), jaga_pendaftaran(),
  setujui_pendaftaran(UUID, UUID, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION isi_verifikasi_bayar(), jaga_pendaftaran(),
  setujui_pendaftaran(UUID, UUID, TEXT, INTEGER) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
