-- ============================================================
-- MIGRATION 014: Pendaftaran rombongan, biaya flat penitipan, dan info masjid untuk pendaftar
-- ============================================================
-- Jalankan setelah 013, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Kode Sprint 5 yang masih terpasang tetap jalan:
-- nama dan parameter setujui_pendaftaran() tidak berubah, jawabannya hanya bertambah.
--
-- PERHATIAN: harga_sapi_b sekarang biaya FLAT per ekor, bukan per orang. Periksa lagi angkanya di Pengaturan.
-- ============================================================
BEGIN;

-- ------------------------------------------------------------
-- 1. Paket yang dibuka, rekening terstruktur, ketentuan, dan kontak panitia
-- ------------------------------------------------------------
ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS sapi_a_aktif         BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS sapi_b_aktif         BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS kambing_aktif        BOOLEAN NOT NULL DEFAULT true,
  -- true = "Tipe C · Penitipan Kambing", false = "Kambing · Paket Masjid"
  ADD COLUMN IF NOT EXISTS kambing_is_penitipan BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS nama_bank            VARCHAR(100),
  ADD COLUMN IF NOT EXISTS kode_bank            VARCHAR(20),
  ADD COLUMN IF NOT EXISTS no_rekening          VARCHAR(50),
  ADD COLUMN IF NOT EXISTS atas_nama_rekening   VARCHAR(150),
  ADD COLUMN IF NOT EXISTS info_pelaksanaan     TEXT,
  ADD COLUMN IF NOT EXISTS info_porsi           TEXT,
  ADD COLUMN IF NOT EXISTS cp_panitia           JSONB NOT NULL DEFAULT '[]'::JSONB;  -- [{ nama, no_hp, peran? }]

-- CASE: jsonb_array_length() galat bila isinya bukan array
ALTER TABLE workspaces DROP CONSTRAINT IF EXISTS workspaces_cp_panitia_check;
ALTER TABLE workspaces ADD CONSTRAINT workspaces_cp_panitia_check
  CHECK (CASE WHEN jsonb_typeof(cp_panitia) = 'array' THEN jsonb_array_length(cp_panitia) <= 3 ELSE false END);

-- Baris tetap dibatasi policy "workspaces_update_super_admin" (004) dan "demo_tanpa_update" (013)
GRANT UPDATE (sapi_a_aktif, sapi_b_aktif, kambing_aktif, kambing_is_penitipan, nama_bank, kode_bank, no_rekening,
              atas_nama_rekening, info_pelaksanaan, info_porsi, cp_panitia)
  ON workspaces TO authenticated;

-- ------------------------------------------------------------
-- 2. Satu pendaftaran bisa memuat beberapa nama
-- ------------------------------------------------------------
ALTER TABLE pendaftaran_masuk
  ADD COLUMN IF NOT EXISTS daftar_pengqurban    JSONB NOT NULL DEFAULT '[]'::JSONB,  -- [{ atas_nama }]
  ADD COLUMN IF NOT EXISTS jumlah_slot          INTEGER NOT NULL DEFAULT 1 CHECK (jumlah_slot BETWEEN 1 AND 7),
  ADD COLUMN IF NOT EXISTS sumber_hewan         VARCHAR(20) CHECK (sumber_hewan IN ('PEDAGANG', 'BAWA_SENDIRI')),
  ADD COLUMN IF NOT EXISTS nama_pengirim        VARCHAR(255),
  ADD COLUMN IF NOT EXISTS no_hp_pengirim       VARCHAR(20),
  ADD COLUMN IF NOT EXISTS sudah_transfer       BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS akad_disetujui       BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS id_jamaah_hasil_list UUID[] NOT NULL DEFAULT '{}'::UUID[],
  ADD COLUMN IF NOT EXISTS id_hewan_hasil_list  UUID[] NOT NULL DEFAULT '{}'::UUID[];

