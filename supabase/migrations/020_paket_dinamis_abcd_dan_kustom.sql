-- ============================================================
-- MIGRATION 020: Paket qurban dinamis (bawaan A, B, C, D dan paket kustom E sampai Z)
-- ============================================================
-- Jalankan setelah 019, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang: paket yang sudah ada tidak pernah ditimpa.
-- Nomor hewan (KMB-001), kode lacak, jamaah, dan pembayaran yang sudah ada tidak diubah.
-- Kolom paket lama di workspaces dibiarkan supaya kode sebelumnya tetap jalan; perubahannya diteruskan ke paket bawaan.
-- ============================================================
BEGIN;

-- ------------------------------------------------------------
-- 1. Tabel paket. Sifatnya (jenis, cara hitung, kedatangan, surplus, slot) terkunci pada salah satu dari empat pola.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS paket_qurban (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_workspace     UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kode_huruf       CHAR(1) NOT NULL CHECK (kode_huruf ~ '^[A-Z]$'),
  pola_paket       TEXT NOT NULL CHECK (pola_paket IN ('SAPI_MASJID', 'SAPI_TITIP', 'KAMBING_MASJID', 'KAMBING_TITIP')),
  jenis_hewan      TEXT NOT NULL CHECK (jenis_hewan IN ('SAPI', 'KAMBING')),
  model_harga      TEXT NOT NULL CHECK (model_harga IN ('PER_ORANG', 'PER_EKOR')),
  butuh_kedatangan BOOLEAN NOT NULL,
  ikut_surplus     BOOLEAN NOT NULL,
  max_slot         INTEGER NOT NULL,
  nama             TEXT NOT NULL CHECK (btrim(nama) <> '' AND length(nama) <= 60),
  deskripsi        TEXT CHECK (length(deskripsi) <= 120),
  harga            INTEGER NOT NULL DEFAULT 0 CHECK (harga BETWEEN 0 AND 999999999),
  porsi            TEXT CHECK (length(porsi) <= 200),
  aktif            BOOLEAN NOT NULL DEFAULT true,
  is_default       BOOLEAN NOT NULL DEFAULT false,
  urutan           INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id_workspace, kode_huruf),
  CONSTRAINT paket_qurban_sifat_pola_check CHECK (
    jenis_hewan = split_part(pola_paket, '_', 1)
    AND model_harga = CASE pola_paket WHEN 'SAPI_MASJID' THEN 'PER_ORANG' ELSE 'PER_EKOR' END
    AND butuh_kedatangan = (pola_paket IN ('SAPI_TITIP', 'KAMBING_TITIP'))
    AND ikut_surplus = (pola_paket = 'SAPI_MASJID')
    AND max_slot = CASE jenis_hewan WHEN 'SAPI' THEN 7 ELSE 1 END)
);
CREATE INDEX IF NOT EXISTS idx_paket_qurban_urutan ON paket_qurban (id_workspace, urutan, kode_huruf);

-- Sifat paket diisi dari polanya. SECURITY DEFINER: pemakaian dihitung utuh, tidak tersaring RLS pemanggil.
CREATE OR REPLACE FUNCTION jaga_paket_qurban()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('paket_qurban' || NEW.id_workspace, 0));
    IF (SELECT count(*) FROM public.paket_qurban WHERE id_workspace = NEW.id_workspace) >= 12 THEN
      RAISE EXCEPTION 'maksimal 12 paket untuk satu masjid' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_OP = 'DELETE' OR NEW.kode_huruf <> OLD.kode_huruf OR NEW.pola_paket <> OLD.pola_paket OR NEW.id_workspace <> OLD.id_workspace THEN
    -- Seluruh masjid sedang dihapus: paketnya memang ikut
    IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM public.workspaces WHERE id = OLD.id_workspace) THEN RETURN OLD; END IF;
    IF OLD.is_default THEN
      RAISE EXCEPTION 'paket bawaan % tidak bisa dihapus atau diganti jenisnya, matikan saja bila tidak ditawarkan', OLD.kode_huruf USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM public.hewan WHERE id_paket = OLD.id) OR EXISTS (SELECT 1 FROM public.pendaftaran_masuk WHERE id_paket = OLD.id) THEN
      RAISE EXCEPTION 'paket % sudah dipakai di data hewan atau pendaftaran, jadi tidak bisa dihapus atau diganti jenisnya', OLD.kode_huruf USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  END IF;
  NEW.jenis_hewan      := split_part(NEW.pola_paket, '_', 1);
  NEW.model_harga      := CASE NEW.pola_paket WHEN 'SAPI_MASJID' THEN 'PER_ORANG' ELSE 'PER_EKOR' END;
  NEW.butuh_kedatangan := NEW.pola_paket IN ('SAPI_TITIP', 'KAMBING_TITIP');
  NEW.ikut_surplus     := NEW.pola_paket = 'SAPI_MASJID';
  NEW.max_slot         := CASE NEW.jenis_hewan WHEN 'SAPI' THEN 7 ELSE 1 END;
  NEW.updated_at       := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_jaga_paket_qurban ON paket_qurban;
CREATE TRIGGER trg_jaga_paket_qurban BEFORE INSERT OR UPDATE OR DELETE ON paket_qurban
  FOR EACH ROW EXECUTE FUNCTION jaga_paket_qurban();

-- ------------------------------------------------------------
-- 2. RLS: anggota membaca paket masjidnya, hanya super admin yang mengubah, demo hanya baca, anon tidak punya akses
-- ------------------------------------------------------------
ALTER TABLE paket_qurban ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "paket_select" ON paket_qurban;
CREATE POLICY "paket_select" ON paket_qurban FOR SELECT TO authenticated
  USING (id_workspace = (SELECT get_my_workspace_id()));
DROP POLICY IF EXISTS "paket_insert_super_admin" ON paket_qurban;
CREATE POLICY "paket_insert_super_admin" ON paket_qurban FOR INSERT TO authenticated
  WITH CHECK (id_workspace = (SELECT get_my_workspace_id()) AND (SELECT get_my_role()) = 'SUPER_ADMIN');
