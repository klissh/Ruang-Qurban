-- ============================================================
-- MIGRATION 015: Nomor hewan aktif terkecil, katalog permintaan per masjid, kuota bagian, dan pool surplus
-- ============================================================
-- Jalankan setelah 014, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Data hewan, jamaah, dan pendaftaran lama tidak diubah.
-- Kode Sprint 6.1 yang masih terpasang tetap jalan: nama dan parameter setujui_pendaftaran() sama.
-- ============================================================
BEGIN;

-- ------------------------------------------------------------
-- 1. Nomor hewan: kode milik hewan terhapus boleh dipakai lagi
-- ------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_hewan_kode_resi_aktif
  ON hewan (id_workspace, periode_id, kode_resi) WHERE deleted_at IS NULL;
DROP INDEX IF EXISTS hewan_kode_resi_periode_unique;

-- Nomor terkecil yang tidak dipakai hewan aktif. Formatnya sama dengan generateKodeResi() di lib/utils.ts.
-- Kuncinya dipegang sampai transaksi selesai, jadi panggil di transaksi yang sama dengan INSERT hewan.
CREATE OR REPLACE FUNCTION generate_next_kode_resi(
  p_workspace_id UUID, p_periode_id UUID, p_jenis VARCHAR, p_tipe_sapi VARCHAR
)
RETURNS TEXT AS $$
DECLARE
  v_awalan TEXT := CASE WHEN p_jenis = 'SAPI' THEN 'SAPI-' || COALESCE(p_tipe_sapi, 'A') ELSE 'KMB-' END;
  v_lebar  INT  := CASE WHEN p_jenis = 'SAPI' THEN 2 ELSE 3 END;
  v_nomor  TEXT;
BEGIN
  IF p_jenis NOT IN ('SAPI', 'KAMBING') OR (p_jenis = 'SAPI' AND COALESCE(p_tipe_sapi, 'A') NOT IN ('A', 'B')) THEN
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
  RETURN v_awalan || lpad(v_nomor, greatest(length(v_nomor), v_lebar), '0');
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- Nomor dan hewannya dibuat dalam satu transaksi. Bukan SECURITY DEFINER: RLS hewan tetap berlaku.
CREATE OR REPLACE FUNCTION buat_hewan_baru(p_periode_id UUID, p_jenis VARCHAR, p_tipe_sapi VARCHAR DEFAULT 'A')
RETURNS JSONB AS $$
DECLARE
  v_ws UUID := public.get_my_workspace_id();
  h    public.hewan;
BEGIN
  INSERT INTO public.hewan (id_workspace, periode_id, kode_resi, kode_publik, jenis_hewan)
    VALUES (v_ws, p_periode_id, public.generate_next_kode_resi(v_ws, p_periode_id, p_jenis, p_tipe_sapi), '', p_jenis)
    RETURNING * INTO h;
  RETURN to_jsonb(h);
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- ------------------------------------------------------------
-- 2. Aturan dan katalog permintaan tiap masjid
-- ------------------------------------------------------------
ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS permintaan_aktif        BOOLEAN NOT NULL DEFAULT true,
  -- Bagian berkuota per orang: NULL = bebas, 0 = tidak menerima permintaan untuk jenis itu
  ADD COLUMN IF NOT EXISTS maks_permintaan_sapi    INTEGER DEFAULT 1 CHECK (maks_permintaan_sapi IS NULL OR maks_permintaan_sapi >= 0),
  ADD COLUMN IF NOT EXISTS maks_permintaan_kambing INTEGER CHECK (maks_permintaan_kambing IS NULL OR maks_permintaan_kambing >= 0),
  ADD COLUMN IF NOT EXISTS katalog_permintaan      JSONB NOT NULL DEFAULT '[
    {"kode":"kaki","label":"Kaki","aktif":true,"punya_kuota":true,"kuota_per_hewan":4,"berlaku_untuk":"SEMUA"},
    {"kode":"buntut","label":"Buntut","aktif":true,"punya_kuota":true,"kuota_per_hewan":1,"berlaku_untuk":"SEMUA"},
    {"kode":"kepala","label":"Kepala","aktif":true,"punya_kuota":true,"kuota_per_hewan":1,"berlaku_untuk":"SEMUA"},
    {"kode":"iga","label":"Iga","aktif":true,"punya_kuota":true,"kuota_per_hewan":4,"berlaku_untuk":"SAPI"},
    {"kode":"tanpa_tulang","label":"Tanpa Tulang","aktif":true,"punya_kuota":false,"kuota_per_hewan":null,"berlaku_untuk":"SEMUA"},
    {"kode":"sembelih_sendiri","label":"Sembelih Sendiri","aktif":true,"punya_kuota":false,"kuota_per_hewan":null,"berlaku_untuk":"SEMUA"}
  ]'::JSONB;

