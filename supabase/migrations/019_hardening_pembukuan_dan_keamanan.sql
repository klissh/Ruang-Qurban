-- ============================================================
-- MIGRATION 019: Hardening pembukuan, kuota, dan pendaftaran
-- ============================================================
-- Jalankan setelah 018, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Yang diisi hanya snapshot harga pendaftaran lama yang masih kosong;
-- data hewan, jamaah, dan pembayaran yang sudah ada tidak diubah.
-- ============================================================
BEGIN;

-- ------------------------------------------------------------
-- 1. Harga saat mendaftar dan kunci anti kirim ganda
-- ------------------------------------------------------------
ALTER TABLE pendaftaran_masuk
  ADD COLUMN IF NOT EXISTS harga_satuan_snapshot  INTEGER CHECK (harga_satuan_snapshot >= 0),
  ADD COLUMN IF NOT EXISTS total_tagihan_snapshot INTEGER CHECK (total_tagihan_snapshot >= 0),
  ADD COLUMN IF NOT EXISTS idempotency_key        UUID;

CREATE UNIQUE INDEX IF NOT EXISTS pendaftaran_masuk_idempotency_key
  ON pendaftaran_masuk (id_workspace, idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Harga yang memang belum diatur tetap NULL. Penitipan sapi dihitung per ekor, bukan per nama.
UPDATE pendaftaran_masuk d
  SET harga_satuan_snapshot  = x.harga,
      total_tagihan_snapshot = least(x.harga::BIGINT * CASE d.jenis_pilihan WHEN 'SAPI_B' THEN 1 ELSE d.jumlah_slot END, 2147483647)
  FROM (SELECT p.id, CASE p.jenis_pilihan WHEN 'SAPI_A' THEN w.harga_sapi_a WHEN 'SAPI_B' THEN w.harga_sapi_b ELSE w.harga_kambing END AS harga
          FROM pendaftaran_masuk p JOIN workspaces w ON w.id = p.id_workspace
          WHERE p.total_tagihan_snapshot IS NULL) x
  WHERE d.id = x.id AND x.harga IS NOT NULL;

-- ------------------------------------------------------------
-- 2. Jamaah hanya boleh masuk ke hewan sejenis yang belum masuk proses sembelih.
--    Berlaku untuk tambah, pindah, dan tukar oleh panitia, dari API mana pun datangnya.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION kelompok_hewan(p_jenis TEXT, p_kode_resi TEXT)
RETURNS TEXT AS $$
  SELECT CASE WHEN p_jenis = 'KAMBING' THEN 'Kambing' WHEN starts_with(p_kode_resi, 'SAPI-B') THEN 'Sapi B' ELSE 'Sapi A' END;
$$ LANGUAGE sql IMMUTABLE SET search_path = '';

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
    IF public.kelompok_hewan(v_asal.jenis_hewan, v_asal.kode_resi) <> public.kelompok_hewan(v_tujuan.jenis_hewan, v_tujuan.kode_resi) THEN
      RAISE EXCEPTION 'jamaah % hanya bisa dipindah ke sesama %, karena tagihannya berbeda',
        public.kelompok_hewan(v_asal.jenis_hewan, v_asal.kode_resi), public.kelompok_hewan(v_asal.jenis_hewan, v_asal.kode_resi) USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

DROP TRIGGER IF EXISTS trg_jamaah_masuk_hewan ON jamaah;
CREATE TRIGGER trg_jamaah_masuk_hewan BEFORE INSERT OR UPDATE OF id_hewan ON jamaah
  FOR EACH ROW EXECUTE FUNCTION jaga_jamaah_masuk_hewan();

-- ------------------------------------------------------------
-- 3. Hapus jamaah dan hapus hewan dalam satu transaksi. RLS dan penjaga kolom pemanggil tetap berlaku.
--    NULL = tidak ditemukan, sudah dihapus, atau periodenya sudah diarsipkan.
-- ------------------------------------------------------------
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

  -- Biaya Sapi B tersimpan di satu nama untuk seekor sapi: tidak boleh ikut hilang bersama nama itu
  IF public.kelompok_hewan(h.jenis_hewan, h.kode_resi) = 'Sapi B' AND (j.nominal_tagihan > 0 OR j.nominal_terbayar > 0) THEN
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

CREATE OR REPLACE FUNCTION hapus_hewan(p_id UUID)
RETURNS JSONB AS $$
DECLARE
  h          public.hewan;
  v_nama     TEXT;
  v_jumlah   INTEGER;
  v_terbayar BIGINT;
BEGIN
  SELECT * INTO h FROM public.hewan
    WHERE id = p_id AND deleted_at IS NULL AND id_workspace = public.get_my_workspace_id() FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM 1 FROM public.jamaah WHERE id_hewan = h.id AND deleted_at IS NULL ORDER BY id FOR UPDATE;
  SELECT count(*), COALESCE(sum(nominal_terbayar), 0), min(nama_lengkap) FILTER (WHERE status_antar = 'SUDAH_DIANTAR')
    INTO v_jumlah, v_terbayar, v_nama FROM public.jamaah WHERE id_hewan = h.id AND deleted_at IS NULL;
  IF v_nama IS NOT NULL THEN
    RAISE EXCEPTION 'daging % sudah diterima, jadi % tidak bisa dihapus', v_nama, h.kode_resi USING ERRCODE = '23514';
  END IF;
  -- Permintaan bagian ikut batal, dan penerima surplus dari hewan ini kembali mengantre (trigger 015)
  UPDATE public.jamaah SET deleted_at = now() WHERE id_hewan = h.id AND deleted_at IS NULL;
  UPDATE public.hewan  SET deleted_at = now() WHERE id = h.id;
  RETURN jsonb_build_object('kode_resi', h.kode_resi, 'jumlah_jamaah', v_jumlah, 'nominal_terbayar', v_terbayar);
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- ------------------------------------------------------------
-- 4. Kuota: antrean di hewan sendiri, lalu sisa stok antar sapi. Dihitung sekali untuk semua hewan.
-- ------------------------------------------------------------
-- Internal. Menaikkan CADANGAN di hewannya sendiri selama kuotanya masih ada, urut antrean. Mengembalikan id yang naik.
CREATE OR REPLACE FUNCTION naikkan_antrean_sendiri(p_workspace_id UUID, p_periode_id UUID, p_hanya_sapi_a BOOLEAN)
RETURNS UUID[] AS $$
DECLARE
  v_naik UUID[];
BEGIN
  PERFORM 1 FROM public.hewan
    WHERE id_workspace = p_workspace_id AND periode_id = p_periode_id AND deleted_at IS NULL
      AND (NOT p_hanya_sapi_a OR (jenis_hewan = 'SAPI' AND starts_with(kode_resi, 'SAPI-A')))
    ORDER BY id FOR UPDATE;

  WITH antre AS (
    SELECT b.id, b.id_hewan, b.kode_item, row_number() OVER (PARTITION BY b.id_hewan, b.kode_item ORDER BY b.urutan_antrean) AS urut
      FROM public.permintaan_bagian b JOIN public.hewan h ON h.id = b.id_hewan
      WHERE b.id_workspace = p_workspace_id AND b.periode_id = p_periode_id AND b.status = 'CADANGAN' AND h.deleted_at IS NULL
        AND (NOT p_hanya_sapi_a OR (h.jenis_hewan = 'SAPI' AND starts_with(h.kode_resi, 'SAPI-A')))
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

-- Dipanggil setelah kuota_per_hewan dinaikkan. Berlaku untuk Sapi A, Sapi B, dan kambing: tiap hewan hanya untuk antreannya sendiri.
CREATE OR REPLACE FUNCTION promosikan_cadangan_kuota_naik(p_workspace_id UUID, p_periode_id UUID)
RETURNS INTEGER AS $$
BEGIN
  IF p_workspace_id IS DISTINCT FROM public.get_my_workspace_id() OR NOT public.has_perm('data_hewan') OR public.di_demo() THEN
    RAISE EXCEPTION 'Tidak punya izin menaikkan antrean' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.periode_qurban WHERE id = p_periode_id AND id_workspace = p_workspace_id AND status = 'aktif') THEN
    RAISE EXCEPTION 'Periode ini sudah diarsipkan' USING ERRCODE = 'P0001';
  END IF;
  RETURN cardinality(public.naikkan_antrean_sendiri(p_workspace_id, p_periode_id, false));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Aturan dan bentuk jawabannya sama dengan 015. Sisa kuota tiap donor dihitung sekali, lalu slot kosong
-- (urut kode sapi) dipasangkan dengan antrean (urut antrean), bukan dicari ulang untuk tiap antrean.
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

  -- Hanya Sapi A. Sapi B milik penitipnya, jadi tidak pernah menjadi donor maupun penerima.
  -- Hewan sendiri didahulukan. Sesudahnya, sapi yang masih mengantre pasti tidak punya sisa,
  -- jadi tidak mungkin menjadi donor bagi dirinya sendiri.
  v_id := public.naikkan_antrean_sendiri(p_workspace_id, p_periode_id, true);

  WITH antre AS (
    SELECT b.id, b.kode_item, row_number() OVER (PARTITION BY b.kode_item ORDER BY b.urutan_antrean) AS urut
      FROM public.permintaan_bagian b JOIN public.hewan h ON h.id = b.id_hewan
      WHERE b.id_workspace = p_workspace_id AND b.periode_id = p_periode_id AND b.status = 'CADANGAN'
        AND h.jenis_hewan = 'SAPI' AND starts_with(h.kode_resi, 'SAPI-A') AND h.deleted_at IS NULL
  ), kuota AS MATERIALIZED (
    SELECT k.kode_item, public.kuota_permintaan(p_workspace_id, k.kode_item) AS batas FROM (SELECT DISTINCT kode_item FROM antre) k
  ), donor AS (
    SELECT h.id, h.kode_resi FROM public.hewan h
      WHERE h.id_workspace = p_workspace_id AND h.periode_id = p_periode_id AND h.deleted_at IS NULL
        AND h.jenis_hewan = 'SAPI' AND starts_with(h.kode_resi, 'SAPI-A')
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
      AND h.jenis_hewan = 'SAPI' AND starts_with(h.kode_resi, 'SAPI-A');
  RETURN jsonb_build_object('terpenuhi_count', jsonb_array_length(v_detail), 'masih_cadangan_count', v_sisa, 'detail', v_detail);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- ------------------------------------------------------------
-- 5. Persetujuan pendaftaran: sama dengan 018, tetapi memakai harga saat mendaftar dan menegakkan batas nominal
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

  -- Tagihan mengikuti harga saat mendaftar. Harga workspace hanya dipakai bila saat itu belum diatur.
  v_harga := d.harga_satuan_snapshot;
  v_total := d.total_tagihan_snapshot;
  IF v_total IS NULL THEN
    SELECT CASE d.jenis_pilihan WHEN 'SAPI_A' THEN harga_sapi_a WHEN 'SAPI_B' THEN harga_sapi_b ELSE harga_kambing END
      INTO v_harga FROM public.workspaces WHERE id = d.id_workspace;
    -- Penitipan sapi dihitung per ekor, berapa pun jumlah namanya. NULL = harga belum diatur.
    v_total := v_harga::BIGINT * CASE d.jenis_pilihan WHEN 'SAPI_B' THEN 1 ELSE v_n END;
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
    -- Sapi yang masih kosong memakai kode pendaftar pertamanya. Yang sudah berisi tetap memegang
    -- kodenya; kode pendaftar berikutnya menuju sapi yang sama lewat id_jamaah_hasil_list.
    IF v_sisa = 7 AND NOT EXISTS (SELECT 1 FROM public.hewan WHERE kode_publik = d.kode_pendaftaran) THEN
      UPDATE public.hewan SET kode_publik = d.kode_pendaftaran WHERE id = h.id RETURNING * INTO h;
    END IF;
  END IF;

  FOR i IN 1..v_n LOOP
    -- Sapi: satu ekor untuk seluruh rombongan. Kambing: satu ekor per nama.
    IF p_id_hewan IS NULL AND (i = 1 OR d.jenis_pilihan = 'KAMBING') THEN
      INSERT INTO public.hewan (id_workspace, periode_id, kode_resi, kode_publik, jenis_hewan,
                                sumber_hewan, nama_pengirim, no_hp_pengirim)
        VALUES (d.id_workspace, d.periode_id,
                public.generate_next_kode_resi(d.id_workspace, d.periode_id,
                  CASE d.jenis_pilihan WHEN 'KAMBING' THEN 'KAMBING' ELSE 'SAPI' END, right(d.jenis_pilihan, 1)),
                -- Pendaftaran kambing lama bisa lebih dari satu ekor: ekor berikutnya dibuatkan kode oleh trigger
                CASE i WHEN 1 THEN d.kode_pendaftaran ELSE '' END, CASE d.jenis_pilihan WHEN 'KAMBING' THEN 'KAMBING' ELSE 'SAPI' END,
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
                            'kode_pendaftaran', d.kode_pendaftaran,
                            'no_hp', d.no_hp, 'id_hewan', v_hewan[1], 'kode_resi', v_hasil -> 0 -> 'kode_resi',
                            'kode_publik', v_hasil -> 0 -> 'kode_publik', 'jamaah', v_hasil);
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- ------------------------------------------------------------
-- 6. Hak akses fungsi eksplisit, lalu minta Data API memuat ulang skema
-- ------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION jaga_jamaah_masuk_hewan(), naikkan_antrean_sendiri(UUID, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION kelompok_hewan(TEXT, TEXT), hapus_jamaah(UUID), hapus_hewan(UUID), promosikan_cadangan_kuota_naik(UUID, UUID),
  alokasi_cadangan_surplus(UUID, UUID, BOOLEAN), setujui_pendaftaran(UUID, UUID, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION kelompok_hewan(TEXT, TEXT), hapus_jamaah(UUID), hapus_hewan(UUID), promosikan_cadangan_kuota_naik(UUID, UUID),
  alokasi_cadangan_surplus(UUID, UUID, BOOLEAN), setujui_pendaftaran(UUID, UUID, TEXT, INTEGER) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