DROP POLICY IF EXISTS "paket_update_super_admin" ON paket_qurban;
CREATE POLICY "paket_update_super_admin" ON paket_qurban FOR UPDATE TO authenticated
  USING (id_workspace = (SELECT get_my_workspace_id()) AND (SELECT get_my_role()) = 'SUPER_ADMIN');
DROP POLICY IF EXISTS "paket_delete_super_admin" ON paket_qurban;
CREATE POLICY "paket_delete_super_admin" ON paket_qurban FOR DELETE TO authenticated
  USING (id_workspace = (SELECT get_my_workspace_id()) AND (SELECT get_my_role()) = 'SUPER_ADMIN');

DROP POLICY IF EXISTS "demo_tanpa_insert" ON paket_qurban;
CREATE POLICY "demo_tanpa_insert" ON paket_qurban AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT (SELECT di_demo()));
DROP POLICY IF EXISTS "demo_tanpa_update" ON paket_qurban;
CREATE POLICY "demo_tanpa_update" ON paket_qurban AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT (SELECT di_demo()));
DROP POLICY IF EXISTS "demo_tanpa_delete" ON paket_qurban;
CREATE POLICY "demo_tanpa_delete" ON paket_qurban AS RESTRICTIVE FOR DELETE TO authenticated USING (NOT (SELECT di_demo()));

REVOKE ALL ON paket_qurban FROM PUBLIC, anon, authenticated;
-- is_default dan sifat turunan pola tidak pernah dikirim aplikasi
GRANT SELECT, DELETE,
      INSERT (id_workspace, kode_huruf, pola_paket, nama, deskripsi, harga, porsi, aktif, urutan),
      UPDATE (kode_huruf, pola_paket, nama, deskripsi, harga, porsi, aktif, urutan) ON paket_qurban TO authenticated;
GRANT ALL ON paket_qurban TO service_role;

-- ------------------------------------------------------------
-- 3. Paket bawaan A sampai D untuk tiap masjid, dari pengaturan lamanya bila ada
-- ------------------------------------------------------------
-- Internal. Kambing lama hanya punya satu pengaturan: C bila paket masjid, D bila penitipan. NULL = tidak diatur di sana.
CREATE OR REPLACE FUNCTION pengaturan_paket_lama(w public.workspaces)
RETURNS TABLE (huruf TEXT, aktif BOOLEAN, harga INTEGER, porsi TEXT) AS $$
  SELECT x.huruf, x.aktif, CASE WHEN x.harga > 999999999 THEN 999999999 ELSE x.harga END, left(NULLIF(btrim(x.porsi), ''), 200) FROM (VALUES
    ('A', w.sapi_a_aktif, w.harga_sapi_a, w.porsi_sapi),
    ('B', w.sapi_b_aktif, w.harga_sapi_b, w.porsi_sapi),
    ('C', w.kambing_aktif AND NOT w.kambing_is_penitipan, CASE WHEN NOT w.kambing_is_penitipan THEN w.harga_kambing END, w.porsi_kambing),
    ('D', w.kambing_aktif AND w.kambing_is_penitipan,     CASE WHEN w.kambing_is_penitipan THEN w.harga_kambing END,     w.porsi_kambing)
  ) x(huruf, aktif, harga, porsi);
$$ LANGUAGE sql IMMUTABLE SET search_path = '';

CREATE OR REPLACE FUNCTION seed_default_paket_workspace(p_workspace_id UUID)
RETURNS VOID AS $$
  INSERT INTO public.paket_qurban (id_workspace, kode_huruf, pola_paket, nama, deskripsi, harga, porsi, aktif, is_default)
  SELECT w.id, b.huruf, b.pola, b.nama, b.deskripsi, COALESCE(l.harga, 0), l.porsi,
         CASE
           -- Masjid yang belum mengatur apa pun: keempatnya ditawarkan
           WHEN COALESCE(w.harga_sapi_a, w.harga_sapi_b, w.harga_kambing) IS NULL AND NOT w.pendaftaran_dibuka THEN true
           -- Sedang dibuka tetapi harganya belum diatur: dimatikan, supaya Rp 0 tidak tampil sebagai gratis
           ELSE l.aktif AND (l.harga IS NOT NULL OR NOT w.pendaftaran_dibuka)
         END, true
    FROM public.workspaces w
      CROSS JOIN (VALUES
        ('A', 'SAPI_MASJID',    'Sapi Paket Masjid',         'Patungan 1/7 sapi yang disediakan masjid'),
        ('B', 'SAPI_TITIP',     'Sapi Penitipan Sendiri',    'Titip sapi sendiri, biaya pemotongan per ekor'),
        ('C', 'KAMBING_MASJID', 'Kambing Paket Masjid',      'Kambing disediakan masjid'),
        ('D', 'KAMBING_TITIP',  'Kambing Penitipan Sendiri', 'Titip kambing sendiri, biaya pemotongan per ekor')
      ) b(huruf, pola, nama, deskripsi)
      JOIN LATERAL public.pengaturan_paket_lama(w) l ON l.huruf = b.huruf
    WHERE w.id = p_workspace_id
      AND NOT EXISTS (SELECT 1 FROM public.paket_qurban p WHERE p.id_workspace = w.id AND p.kode_huruf = b.huruf)
    ORDER BY b.huruf;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = '';

-- Masjid baru langsung punya A sampai D. Kode aplikasi lama yang masih terpasang menulis ke kolom workspaces,
-- jadi yang berubah di sana diteruskan ke paket bawaan. Kode baru tidak pernah menulis kolom itu.
CREATE OR REPLACE FUNCTION paket_ikuti_workspace()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.seed_default_paket_workspace(NEW.id);
  ELSE
    UPDATE public.paket_qurban p
      SET aktif = CASE WHEN b.aktif IS DISTINCT FROM l.aktif THEN b.aktif ELSE p.aktif END,
          harga = CASE WHEN b.harga IS DISTINCT FROM l.harga THEN COALESCE(b.harga, p.harga) ELSE p.harga END,
          porsi = CASE WHEN b.porsi IS DISTINCT FROM l.porsi THEN b.porsi ELSE p.porsi END
      FROM public.pengaturan_paket_lama(NEW) b JOIN public.pengaturan_paket_lama(OLD) l ON l.huruf = b.huruf
      WHERE p.id_workspace = NEW.id AND p.is_default AND p.kode_huruf = b.huruf
        AND (b.aktif, b.harga, b.porsi) IS DISTINCT FROM (l.aktif, l.harga, l.porsi);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_workspace_paket_bawaan ON workspaces;