ALTER TABLE workspaces DROP CONSTRAINT IF EXISTS workspaces_katalog_permintaan_check;
ALTER TABLE workspaces ADD CONSTRAINT workspaces_katalog_permintaan_check
  CHECK (CASE WHEN jsonb_typeof(katalog_permintaan) = 'array' THEN jsonb_array_length(katalog_permintaan) <= 20 ELSE false END);

-- Baris tetap dibatasi policy "workspaces_update_super_admin" (004) dan "demo_tanpa_update" (013)
GRANT UPDATE (permintaan_aktif, maks_permintaan_sapi, maks_permintaan_kambing, katalog_permintaan) ON workspaces TO authenticated;

-- ------------------------------------------------------------
-- 3. Permintaan per orang. Status dan sumbernya selalu dihitung database, tidak pernah dikirim aplikasi.
-- ------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS permintaan_bagian_urutan_seq;

CREATE TABLE IF NOT EXISTS permintaan_bagian (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_workspace    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  periode_id      UUID NOT NULL REFERENCES periode_qurban(id) ON DELETE CASCADE,
  id_hewan        UUID NOT NULL REFERENCES hewan(id) ON DELETE CASCADE,
  id_jamaah       UUID NOT NULL REFERENCES jamaah(id) ON DELETE CASCADE,
  kode_item       VARCHAR(50) NOT NULL,
  label_item      VARCHAR(100) NOT NULL,
  punya_kuota     BOOLEAN NOT NULL DEFAULT true,
  status          VARCHAR(25) NOT NULL CHECK (status IN ('TERKONFIRMASI', 'CADANGAN', 'TERPENUHI_SURPLUS', 'DIBATALKAN')),
  -- Hewan asal bagiannya: hewan sendiri (TERKONFIRMASI), Sapi A lain (TERPENUHI_SURPLUS), atau NULL
  id_hewan_sumber UUID REFERENCES hewan(id) ON DELETE SET NULL,
  urutan_antrean  BIGINT NOT NULL DEFAULT nextval('permintaan_bagian_urutan_seq'),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER SEQUENCE permintaan_bagian_urutan_seq OWNED BY permintaan_bagian.urutan_antrean;

CREATE UNIQUE INDEX IF NOT EXISTS idx_permintaan_jamaah_item ON permintaan_bagian (id_jamaah, kode_item) WHERE status <> 'DIBATALKAN';
CREATE INDEX IF NOT EXISTS idx_permintaan_antrean ON permintaan_bagian (id_workspace, periode_id, kode_item, status, urutan_antrean);
CREATE INDEX IF NOT EXISTS idx_permintaan_sumber  ON permintaan_bagian (id_hewan_sumber);
CREATE INDEX IF NOT EXISTS idx_permintaan_hewan   ON permintaan_bagian (id_hewan);

-- Kuota per hewan menurut katalog sekarang. Tanpa kuota = angka terbesar; item yang tidak ada = NULL.
CREATE OR REPLACE FUNCTION kuota_permintaan(p_workspace_id UUID, p_kode TEXT)
RETURNS INTEGER AS $$
  SELECT CASE WHEN (x ->> 'punya_kuota')::BOOLEAN THEN (x ->> 'kuota_per_hewan')::INT ELSE 2147483647 END
    FROM public.workspaces w, jsonb_array_elements(w.katalog_permintaan) x
    WHERE w.id = p_workspace_id AND x ->> 'kode' = p_kode LIMIT 1;
$$ LANGUAGE sql STABLE SET search_path = '';

-- Naikkan antrean paling awal di satu hewan selama kuotanya masih ada.
-- Yang dihitung terpakai termasuk bagian yang sudah dititipkan ke sapi lain, supaya tidak dijanjikan dua kali.
CREATE OR REPLACE FUNCTION isi_dari_antrean(p_hewan UUID, p_kode TEXT)
RETURNS VOID AS $$
DECLARE
  v_ws   UUID;
  v_sisa INTEGER;
BEGIN
  SELECT id_workspace INTO v_ws FROM public.hewan WHERE id = p_hewan AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT greatest(COALESCE(public.kuota_permintaan(v_ws, p_kode), 0) - count(*), 0) INTO v_sisa
    FROM public.permintaan_bagian WHERE id_hewan_sumber = p_hewan AND kode_item = p_kode;
  UPDATE public.permintaan_bagian SET status = 'TERKONFIRMASI', id_hewan_sumber = p_hewan
    WHERE id IN (SELECT id FROM public.permintaan_bagian
                   WHERE id_hewan = p_hewan AND kode_item = p_kode AND status = 'CADANGAN'
                   ORDER BY urutan_antrean LIMIT v_sisa);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Permintaan baru: cukup id_jamaah dan kode_item, sisanya diisi di sini
CREATE OR REPLACE FUNCTION tempatkan_permintaan()
RETURNS TRIGGER AS $$
DECLARE
  j      public.jamaah;
  v_item JSONB;
  v_sapi BOOLEAN;
BEGIN
  SELECT * INTO j FROM public.jamaah WHERE id = NEW.id_jamaah AND deleted_at IS NULL;
  -- Dikunci supaya dua permintaan bersamaan tidak sama-sama mendapat bagian terakhir
  SELECT jenis_hewan = 'SAPI' INTO v_sapi FROM public.hewan WHERE id = j.id_hewan AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Jamaah belum punya hewan atau sudah dihapus' USING ERRCODE = 'P0001'; END IF;
  SELECT x INTO v_item FROM public.workspaces w, jsonb_array_elements(w.katalog_permintaan) x
    WHERE w.id = j.id_workspace AND x ->> 'kode' = NEW.kode_item LIMIT 1;
  IF v_item IS NULL OR v_item ->> 'berlaku_untuk' = (CASE WHEN v_sapi THEN 'KAMBING' ELSE 'SAPI' END) THEN
    RAISE EXCEPTION 'Permintaan "%" tidak ada di katalog untuk hewan ini. Periksa katalog di Pengaturan', NEW.kode_item USING ERRCODE = 'P0001';
  END IF;

  NEW.id_workspace := j.id_workspace;
  NEW.periode_id   := j.periode_id;
  NEW.id_hewan     := j.id_hewan;
  NEW.label_item   := v_item ->> 'label';
  NEW.punya_kuota  := (v_item ->> 'punya_kuota')::BOOLEAN;
  IF (SELECT count(*) FROM public.permintaan_bagian WHERE id_hewan_sumber = j.id_hewan AND kode_item = NEW.kode_item)
     < public.kuota_permintaan(j.id_workspace, NEW.kode_item) THEN
    NEW.status := 'TERKONFIRMASI';
    NEW.id_hewan_sumber := j.id_hewan;
  ELSE
    NEW.status := 'CADANGAN';
    NEW.id_hewan_sumber := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_permintaan_tempatkan ON permintaan_bagian;
CREATE TRIGGER trg_permintaan_tempatkan BEFORE INSERT ON permintaan_bagian
  FOR EACH ROW EXECUTE FUNCTION tempatkan_permintaan();

CREATE OR REPLACE FUNCTION jaga_permintaan()
RETURNS TRIGGER AS $$
BEGIN
  -- Lewat Data API hanya boleh membatalkan; perubahan lain lewat fungsi yang menghitung kuota
  IF current_user = 'authenticated' AND NEW.status <> 'DIBATALKAN' THEN
    RAISE EXCEPTION 'Status permintaan hanya bisa dibatalkan' USING ERRCODE = '42501';
  END IF;
  -- Donor terhapus permanen (ON DELETE SET NULL): penerimanya kembali mengantre
  IF NEW.status = 'TERPENUHI_SURPLUS' AND NEW.id_hewan_sumber IS NULL THEN NEW.status := 'CADANGAN'; END IF;
  IF NEW.status IN ('CADANGAN', 'DIBATALKAN') THEN NEW.id_hewan_sumber := NULL; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

DROP TRIGGER IF EXISTS trg_permintaan_jaga ON permintaan_bagian;
CREATE TRIGGER trg_permintaan_jaga BEFORE UPDATE ON permintaan_bagian
  FOR EACH ROW EXECUTE FUNCTION jaga_permintaan();

-- Bagian yang dilepas langsung diberikan ke antrean berikutnya di hewan asalnya
CREATE OR REPLACE FUNCTION rapikan_permintaan()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.id_hewan_sumber IS NOT NULL AND (TG_OP = 'DELETE' OR NEW.id_hewan_sumber IS DISTINCT FROM OLD.id_hewan_sumber) THEN
    PERFORM public.isi_dari_antrean(OLD.id_hewan_sumber, OLD.kode_item);
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.status = 'CADANGAN' THEN
    PERFORM public.isi_dari_antrean(NEW.id_hewan, NEW.kode_item);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_permintaan_rapikan ON permintaan_bagian;
CREATE TRIGGER trg_permintaan_rapikan AFTER UPDATE OR DELETE ON permintaan_bagian
  FOR EACH ROW EXECUTE FUNCTION rapikan_permintaan();

-- Jamaah dihapus: permintaannya batal. Jamaah pindah: permintaannya dihitung ulang di hewan tujuan.
CREATE OR REPLACE FUNCTION permintaan_ikuti_jamaah()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.deleted_at IS NOT NULL OR NEW.id_hewan IS NULL THEN
    UPDATE public.permintaan_bagian SET status = 'DIBATALKAN' WHERE id_jamaah = NEW.id AND status <> 'DIBATALKAN';
  ELSIF NEW.id_hewan IS DISTINCT FROM OLD.id_hewan THEN
    UPDATE public.permintaan_bagian SET id_hewan = NEW.id_hewan, status = 'CADANGAN'
      WHERE id_jamaah = NEW.id AND status <> 'DIBATALKAN';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_jamaah_permintaan ON jamaah;
CREATE TRIGGER trg_jamaah_permintaan AFTER UPDATE OF id_hewan, deleted_at ON jamaah
  FOR EACH ROW EXECUTE FUNCTION permintaan_ikuti_jamaah();

-- Hewan dihapus: permintaannya batal, dan penerima surplus darinya kembali mengantre
CREATE OR REPLACE FUNCTION permintaan_ikuti_hewan()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE public.permintaan_bagian SET status = 'DIBATALKAN' WHERE id_hewan = NEW.id AND status <> 'DIBATALKAN';
  UPDATE public.permintaan_bagian SET status = 'CADANGAN' WHERE id_hewan_sumber = NEW.id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_hewan_permintaan ON hewan;
CREATE TRIGGER trg_hewan_permintaan AFTER UPDATE OF deleted_at ON hewan
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION permintaan_ikuti_hewan();

-- ------------------------------------------------------------
-- 4. RLS dan hak akses tabel
-- ------------------------------------------------------------
ALTER TABLE permintaan_bagian ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "permintaan_select" ON permintaan_bagian;
CREATE POLICY "permintaan_select" ON permintaan_bagian FOR SELECT TO authenticated
  USING (id_workspace = (SELECT get_my_workspace_id()));
-- has_perm() sudah mencakup SUPER_ADMIN
DROP POLICY IF EXISTS "permintaan_insert" ON permintaan_bagian;
CREATE POLICY "permintaan_insert" ON permintaan_bagian FOR INSERT TO authenticated
  WITH CHECK (id_workspace = (SELECT get_my_workspace_id()) AND is_periode_aktif(periode_id) AND (SELECT has_perm('data_hewan')));
DROP POLICY IF EXISTS "permintaan_update" ON permintaan_bagian;
CREATE POLICY "permintaan_update" ON permintaan_bagian FOR UPDATE TO authenticated
  USING (id_workspace = (SELECT get_my_workspace_id()) AND is_periode_aktif(periode_id) AND (SELECT has_perm('data_hewan')));
DROP POLICY IF EXISTS "permintaan_delete" ON permintaan_bagian;
CREATE POLICY "permintaan_delete" ON permintaan_bagian FOR DELETE TO authenticated
  USING (id_workspace = (SELECT get_my_workspace_id()) AND is_periode_aktif(periode_id) AND (SELECT has_perm('data_hewan')));

-- Demo hanya baca, sama dengan tabel lain di 013
DROP POLICY IF EXISTS "demo_tanpa_insert" ON permintaan_bagian;
CREATE POLICY "demo_tanpa_insert" ON permintaan_bagian AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT (SELECT di_demo()));
DROP POLICY IF EXISTS "demo_tanpa_update" ON permintaan_bagian;
CREATE POLICY "demo_tanpa_update" ON permintaan_bagian AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT (SELECT di_demo()));
DROP POLICY IF EXISTS "demo_tanpa_delete" ON permintaan_bagian;
CREATE POLICY "demo_tanpa_delete" ON permintaan_bagian AS RESTRICTIVE FOR DELETE TO authenticated USING (NOT (SELECT di_demo()));