UPDATE pendaftaran_masuk SET
    daftar_pengqurban = jsonb_build_array(jsonb_build_object('atas_nama', COALESCE(NULLIF(btrim(atas_nama), ''), nama_lengkap))),
    jumlah_slot = 1,
    sudah_transfer = (nominal_transfer > 0 OR bukti_bayar_path IS NOT NULL)
  WHERE jsonb_array_length(daftar_pengqurban) = 0;

-- Daftar kosong hanya datang dari kode lama yang belum diganti; persetujuan memakai atas_nama untuk baris itu
ALTER TABLE pendaftaran_masuk DROP CONSTRAINT IF EXISTS pendaftaran_jumlah_nama_check;
ALTER TABLE pendaftaran_masuk ADD CONSTRAINT pendaftaran_jumlah_nama_check
  CHECK (CASE WHEN jsonb_typeof(daftar_pengqurban) = 'array'
              THEN jumlah_slot = greatest(jsonb_array_length(daftar_pengqurban), 1) ELSE false END
         AND (jenis_pilihan <> 'KAMBING' OR jumlah_slot <= 5));

GRANT UPDATE (id_jamaah_hasil_list, id_hewan_hasil_list) ON pendaftaran_masuk TO authenticated;

-- Sama seperti 012, ditambah pemeriksaan kedua daftar hasil
CREATE OR REPLACE FUNCTION jaga_pendaftaran()
RETURNS TRIGGER AS $$
BEGIN
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;
  IF OLD.status <> 'MENUNGGU' OR NEW.status = 'MENUNGGU' THEN
    RAISE EXCEPTION 'Pendaftaran ini sudah diproses' USING ERRCODE = '42501';
  END IF;
  IF NEW.status = 'DITOLAK' AND (COALESCE(btrim(NEW.alasan_tolak), '') = '' OR NEW.id_jamaah_hasil IS NOT NULL
      OR cardinality(NEW.id_jamaah_hasil_list) + cardinality(NEW.id_hewan_hasil_list) > 0) THEN
    RAISE EXCEPTION 'Penolakan wajib menyertakan alasan' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'DISETUJUI' AND (
    NEW.id_jamaah_hasil IS NULL OR NEW.id_jamaah_hasil IS DISTINCT FROM NEW.id_jamaah_hasil_list[1]
    OR cardinality(NEW.id_jamaah_hasil_list) <> NEW.jumlah_slot
    OR cardinality(NEW.id_jamaah_hasil_list) <> (
      SELECT count(*) FROM public.jamaah
      WHERE id = ANY (NEW.id_jamaah_hasil_list) AND id_workspace = NEW.id_workspace AND deleted_at IS NULL)
    OR cardinality(NEW.id_hewan_hasil_list) <> (
      SELECT count(DISTINCT id_hewan) FROM public.jamaah
      WHERE id = ANY (NEW.id_jamaah_hasil_list) AND id_hewan = ANY (NEW.id_hewan_hasil_list))
  ) THEN
    RAISE EXCEPTION 'Persetujuan wajib menghasilkan data jamaah' USING ERRCODE = '23514';
  END IF;
  NEW.diproses_oleh := auth.uid();
  NEW.diproses_nama := (SELECT nama_lengkap FROM public.profiles WHERE id = auth.uid());
  NEW.diproses_pada := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- ------------------------------------------------------------