CREATE TRIGGER trg_workspace_paket_bawaan AFTER INSERT ON workspaces
  FOR EACH ROW EXECUTE FUNCTION paket_ikuti_workspace();
DROP TRIGGER IF EXISTS trg_workspace_paket_ikuti ON workspaces;
CREATE TRIGGER trg_workspace_paket_ikuti AFTER UPDATE OF sapi_a_aktif, sapi_b_aktif, kambing_aktif, kambing_is_penitipan,
    harga_sapi_a, harga_sapi_b, harga_kambing, porsi_sapi, porsi_kambing ON workspaces
  FOR EACH ROW EXECUTE FUNCTION paket_ikuti_workspace();

SELECT seed_default_paket_workspace(id) FROM workspaces;

-- ------------------------------------------------------------
-- 4. Hewan dan pendaftaran menunjuk paketnya
-- ------------------------------------------------------------
-- Paket untuk data yang hanya menyebut jenis dan hurufnya. Tanpa huruf yang dikenal: sapi masuk A, kambing masuk C atau D sesuai label lama.
CREATE OR REPLACE FUNCTION tebak_paket(p_workspace_id UUID, p_jenis TEXT, p_huruf TEXT)
RETURNS UUID AS $$
  SELECT p.id FROM public.paket_qurban p JOIN public.workspaces w ON w.id = p.id_workspace
    WHERE p.id_workspace = p_workspace_id AND p.jenis_hewan = p_jenis
      AND p.kode_huruf IN (p_huruf, CASE WHEN p_jenis = 'SAPI' THEN 'A' WHEN w.kambing_is_penitipan THEN 'D' ELSE 'C' END)
    ORDER BY (p.kode_huruf = p_huruf) IS TRUE DESC LIMIT 1;
$$ LANGUAGE sql STABLE SET search_path = '';

ALTER TABLE hewan
  ADD COLUMN IF NOT EXISTS tipe     CHAR(1),
  ADD COLUMN IF NOT EXISTS id_paket UUID REFERENCES paket_qurban(id);
ALTER TABLE hewan DROP CONSTRAINT IF EXISTS hewan_tipe_check;
ALTER TABLE hewan ADD CONSTRAINT hewan_tipe_check CHECK (tipe IS NULL OR tipe ~ '^[A-Z]$');
CREATE INDEX IF NOT EXISTS idx_hewan_paket ON hewan (id_workspace, id_paket);

UPDATE hewan h SET id_paket = p.id, tipe = p.kode_huruf
  FROM paket_qurban p
  WHERE h.id_paket IS NULL AND p.id = tebak_paket(h.id_workspace, h.jenis_hewan, substring(h.kode_resi FROM '^(?:SAPI|KMB)-([A-Z])'));

CREATE OR REPLACE FUNCTION isi_paket_hewan()
RETURNS TRIGGER AS $$
BEGIN
  NEW.id_paket := COALESCE(NEW.id_paket,
    public.tebak_paket(NEW.id_workspace, NEW.jenis_hewan, substring(NEW.kode_resi FROM '^(?:SAPI|KMB)-([A-Z])')));
  SELECT kode_huruf INTO NEW.tipe FROM public.paket_qurban
    WHERE id = NEW.id_paket AND id_workspace = NEW.id_workspace AND jenis_hewan = NEW.jenis_hewan;
  IF NOT FOUND THEN RAISE EXCEPTION 'paket hewan tidak ditemukan atau tidak sesuai jenisnya' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

DROP TRIGGER IF EXISTS trg_hewan_isi_paket ON hewan;
CREATE TRIGGER trg_hewan_isi_paket BEFORE INSERT ON hewan FOR EACH ROW EXECUTE FUNCTION isi_paket_hewan();

ALTER TABLE pendaftaran_masuk
  ADD COLUMN IF NOT EXISTS id_paket            UUID REFERENCES paket_qurban(id),
  ADD COLUMN IF NOT EXISTS kode_paket_snapshot CHAR(1),
  ADD COLUMN IF NOT EXISTS nama_paket_snapshot TEXT;
CREATE INDEX IF NOT EXISTS idx_pendaftaran_paket ON pendaftaran_masuk (id_paket);

ALTER TABLE pendaftaran_masuk DROP CONSTRAINT IF EXISTS pendaftaran_masuk_jenis_pilihan_check;
ALTER TABLE pendaftaran_masuk DROP CONSTRAINT IF EXISTS pendaftaran_jumlah_nama_check;
UPDATE pendaftaran_masuk d
  SET id_paket = p.id, jenis_pilihan = p.jenis_hewan || '_' || p.kode_huruf, kode_paket_snapshot = p.kode_huruf, nama_paket_snapshot = p.nama
  FROM paket_qurban p
  WHERE d.id_paket IS NULL
    AND p.id = tebak_paket(d.id_workspace, split_part(d.jenis_pilihan, '_', 1), NULLIF(split_part(d.jenis_pilihan, '_', 2), ''));
ALTER TABLE pendaftaran_masuk ADD CONSTRAINT pendaftaran_masuk_jenis_pilihan_check CHECK (jenis_pilihan ~ '^(SAPI|KAMBING)_[A-Z]$');
-- Sama dengan 014. Batas 5 hanya untuk pendaftaran kambing lama; yang baru dibatasi satu nama oleh API.
ALTER TABLE pendaftaran_masuk ADD CONSTRAINT pendaftaran_jumlah_nama_check
  CHECK (CASE WHEN jsonb_typeof(daftar_pengqurban) = 'array'
              THEN jumlah_slot = greatest(jsonb_array_length(daftar_pengqurban), 1) ELSE false END
         AND (NOT starts_with(jenis_pilihan, 'KAMBING') OR jumlah_slot <= 5));