REVOKE ALL ON permintaan_bagian FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON permintaan_bagian TO authenticated;
GRANT INSERT (id_jamaah, kode_item), UPDATE (status) ON permintaan_bagian TO authenticated;
GRANT ALL ON permintaan_bagian TO service_role;
REVOKE ALL ON SEQUENCE permintaan_bagian_urutan_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SEQUENCE permintaan_bagian_urutan_seq TO authenticated, service_role;

-- ------------------------------------------------------------
-- 5. Ubah permintaan satu jamaah, bagikan surplus, dan batalkan surplus
-- ------------------------------------------------------------
-- p_kode = daftar lengkap yang diinginkan. Yang sudah ada tidak kehilangan urutan antreannya.
CREATE OR REPLACE FUNCTION atur_permintaan_jamaah(p_id_jamaah UUID, p_kode TEXT[])
RETURNS VOID AS $$
BEGIN
  UPDATE public.permintaan_bagian SET status = 'DIBATALKAN'
    WHERE id_jamaah = p_id_jamaah AND status <> 'DIBATALKAN' AND kode_item <> ALL (p_kode);
  INSERT INTO public.permintaan_bagian (id_jamaah, kode_item)
    SELECT p_id_jamaah, k.kode FROM unnest(p_kode) WITH ORDINALITY k(kode, urutan)
      WHERE NOT EXISTS (SELECT 1 FROM public.permintaan_bagian b
                          WHERE b.id_jamaah = p_id_jamaah AND b.kode_item = k.kode AND b.status <> 'DIBATALKAN')
      ORDER BY k.urutan;
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- SECURITY DEFINER karena status tidak boleh diubah langsung; izinnya diperiksa di sini
CREATE OR REPLACE FUNCTION alokasi_cadangan_surplus(
  p_workspace_id UUID, p_periode_id UUID, p_hanya_sapi_penuh BOOLEAN DEFAULT true
)
RETURNS JSONB AS $$
DECLARE
  r        RECORD;
  v_donor  UUID;
  v_kode   TEXT;
  v_detail JSONB := '[]';
  v_sisa   INTEGER;