-- 3. Setujui satu rombongan dalam satu transaksi: seluruh nama tercatat, atau tidak sama sekali.
--    p_id_hewan NULL = hewan baru; terisi hanya untuk SAPI_A. p_terbayar = uang seluruh rombongan.
--    Bukan SECURITY DEFINER: RLS dan penjaga kolom tetap berlaku. NULL = sudah diproses orang lain.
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
  v_awalan   TEXT;
  v_nomor    INTEGER;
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

  v_awalan := CASE d.jenis_pilihan WHEN 'SAPI_A' THEN 'SAPI-A' WHEN 'SAPI_B' THEN 'SAPI-B' ELSE 'KMB-' END;
  IF p_id_hewan IS NULL THEN
    -- Dua persetujuan "hewan baru" bersamaan mengantre, supaya nomornya tidak sama
    PERFORM pg_advisory_xact_lock(hashtextextended(d.periode_id::TEXT, 0));
    -- Hewan terhapus ikut dihitung supaya nomornya tidak dipakai ulang
    SELECT COALESCE(max(substring(kode_resi FROM '\d+$')::INT), 0) INTO v_nomor
      FROM public.hewan
      WHERE id_workspace = d.id_workspace AND periode_id = d.periode_id AND starts_with(kode_resi, v_awalan);
  ELSIF d.jenis_pilihan <> 'SAPI_A' THEN
    RAISE EXCEPTION 'hewan titipan selalu dibuatkan hewan baru' USING ERRCODE = '23514';
  ELSE
    SELECT * INTO h FROM public.hewan
      WHERE id = p_id_hewan AND id_workspace = d.id_workspace AND periode_id = d.periode_id AND deleted_at IS NULL
        AND jenis_hewan = 'SAPI' AND starts_with(kode_resi, v_awalan)
        AND status IN ('TERDAFTAR', 'SAMPAI_MASJID', 'MENUNGGU_SEMBELIH')
      FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'hewan tujuan tidak sesuai pilihan jamaah atau sudah masuk proses sembelih' USING ERRCODE = '23514';
    END IF;
    v_nomor := 7 - (SELECT count(*) FROM public.jamaah WHERE id_hewan = h.id AND deleted_at IS NULL);
    IF v_nomor < v_n THEN
      RAISE EXCEPTION 'sisa slot % tinggal %, rombongan ini butuh %', h.kode_resi, v_nomor, v_n USING ERRCODE = '23514';
    END IF;
    v_hewan := ARRAY[h.id];
  END IF;

  FOR i IN 1..v_n LOOP
    -- Sapi: satu ekor untuk seluruh rombongan. Kambing: satu ekor per nama.
    IF p_id_hewan IS NULL AND (i = 1 OR d.jenis_pilihan = 'KAMBING') THEN
      v_nomor := v_nomor + 1;
      INSERT INTO public.hewan (id_workspace, periode_id, kode_resi, kode_publik, jenis_hewan,
                                sumber_hewan, nama_pengirim, no_hp_pengirim)
        VALUES (d.id_workspace, d.periode_id,
                -- Sama dengan generateKodeResi() di lib/utils.ts: SAPI-A01, KMB-001
                v_awalan || lpad(v_nomor::TEXT, greatest(length(v_nomor::TEXT), CASE d.jenis_pilihan WHEN 'KAMBING' THEN 3 ELSE 2 END), '0'),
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
      VALUES (d.id_workspace, d.periode_id, h.id, v_nama[i], d.no_hp, d.alamat_lengkap, d.metode_ambil, d.catatan_khusus,
              -- Harga belum diatur: tagihan baru diketahui bila bendahara menyatakan lunas
              COALESCE(v_tagihan, CASE p_status_bayar WHEN 'LUNAS' THEN v_terbayar ELSE 0 END),
              v_terbayar, p_status_bayar, d.bukti_bayar_path)
      RETURNING * INTO j;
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
-- 4. Hak akses eksplisit, lalu minta Data API memuat ulang skema
-- ------------------------------------------------------------
REVOKE ALL ON pendaftaran_masuk FROM PUBLIC, anon;
GRANT ALL ON pendaftaran_masuk TO service_role;
REVOKE EXECUTE ON FUNCTION jaga_pendaftaran(), setujui_pendaftaran(UUID, UUID, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION jaga_pendaftaran(), setujui_pendaftaran(UUID, UUID, TEXT, INTEGER) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