-- Nama dan huruf paket dicatat saat mendaftar. Kode lama hanya mengirim 'SAPI_A', 'SAPI_B', atau 'KAMBING'.
CREATE OR REPLACE FUNCTION isi_paket_pendaftaran()
RETURNS TRIGGER AS $$
DECLARE
  v_huruf TEXT := NULLIF(split_part(NEW.jenis_pilihan, '_', 2), '');
  p       public.paket_qurban;
BEGIN
  NEW.id_paket := COALESCE(NEW.id_paket, public.tebak_paket(NEW.id_workspace, split_part(NEW.jenis_pilihan, '_', 1), v_huruf));
  SELECT * INTO p FROM public.paket_qurban WHERE id = NEW.id_paket AND id_workspace = NEW.id_workspace;
  IF NOT FOUND OR p.kode_huruf <> v_huruf OR p.jenis_hewan <> split_part(NEW.jenis_pilihan, '_', 1) THEN
    RAISE EXCEPTION 'paket pendaftaran tidak dikenal' USING ERRCODE = '23514';
  END IF;
  NEW.jenis_pilihan       := p.jenis_hewan || '_' || p.kode_huruf;
  NEW.kode_paket_snapshot := p.kode_huruf;
  NEW.nama_paket_snapshot := p.nama;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

DROP TRIGGER IF EXISTS trg_pendaftaran_isi_paket ON pendaftaran_masuk;
CREATE TRIGGER trg_pendaftaran_isi_paket BEFORE INSERT ON pendaftaran_masuk FOR EACH ROW EXECUTE FUNCTION isi_paket_pendaftaran();

-- ------------------------------------------------------------
-- 5. Nomor hewan per paket: SAPI-A01, SAPI-E01, KMB-C01. Nomor lama KMB-001 tetap berlaku.
-- ------------------------------------------------------------
DROP FUNCTION IF EXISTS generate_next_kode_resi(UUID, UUID, VARCHAR, VARCHAR);
CREATE FUNCTION generate_next_kode_resi(p_workspace_id UUID, p_periode_id UUID, p_jenis VARCHAR, p_tipe VARCHAR)
RETURNS TEXT AS $$
DECLARE
  v_awalan TEXT := CASE p_jenis WHEN 'SAPI' THEN 'SAPI-' WHEN 'KAMBING' THEN 'KMB-' END || p_tipe;
  v_nomor  TEXT;
BEGIN
  IF v_awalan IS NULL OR p_tipe !~ '^[A-Z]$' THEN
    RAISE EXCEPTION 'Jenis atau tipe hewan tidak dikenal' USING ERRCODE = 'P0001';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_periode_id::TEXT, 0));

  WITH pakai AS (
    SELECT substring(kode_resi FROM '\d+$')::INT AS n FROM public.hewan
      WHERE id_workspace = p_workspace_id AND periode_id = p_periode_id AND deleted_at IS NULL
        AND starts_with(kode_resi, v_awalan)
  )
  SELECT min(i)::TEXT INTO v_nomor FROM generate_series(1, (SELECT count(*) FROM pakai) + 1) i
    WHERE NOT EXISTS (SELECT 1 FROM pakai WHERE n = i);
  RETURN v_awalan || lpad(v_nomor, greatest(length(v_nomor), 2), '0');
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- Nomor dan hewannya dibuat dalam satu transaksi. Bukan SECURITY DEFINER: RLS hewan dan paket tetap berlaku.
CREATE OR REPLACE FUNCTION buat_hewan_baru(p_periode_id UUID, p_id_paket UUID)
RETURNS JSONB AS $$
DECLARE
  p public.paket_qurban;
  h public.hewan;
BEGIN
  SELECT * INTO p FROM public.paket_qurban WHERE id = p_id_paket AND id_workspace = public.get_my_workspace_id();
  IF NOT FOUND THEN RAISE EXCEPTION 'Paket tidak ditemukan' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.hewan (id_workspace, periode_id, kode_resi, kode_publik, jenis_hewan, id_paket)
    VALUES (p.id_workspace, p_periode_id, public.generate_next_kode_resi(p.id_workspace, p_periode_id, p.jenis_hewan, p.kode_huruf), '', p.jenis_hewan, p.id)
    RETURNING * INTO h;
  RETURN to_jsonb(h);
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- Bentuk lama, untuk kode aplikasi sebelum 020
CREATE OR REPLACE FUNCTION buat_hewan_baru(p_periode_id UUID, p_jenis VARCHAR, p_tipe_sapi VARCHAR DEFAULT 'A')
RETURNS JSONB AS $$
  SELECT public.buat_hewan_baru(p_periode_id,
    public.tebak_paket(public.get_my_workspace_id(), p_jenis, CASE WHEN p_jenis = 'SAPI' THEN p_tipe_sapi END));
$$ LANGUAGE sql SET search_path = '';

-- ------------------------------------------------------------
-- 6. Aturan 019 mengikuti paket, bukan lagi awalan SAPI-A atau SAPI-B
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION jaga_jamaah_masuk_hewan()
RETURNS TRIGGER AS $$
DECLARE
  v_tujuan public.hewan;
  v_asal   public.hewan;
BEGIN
  -- Seed dan service role boleh mengisi hewan di tahap mana pun
  IF current_user <> 'authenticated' OR NEW.id_hewan IS NULL OR NEW.deleted_at IS NOT NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.id_hewan IS NOT DISTINCT FROM OLD.id_hewan THEN RETURN NEW; END IF;

  -- Dikunci supaya statusnya tidak berubah di antara pemeriksaan ini dan penyimpanan
  SELECT * INTO v_tujuan FROM public.hewan WHERE id = NEW.id_hewan AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'hewan tujuan tidak ditemukan atau sudah dihapus' USING ERRCODE = '23514'; END IF;
  IF v_tujuan.status NOT IN ('TERDAFTAR', 'SAMPAI_MASJID', 'MENUNGGU_SEMBELIH') THEN
    RAISE EXCEPTION '% sudah masuk proses sembelih, jadi tidak bisa menerima jamaah lagi', v_tujuan.kode_resi USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.id_hewan IS NOT NULL THEN
    SELECT * INTO v_asal FROM public.hewan WHERE id = OLD.id_hewan;
    IF v_asal.id_paket IS DISTINCT FROM v_tujuan.id_paket THEN
      RAISE EXCEPTION 'jamaah % % hanya bisa dipindah ke sesama paket %, karena tagihannya berbeda',
        initcap(v_asal.jenis_hewan), v_asal.tipe, v_asal.tipe USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