BEGIN
  IF p_workspace_id IS DISTINCT FROM public.get_my_workspace_id() OR NOT public.has_perm('data_hewan') OR public.di_demo() THEN
    RAISE EXCEPTION 'Tidak punya izin membagikan sisa stok' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.periode_qurban WHERE id = p_periode_id AND id_workspace = p_workspace_id AND status = 'aktif') THEN
    RAISE EXCEPTION 'Periode ini sudah diarsipkan' USING ERRCODE = 'P0001';
  END IF;

  -- Hanya Sapi A. Sapi B milik penitipnya, jadi tidak pernah menjadi donor maupun penerima.
  PERFORM 1 FROM public.hewan
    WHERE id_workspace = p_workspace_id AND periode_id = p_periode_id AND deleted_at IS NULL
      AND jenis_hewan = 'SAPI' AND starts_with(kode_resi, 'SAPI-A')
    ORDER BY id FOR UPDATE;

  FOR r IN
    SELECT b.id, b.id_hewan, b.kode_item, b.label_item, j.nama_lengkap, h.kode_resi
      FROM public.permintaan_bagian b
      JOIN public.hewan h ON h.id = b.id_hewan
      JOIN public.jamaah j ON j.id = b.id_jamaah
      WHERE b.id_workspace = p_workspace_id AND b.periode_id = p_periode_id AND b.status = 'CADANGAN'
        AND h.jenis_hewan = 'SAPI' AND starts_with(h.kode_resi, 'SAPI-A') AND h.deleted_at IS NULL
      ORDER BY b.urutan_antrean
  LOOP
    -- Kuota katalog mungkin baru dinaikkan: hewan sendiri didahulukan
    PERFORM public.isi_dari_antrean(r.id_hewan, r.kode_item);
    IF (SELECT status FROM public.permintaan_bagian WHERE id = r.id) = 'CADANGAN' THEN
      SELECT h.id, h.kode_resi INTO v_donor, v_kode FROM public.hewan h
        WHERE h.id_workspace = p_workspace_id AND h.periode_id = p_periode_id AND h.deleted_at IS NULL
          AND h.jenis_hewan = 'SAPI' AND starts_with(h.kode_resi, 'SAPI-A') AND h.id <> r.id_hewan
          AND h.status <> 'SELESAI'  -- dagingnya sudah dibagikan
          AND (NOT p_hanya_sapi_penuh
               OR (SELECT count(*) FROM public.jamaah WHERE id_hewan = h.id AND deleted_at IS NULL) >= 7)
          AND public.kuota_permintaan(p_workspace_id, r.kode_item)
              > (SELECT count(*) FROM public.permintaan_bagian WHERE id_hewan_sumber = h.id AND kode_item = r.kode_item)
        ORDER BY length(h.kode_resi), h.kode_resi LIMIT 1;
      CONTINUE WHEN NOT FOUND;
      UPDATE public.permintaan_bagian SET status = 'TERPENUHI_SURPLUS', id_hewan_sumber = v_donor WHERE id = r.id;
    ELSE
      v_kode := r.kode_resi;
    END IF;
    v_detail := v_detail || jsonb_build_object('id', r.id, 'nama', r.nama_lengkap, 'kode_item', r.kode_item,
                                               'label', r.label_item, 'hewan', r.kode_resi, 'sumber', v_kode);
  END LOOP;

  SELECT count(*) INTO v_sisa FROM public.permintaan_bagian b JOIN public.hewan h ON h.id = b.id_hewan
    WHERE b.id_workspace = p_workspace_id AND b.periode_id = p_periode_id AND b.status = 'CADANGAN'
      AND h.jenis_hewan = 'SAPI' AND starts_with(h.kode_resi, 'SAPI-A');
  RETURN jsonb_build_object('terpenuhi_count', jsonb_array_length(v_detail), 'masih_cadangan_count', v_sisa, 'detail', v_detail);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- true bila ada yang dikembalikan ke antrean