CREATE OR REPLACE FUNCTION hapus_jamaah(p_id UUID)
RETURNS JSONB AS $$
DECLARE
  h          public.hewan;
  j          public.jamaah;
  p          public.jamaah;
  v_tagihan  INTEGER;
  v_terbayar INTEGER;
BEGIN
  -- Hewan dikunci lebih dulu, urutan yang sama dengan tambah, pindah, dan setujui
  SELECT x.* INTO h FROM public.hewan x JOIN public.jamaah y ON y.id_hewan = x.id
    WHERE y.id = p_id AND x.id_workspace = public.get_my_workspace_id() FOR UPDATE OF x;
  SELECT * INTO j FROM public.jamaah
    WHERE id = p_id AND deleted_at IS NULL AND id_workspace = public.get_my_workspace_id()
      AND id_hewan IS NOT DISTINCT FROM h.id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF j.status_antar = 'SUDAH_DIANTAR' THEN
    RAISE EXCEPTION 'daging % sudah diterima, jadi datanya tidak bisa dihapus', j.nama_lengkap USING ERRCODE = '23514';
  END IF;

  -- Biaya penitipan sapi tersimpan di satu nama untuk seekor sapi: tidak boleh ikut hilang bersama nama itu
  IF COALESCE((SELECT pola_paket = 'SAPI_TITIP' FROM public.paket_qurban WHERE id = h.id_paket), h.jenis_hewan = 'SAPI' AND h.tipe = 'B')
     AND (j.nominal_tagihan > 0 OR j.nominal_terbayar > 0) THEN
    SELECT * INTO p FROM public.jamaah WHERE id_hewan = h.id AND deleted_at IS NULL AND id <> j.id
      ORDER BY kode_jamaah LIMIT 1 FOR UPDATE;
  END IF;

  IF p.id IS NOT NULL THEN
    v_tagihan  := p.nominal_tagihan + j.nominal_tagihan;
    v_terbayar := p.nominal_terbayar + j.nominal_terbayar;
    UPDATE public.jamaah SET deleted_at = now(), nominal_tagihan = 0, nominal_terbayar = 0, status_bayar = 'BELUM_BAYAR' WHERE id = j.id;
    UPDATE public.jamaah
      SET nominal_tagihan = v_tagihan, nominal_terbayar = v_terbayar,
          status_bayar = CASE WHEN v_terbayar = 0 THEN 'BELUM_BAYAR' WHEN v_terbayar >= v_tagihan THEN 'LUNAS' ELSE 'DP' END,
          bukti_bayar_path = COALESCE(bukti_bayar_path, j.bukti_bayar_path)
      WHERE id = p.id;
  ELSE
    UPDATE public.jamaah SET deleted_at = now() WHERE id = j.id;
  END IF;

  RETURN jsonb_build_object('id', j.id, 'nama', j.nama_lengkap, 'nominal_terbayar', j.nominal_terbayar,
                            'dipindah_ke', CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('id', p.id, 'nama', p.nama_lengkap) END);
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- Internal. Menaikkan CADANGAN di hewannya sendiri selama kuotanya masih ada, urut antrean. Mengembalikan id yang naik.
DROP FUNCTION IF EXISTS naikkan_antrean_sendiri(UUID, UUID, BOOLEAN);
CREATE FUNCTION naikkan_antrean_sendiri(p_workspace_id UUID, p_periode_id UUID, p_hanya_surplus BOOLEAN)
RETURNS UUID[] AS $$
DECLARE
  v_naik UUID[];
BEGIN
  PERFORM 1 FROM public.hewan
    WHERE id_workspace = p_workspace_id AND periode_id = p_periode_id AND deleted_at IS NULL
      AND (NOT p_hanya_surplus OR id_paket IN (SELECT id FROM public.paket_qurban WHERE id_workspace = p_workspace_id AND ikut_surplus))
    ORDER BY id FOR UPDATE;

  WITH antre AS (
    SELECT b.id, b.id_hewan, b.kode_item, row_number() OVER (PARTITION BY b.id_hewan, b.kode_item ORDER BY b.urutan_antrean) AS urut
      FROM public.permintaan_bagian b JOIN public.hewan h ON h.id = b.id_hewan
      WHERE b.id_workspace = p_workspace_id AND b.periode_id = p_periode_id AND b.status = 'CADANGAN' AND h.deleted_at IS NULL
        AND (NOT p_hanya_surplus OR h.id_paket IN (SELECT id FROM public.paket_qurban WHERE id_workspace = p_workspace_id AND ikut_surplus))
  ), kuota AS MATERIALIZED (
    SELECT k.kode_item, public.kuota_permintaan(p_workspace_id, k.kode_item) AS batas FROM (SELECT DISTINCT kode_item FROM antre) k
  ), terpakai AS (
    -- Termasuk bagian yang sudah dititipkan ke sapi lain, sama dengan isi_dari_antrean()
    SELECT id_hewan_sumber, kode_item, count(*) AS n FROM public.permintaan_bagian
      WHERE id_workspace = p_workspace_id AND periode_id = p_periode_id AND id_hewan_sumber IS NOT NULL GROUP BY 1, 2
  ), naik AS (
    UPDATE public.permintaan_bagian b SET status = 'TERKONFIRMASI', id_hewan_sumber = b.id_hewan
      FROM antre a JOIN kuota k ON k.kode_item = a.kode_item
        LEFT JOIN terpakai t ON t.id_hewan_sumber = a.id_hewan AND t.kode_item = a.kode_item
      WHERE b.id = a.id AND a.urut <= k.batas - COALESCE(t.n, 0)
      RETURNING b.id
  )
  SELECT COALESCE(array_agg(id), '{}') INTO v_naik FROM naik;
  RETURN v_naik;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION alokasi_cadangan_surplus(
  p_workspace_id UUID, p_periode_id UUID, p_hanya_sapi_penuh BOOLEAN DEFAULT true
)
RETURNS JSONB AS $$
DECLARE
  v_id     UUID[];
  v_detail JSONB;
  v_sisa   INTEGER;
BEGIN
  IF p_workspace_id IS DISTINCT FROM public.get_my_workspace_id() OR NOT public.has_perm('data_hewan') OR public.di_demo() THEN
    RAISE EXCEPTION 'Tidak punya izin membagikan sisa stok' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.periode_qurban WHERE id = p_periode_id AND id_workspace = p_workspace_id AND status = 'aktif') THEN
    RAISE EXCEPTION 'Periode ini sudah diarsipkan' USING ERRCODE = 'P0001';
  END IF;

  -- Hanya paket sapi masjid. Sapi titipan milik penitipnya, jadi tidak pernah menjadi donor maupun penerima.
  -- Hewan sendiri didahulukan. Sesudahnya, sapi yang masih mengantre pasti tidak punya sisa,
  -- jadi tidak mungkin menjadi donor bagi dirinya sendiri.
  v_id := public.naikkan_antrean_sendiri(p_workspace_id, p_periode_id, true);

  WITH antre AS (
    SELECT b.id, b.kode_item, row_number() OVER (PARTITION BY b.kode_item ORDER BY b.urutan_antrean) AS urut
      FROM public.permintaan_bagian b JOIN public.hewan h ON h.id = b.id_hewan
      WHERE b.id_workspace = p_workspace_id AND b.periode_id = p_periode_id AND b.status = 'CADANGAN'
        AND h.id_paket IN (SELECT id FROM public.paket_qurban WHERE id_workspace = p_workspace_id AND ikut_surplus) AND h.deleted_at IS NULL
  ), kuota AS MATERIALIZED (
    SELECT k.kode_item, public.kuota_permintaan(p_workspace_id, k.kode_item) AS batas FROM (SELECT DISTINCT kode_item FROM antre) k
  ), donor AS (
    SELECT h.id, h.kode_resi FROM public.hewan h
      WHERE h.id_workspace = p_workspace_id AND h.periode_id = p_periode_id AND h.deleted_at IS NULL
        AND h.id_paket IN (SELECT id FROM public.paket_qurban WHERE id_workspace = p_workspace_id AND ikut_surplus)
        AND h.status <> 'SELESAI'  -- dagingnya sudah dibagikan
        AND (NOT p_hanya_sapi_penuh OR h.id IN (
          SELECT id_hewan FROM public.jamaah
            WHERE id_workspace = p_workspace_id AND periode_id = p_periode_id AND deleted_at IS NULL GROUP BY 1 HAVING count(*) >= 7))
  ), terpakai AS (
    SELECT id_hewan_sumber, kode_item, count(*) AS n FROM public.permintaan_bagian
      WHERE id_workspace = p_workspace_id AND periode_id = p_periode_id AND id_hewan_sumber IS NOT NULL GROUP BY 1, 2
  ), slot AS (
    -- Donor ini memegang urutan antrean (sampai - sisa, sampai]
    SELECT s.*, sum(s.sisa) OVER (PARTITION BY s.kode_item ORDER BY length(s.kode_resi), s.kode_resi) AS sampai
      FROM (SELECT o.id, o.kode_resi, k.kode_item, k.batas - COALESCE(t.n, 0) AS sisa
              FROM donor o CROSS JOIN kuota k LEFT JOIN terpakai t ON t.id_hewan_sumber = o.id AND t.kode_item = k.kode_item) s
      WHERE s.sisa > 0
  ), beri AS (
    UPDATE public.permintaan_bagian b SET status = 'TERPENUHI_SURPLUS', id_hewan_sumber = s.id
      FROM antre a JOIN slot s ON s.kode_item = a.kode_item AND a.urut > s.sampai - s.sisa AND a.urut <= s.sampai
      WHERE b.id = a.id
      RETURNING b.id
  )
  SELECT v_id || COALESCE(array_agg(id), '{}') INTO v_id FROM beri;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'nama', j.nama_lengkap, 'kode_item', b.kode_item, 'label', b.label_item,
                                               'hewan', h.kode_resi, 'sumber', s.kode_resi) ORDER BY b.urutan_antrean), '[]') INTO v_detail
    FROM public.permintaan_bagian b JOIN public.jamaah j ON j.id = b.id_jamaah
      JOIN public.hewan h ON h.id = b.id_hewan JOIN public.hewan s ON s.id = b.id_hewan_sumber
    WHERE b.id = ANY (v_id);
  SELECT count(*) INTO v_sisa FROM public.permintaan_bagian b JOIN public.hewan h ON h.id = b.id_hewan
    WHERE b.id_workspace = p_workspace_id AND b.periode_id = p_periode_id AND b.status = 'CADANGAN'
      AND h.id_paket IN (SELECT id FROM public.paket_qurban WHERE id_workspace = p_workspace_id AND ikut_surplus);
  RETURN jsonb_build_object('terpenuhi_count', jsonb_array_length(v_detail), 'masih_cadangan_count', v_sisa, 'detail', v_detail);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION setujui_pendaftaran(
  p_id UUID, p_id_hewan UUID, p_status_bayar TEXT, p_terbayar INTEGER
)
RETURNS JSONB AS $$
DECLARE
  d          public.pendaftaran_masuk;
  p          public.paket_qurban;
  h          public.hewan;
  j          public.jamaah;
  v_nama     TEXT[];
  v_n        INTEGER;
  v_sisa     INTEGER;
  v_harga    INTEGER;
  v_total    BIGINT;
  v_tagihan  INTEGER;
  v_terbayar INTEGER;
  v_jamaah   UUID[] := '{}';
  v_hewan    UUID[] := '{}';
  v_hasil    JSONB  := '[]';