CREATE OR REPLACE FUNCTION batalkan_surplus_item(p_permintaan_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  IF NOT public.has_perm('data_hewan') OR public.di_demo() THEN
    RAISE EXCEPTION 'Tidak punya izin membatalkan surplus' USING ERRCODE = '42501';
  END IF;
  UPDATE public.permintaan_bagian SET status = 'CADANGAN'
    WHERE id = p_permintaan_id AND status = 'TERPENUHI_SURPLUS'
      AND id_workspace = public.get_my_workspace_id() AND public.is_periode_aktif(periode_id);
  RETURN FOUND;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- ------------------------------------------------------------
-- 6. Persetujuan (014) memakai nomor aktif terkecil dan permintaan per orang:
--    daftar_pengqurban = [{ atas_nama, permintaan_kode?: [] }]
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION setujui_pendaftaran(
  p_id UUID, p_id_hewan UUID, p_status_bayar TEXT, p_terbayar INTEGER
)
RETURNS JSONB AS $$
DECLARE
  d          public.pendaftaran_masuk;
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

  SELECT array_agg(btrim(x.isi ->> 'atas_nama') ORDER BY x.urutan) INTO v_nama
    FROM jsonb_array_elements(d.daftar_pengqurban) WITH ORDINALITY x(isi, urutan);
  v_nama := COALESCE(v_nama, ARRAY[COALESCE(NULLIF(btrim(d.atas_nama), ''), d.nama_lengkap)]);
  v_n := cardinality(v_nama);

  SELECT CASE d.jenis_pilihan WHEN 'SAPI_A' THEN harga_sapi_a WHEN 'SAPI_B' THEN harga_sapi_b ELSE harga_kambing END
    INTO v_harga FROM public.workspaces WHERE id = d.id_workspace;
  -- Penitipan sapi dihitung per ekor, berapa pun jumlah namanya
  v_total := COALESCE(v_harga, 0)::BIGINT * CASE d.jenis_pilihan WHEN 'SAPI_B' THEN 1 ELSE v_n END;

  p_terbayar := COALESCE(p_terbayar, 0);
  IF p_status_bayar = 'BELUM_BAYAR' AND p_terbayar <> 0 THEN
    RAISE EXCEPTION 'Status belum bayar tidak boleh disertai nominal' USING ERRCODE = 'P0001';
  END IF;
  IF p_terbayar < 0 OR (p_terbayar = 0 AND (p_status_bayar = 'DP' OR (p_status_bayar = 'LUNAS' AND v_total > 0))) THEN
    RAISE EXCEPTION 'Nominal yang diterima harus lebih dari 0' USING ERRCODE = 'P0001';
  END IF;

  IF p_id_hewan IS NULL THEN
    -- Dua persetujuan "hewan baru" bersamaan mengantre, supaya nomornya tidak sama
    PERFORM pg_advisory_xact_lock(hashtextextended(d.periode_id::TEXT, 0));
  ELSIF d.jenis_pilihan <> 'SAPI_A' THEN
    RAISE EXCEPTION 'hewan titipan selalu dibuatkan hewan baru' USING ERRCODE = '23514';
  ELSE
    SELECT * INTO h FROM public.hewan
      WHERE id = p_id_hewan AND id_workspace = d.id_workspace AND periode_id = d.periode_id AND deleted_at IS NULL
        AND jenis_hewan = 'SAPI' AND starts_with(kode_resi, 'SAPI-A')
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
  END IF;

  FOR i IN 1..v_n LOOP
    -- Sapi: satu ekor untuk seluruh rombongan. Kambing: satu ekor per nama.
    IF p_id_hewan IS NULL AND (i = 1 OR d.jenis_pilihan = 'KAMBING') THEN
      INSERT INTO public.hewan (id_workspace, periode_id, kode_resi, kode_publik, jenis_hewan,
                                sumber_hewan, nama_pengirim, no_hp_pengirim)
        VALUES (d.id_workspace, d.periode_id,
                public.generate_next_kode_resi(d.id_workspace, d.periode_id,
                  CASE d.jenis_pilihan WHEN 'KAMBING' THEN 'KAMBING' ELSE 'SAPI' END, right(d.jenis_pilihan, 1)),
                '', CASE d.jenis_pilihan WHEN 'KAMBING' THEN 'KAMBING' ELSE 'SAPI' END,
                d.sumber_hewan, d.nama_pengirim, d.no_hp_pengirim)
        RETURNING * INTO h;
      v_hewan := v_hewan || h.id;
    END IF;

    IF d.jenis_pilihan = 'SAPI_B' THEN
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
                            'no_hp', d.no_hp, 'id_hewan', v_hewan[1], 'kode_resi', v_hasil -> 0 -> 'kode_resi',
                            'kode_publik', v_hasil -> 0 -> 'kode_publik', 'jamaah', v_hasil);
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- ------------------------------------------------------------
-- 7. Hak akses fungsi eksplisit, lalu minta Data API memuat ulang skema
-- ------------------------------------------------------------
-- Fungsi dalam: hanya dipanggil trigger dan fungsi lain di berkas ini
REVOKE EXECUTE ON FUNCTION kuota_permintaan(UUID, TEXT), isi_dari_antrean(UUID, TEXT), tempatkan_permintaan(), jaga_permintaan(),
  rapikan_permintaan(), permintaan_ikuti_jamaah(), permintaan_ikuti_hewan() FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION generate_next_kode_resi(UUID, UUID, VARCHAR, VARCHAR), buat_hewan_baru(UUID, VARCHAR, VARCHAR),
  atur_permintaan_jamaah(UUID, TEXT[]), alokasi_cadangan_surplus(UUID, UUID, BOOLEAN), batalkan_surplus_item(UUID),
  setujui_pendaftaran(UUID, UUID, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION generate_next_kode_resi(UUID, UUID, VARCHAR, VARCHAR), buat_hewan_baru(UUID, VARCHAR, VARCHAR),
  atur_permintaan_jamaah(UUID, TEXT[]), alokasi_cadangan_surplus(UUID, UUID, BOOLEAN), batalkan_surplus_item(UUID),
  setujui_pendaftaran(UUID, UUID, TEXT, INTEGER) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