BEGIN
  -- Penyetuju kedua menunggu di kunci ini, lalu tidak lagi menemukan status MENUNGGU
  SELECT * INTO d FROM public.pendaftaran_masuk
    WHERE id = p_id AND status = 'MENUNGGU' AND id_workspace = public.get_my_workspace_id()
    FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO p FROM public.paket_qurban WHERE id = d.id_paket;

  SELECT array_agg(btrim(x.isi ->> 'atas_nama') ORDER BY x.urutan) INTO v_nama
    FROM jsonb_array_elements(d.daftar_pengqurban) WITH ORDINALITY x(isi, urutan);
  v_nama := COALESCE(v_nama, ARRAY[COALESCE(NULLIF(btrim(d.atas_nama), ''), d.nama_lengkap)]);
  v_n := cardinality(v_nama);

  -- Tagihan mengikuti harga saat mendaftar. Harga paket hanya dipakai bila saat itu belum diatur.
  v_harga := d.harga_satuan_snapshot;
  v_total := d.total_tagihan_snapshot;
  IF v_total IS NULL THEN
    v_harga := NULLIF(p.harga, 0);  -- 0 di sini berarti tetap belum diatur, bukan gratis
    -- Penitipan sapi dihitung per ekor, berapa pun jumlah namanya. NULL = harga belum diatur.
    v_total := v_harga::BIGINT * CASE p.pola_paket WHEN 'SAPI_TITIP' THEN 1 ELSE v_n END;
  END IF;

  p_terbayar := COALESCE(p_terbayar, 0);
  -- Sama dengan galatBayar() di lib/pendaftaran.ts, supaya API lain tidak bisa melewatinya
  IF p_status_bayar IS NULL OR p_status_bayar NOT IN ('BELUM_BAYAR', 'DP', 'LUNAS') THEN
    RAISE EXCEPTION 'Status bayar tidak dikenal' USING ERRCODE = 'P0001';
  ELSIF p_terbayar < 0 OR p_terbayar > 999999999 THEN
    RAISE EXCEPTION 'Nominal harus antara Rp 0 dan Rp 999.999.999' USING ERRCODE = 'P0001';
  ELSIF p_status_bayar = 'BELUM_BAYAR' AND p_terbayar <> 0 THEN
    RAISE EXCEPTION 'Status belum bayar tidak boleh disertai nominal' USING ERRCODE = 'P0001';
  ELSIF p_terbayar > v_total THEN
    RAISE EXCEPTION 'Nominal yang diterima melebihi total tagihan' USING ERRCODE = 'P0001';
  ELSIF p_terbayar = 0 AND (p_status_bayar = 'DP' OR (p_status_bayar = 'LUNAS' AND v_total IS DISTINCT FROM 0)) THEN
    RAISE EXCEPTION 'Nominal yang diterima harus lebih dari 0' USING ERRCODE = 'P0001';
  ELSIF p_status_bayar = 'LUNAS' AND p_terbayar <> v_total THEN
    RAISE EXCEPTION 'Status lunas harus sama dengan total tagihan' USING ERRCODE = 'P0001';
  ELSIF p_status_bayar = 'DP' AND p_terbayar >= v_total THEN
    RAISE EXCEPTION 'Nominal DP harus kurang dari total tagihan' USING ERRCODE = 'P0001';
  END IF;

  IF p_id_hewan IS NULL THEN
    -- Dua persetujuan "hewan baru" bersamaan mengantre, supaya nomornya tidak sama
    PERFORM pg_advisory_xact_lock(hashtextextended(d.periode_id::TEXT, 0));
  ELSIF p.pola_paket <> 'SAPI_MASJID' THEN
    RAISE EXCEPTION 'paket ini selalu dibuatkan hewan baru' USING ERRCODE = '23514';
  ELSE
    SELECT * INTO h FROM public.hewan
      WHERE id = p_id_hewan AND id_workspace = d.id_workspace AND periode_id = d.periode_id AND deleted_at IS NULL
        AND id_paket = p.id
        AND status IN ('TERDAFTAR', 'SAMPAI_MASJID', 'MENUNGGU_SEMBELIH')
      FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'hewan tujuan tidak sesuai pilihan jamaah atau sudah masuk proses sembelih' USING ERRCODE = '23514';
    END IF;
    v_sisa := 7 - (SELECT count(*) FROM public.jamaah WHERE id_hewan = h.id AND deleted_at IS NULL);
    IF v_sisa < v_n THEN
      RAISE EXCEPTION 'sisa slot % tinggal %, rombongan ini butuh %', h.kode_resi, v_sisa, v_n USING ERRCODE = '23514';
    END IF;
    v_hewan := ARRAY[h.id];
    -- Sapi yang masih kosong memakai kode pendaftar pertamanya. Yang sudah berisi tetap memegang
    -- kodenya; kode pendaftar berikutnya menuju sapi yang sama lewat id_jamaah_hasil_list.
    IF v_sisa = 7 AND NOT EXISTS (SELECT 1 FROM public.hewan WHERE kode_publik = d.kode_pendaftaran) THEN
      UPDATE public.hewan SET kode_publik = d.kode_pendaftaran WHERE id = h.id RETURNING * INTO h;
    END IF;
  END IF;

  FOR i IN 1..v_n LOOP
    -- Sapi: satu ekor untuk seluruh rombongan. Kambing: satu ekor per nama.
    IF p_id_hewan IS NULL AND (i = 1 OR p.jenis_hewan = 'KAMBING') THEN
      INSERT INTO public.hewan (id_workspace, periode_id, kode_resi, kode_publik, jenis_hewan, id_paket,
                                sumber_hewan, nama_pengirim, no_hp_pengirim)
        VALUES (d.id_workspace, d.periode_id,
                public.generate_next_kode_resi(d.id_workspace, d.periode_id, p.jenis_hewan, p.kode_huruf),
                -- Pendaftaran kambing lama bisa lebih dari satu ekor: ekor berikutnya dibuatkan kode oleh trigger
                CASE i WHEN 1 THEN d.kode_pendaftaran ELSE '' END, p.jenis_hewan, p.id,
                d.sumber_hewan, d.nama_pengirim, d.no_hp_pengirim)
        RETURNING * INTO h;
      v_hewan := v_hewan || h.id;
    END IF;

    IF p.pola_paket = 'SAPI_TITIP' THEN
      -- Biaya flat hanya di baris pertama, supaya jumlah kas tidak berlipat
      v_terbayar := CASE i WHEN 1 THEN p_terbayar ELSE 0 END;
      v_tagihan  := CASE i WHEN 1 THEN v_harga ELSE 0 END;
    ELSE
      v_terbayar := p_terbayar / v_n + CASE i WHEN 1 THEN p_terbayar % v_n ELSE 0 END;
      v_tagihan  := v_harga;
    END IF;

    INSERT INTO public.jamaah (id_workspace, periode_id, id_hewan, nama_lengkap, no_hp, alamat_lengkap,
                               metode_ambil, catatan_khusus, nominal_tagihan, nominal_terbayar, status_bayar, bukti_bayar_path)
      VALUES (d.id_workspace, d.periode_id, h.id, v_nama[i], d.no_hp, d.alamat_lengkap, d.metode_ambil,
              -- Pendaftaran lama punya satu catatan untuk serombongan: cukup di nama pertama, tidak digandakan
              CASE WHEN i = 1 AND d.catatan_khusus IS NOT NULL
                THEN CASE WHEN v_n > 1 THEN 'Catatan rombongan ' || v_n || ' orang: ' ELSE '' END || d.catatan_khusus END,
              -- Harga belum diatur: tagihan baru diketahui bila bendahara menyatakan lunas
              COALESCE(v_tagihan, CASE p_status_bayar WHEN 'LUNAS' THEN v_terbayar ELSE 0 END),
              v_terbayar, p_status_bayar, d.bukti_bayar_path)
      RETURNING * INTO j;
    INSERT INTO public.permintaan_bagian (id_jamaah, kode_item)
      SELECT j.id, x.kode FROM (
        SELECT kode, min(urutan) AS urutan
          FROM jsonb_array_elements_text(COALESCE(d.daftar_pengqurban -> (i - 1) -> 'permintaan_kode', '[]')) WITH ORDINALITY k(kode, urutan)
          GROUP BY kode) x
      ORDER BY x.urutan;
    v_jamaah := v_jamaah || j.id;
    v_hasil := v_hasil || jsonb_build_object('id', j.id, 'nama', j.nama_lengkap, 'kode_jamaah', j.kode_jamaah,
                                             'kode_resi', h.kode_resi, 'kode_publik', h.kode_publik);
  END LOOP;

  UPDATE public.pendaftaran_masuk
    SET status = 'DISETUJUI', id_jamaah_hasil = v_jamaah[1], id_jamaah_hasil_list = v_jamaah, id_hewan_hasil_list = v_hewan
    WHERE id = d.id;

  -- Kunci di atas "jamaah" sama dengan jawaban 012, untuk nama pertama
  RETURN jsonb_build_object('id_jamaah', v_jamaah[1], 'kode_jamaah', v_hasil -> 0 -> 'kode_jamaah', 'nama_lengkap', d.nama_lengkap,
                            'kode_pendaftaran', d.kode_pendaftaran,
                            'no_hp', d.no_hp, 'id_hewan', v_hewan[1], 'kode_resi', v_hasil -> 0 -> 'kode_resi',
                            'kode_publik', v_hasil -> 0 -> 'kode_publik', 'jamaah', v_hasil);
END;
$$ LANGUAGE plpgsql SET search_path = '';

DROP FUNCTION IF EXISTS kelompok_hewan(TEXT, TEXT);

-- Jumlah hewan, jamaah, dan kas per paket untuk halaman Ringkasan. Dihitung di database supaya tidak terkena batas 1.000 baris; RLS pemanggil tetap berlaku.
CREATE OR REPLACE FUNCTION ringkasan_paket(p_periode_id UUID)
RETURNS TABLE (id_paket UUID, hewan BIGINT, jamaah BIGINT, tagihan BIGINT, terbayar BIGINT) AS $$
  SELECT h.id_paket, count(DISTINCT h.id), count(j.id), COALESCE(sum(j.nominal_tagihan), 0), COALESCE(sum(j.nominal_terbayar), 0)
    FROM public.hewan h LEFT JOIN public.jamaah j ON j.id_hewan = h.id AND j.deleted_at IS NULL
    WHERE h.id_workspace = public.get_my_workspace_id() AND h.periode_id = p_periode_id AND h.deleted_at IS NULL
    GROUP BY h.id_paket;
$$ LANGUAGE sql STABLE SET search_path = '';

-- ------------------------------------------------------------
-- 7. Hak akses fungsi eksplisit, lalu minta Data API memuat ulang skema
-- ------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION jaga_paket_qurban(), pengaturan_paket_lama(public.workspaces), seed_default_paket_workspace(UUID), paket_ikuti_workspace(),
  isi_paket_hewan(), isi_paket_pendaftaran(), jaga_jamaah_masuk_hewan(), naikkan_antrean_sendiri(UUID, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION seed_default_paket_workspace(UUID) TO service_role;
REVOKE EXECUTE ON FUNCTION tebak_paket(UUID, TEXT, TEXT), generate_next_kode_resi(UUID, UUID, VARCHAR, VARCHAR), buat_hewan_baru(UUID, UUID),
  buat_hewan_baru(UUID, VARCHAR, VARCHAR), ringkasan_paket(UUID), hapus_jamaah(UUID), alokasi_cadangan_surplus(UUID, UUID, BOOLEAN),
  setujui_pendaftaran(UUID, UUID, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION tebak_paket(UUID, TEXT, TEXT), generate_next_kode_resi(UUID, UUID, VARCHAR, VARCHAR), buat_hewan_baru(UUID, UUID),
  buat_hewan_baru(UUID, VARCHAR, VARCHAR), ringkasan_paket(UUID), hapus_jamaah(UUID), alokasi_cadangan_surplus(UUID, UUID, BOOLEAN),
  setujui_pendaftaran(UUID, UUID, TEXT, INTEGER) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
