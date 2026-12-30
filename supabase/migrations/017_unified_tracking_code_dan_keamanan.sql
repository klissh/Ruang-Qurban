-- ============================================================
-- MIGRATION 017: Satu kode untuk Tanda Terima dan tracking, serta pembatas tebak kode
-- ============================================================
-- Jalankan setelah 016, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Kode yang sudah beredar tidak diubah dan tetap bisa dilacak.
-- ============================================================
BEGIN;

-- Di Supabase letaknya schema extensions, di Postgres biasa public
CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE hewan             ALTER COLUMN kode_publik      TYPE VARCHAR(24);
ALTER TABLE pendaftaran_masuk ALTER COLUMN kode_pendaftaran TYPE VARCHAR(24);

-- ------------------------------------------------------------
-- 1. Kode acak kriptografis XXXX-XXXX-XXXX, tanpa huruf dan angka yang mirip (I L O U 0 1)
--    30 pilihan per huruf, 12 huruf: sekitar 59 bit. Padanannya di aplikasi: lib/tracking-code.ts
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION generate_secure_tracking_code()
RETURNS TEXT AS $$
DECLARE
  c_huruf CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
  v_bita  BYTEA;
  v_kode  TEXT;
BEGIN
  LOOP
    v_kode := '';
    WHILE length(v_kode) < 12 LOOP
      v_bita := gen_random_bytes(12);
      FOR i IN 0..11 LOOP
        -- 240 = kelipatan 30 terbesar di bawah 256. Sisanya dibuang supaya semua huruf berpeluang sama.
        IF get_byte(v_bita, i) < 240 AND length(v_kode) < 12 THEN
          v_kode := v_kode || substr(c_huruf, get_byte(v_bita, i) % 30 + 1, 1);
        END IF;
      END LOOP;
    END LOOP;
    v_kode := substr(v_kode, 1, 4) || '-' || substr(v_kode, 5, 4) || '-' || substr(v_kode, 9, 4);
    IF NOT EXISTS (SELECT 1 FROM public.hewan WHERE kode_publik = v_kode)
       AND NOT EXISTS (SELECT 1 FROM public.pendaftaran_masuk WHERE kode_pendaftaran = v_kode) THEN
      RETURN v_kode;
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp;

-- Berlaku untuk semua hewan baru: tambah manual, impor Excel, dan persetujuan pendaftaran
CREATE OR REPLACE FUNCTION set_kode_publik()
RETURNS TRIGGER AS $$
BEGIN
  IF COALESCE(NEW.kode_publik, '') = '' THEN
    NEW.kode_publik := public.generate_secure_tracking_code();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- Pembuat kode lama memakai random() yang bisa ditebak
DROP FUNCTION IF EXISTS generate_kode_publik();

-- ------------------------------------------------------------
-- 2. Persetujuan pendaftaran: sama dengan 015, ditambah pemakaian kode Tanda Terima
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
  v_kode     TEXT   := '';  -- '' = dibuatkan trigger set_kode_publik()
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

  -- Hewan baru yang seluruhnya milik satu pendaftar memakai kode di Tanda Terimanya.
  -- Hewan patungan dan rombongan kambing diberi kode sendiri, supaya kode satu keluarga tidak terlihat keluarga lain.
  IF p_id_hewan IS NULL AND (d.jenis_pilihan = 'SAPI_B' OR v_n = CASE d.jenis_pilihan WHEN 'SAPI_A' THEN 7 ELSE 1 END) THEN
    v_kode := d.kode_pendaftaran;
  END IF;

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
                v_kode, CASE d.jenis_pilihan WHEN 'KAMBING' THEN 'KAMBING' ELSE 'SAPI' END,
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
-- 3. Pembatas tebak kode di tracking publik: 15 kode salah dalam 10 menit = blokir 15 menit
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tracking_rate_limit (
  ip_hash       TEXT PRIMARY KEY,  -- hash bergaram dari server; alamat IP tidak pernah disimpan
  fail_count    INTEGER     NOT NULL DEFAULT 0,
  window_start  TIMESTAMPTZ NOT NULL DEFAULT now(),
  blocked_until TIMESTAMPTZ,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tracking_rate_limit_updated ON tracking_rate_limit (updated_at);

-- Sengaja tanpa policy: hanya kunci server yang boleh menyentuhnya
ALTER TABLE tracking_rate_limit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tracking_rate_limit FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON tracking_rate_limit TO service_role;

CREATE OR REPLACE FUNCTION check_tracking_rate_limit(p_ip_hash TEXT)
RETURNS JSONB AS $$
DECLARE
  v_sisa INTEGER;
BEGIN
  -- Baris usang dibersihkan sedikit demi sedikit, tanpa menunggu permintaan lain
  DELETE FROM public.tracking_rate_limit WHERE ip_hash IN (
    SELECT ip_hash FROM public.tracking_rate_limit
      WHERE updated_at < now() - INTERVAL '2 hours' LIMIT 100 FOR UPDATE SKIP LOCKED);
  SELECT ceil(extract(epoch FROM blocked_until - now()))::INTEGER INTO v_sisa
    FROM public.tracking_rate_limit WHERE ip_hash = p_ip_hash AND blocked_until > now();
  RETURN jsonb_build_object('allowed', v_sisa IS NULL, 'retry_after_sec', COALESCE(v_sisa, 0));
END;
$$ LANGUAGE plpgsql SET search_path = '';

CREATE OR REPLACE FUNCTION record_tracking_failure(p_ip_hash TEXT)
RETURNS VOID AS $$
  INSERT INTO public.tracking_rate_limit AS t (ip_hash, fail_count) VALUES (p_ip_hash, 1)
  ON CONFLICT (ip_hash) DO UPDATE SET
    fail_count    = CASE WHEN t.window_start < now() - INTERVAL '10 minutes' THEN 1 ELSE t.fail_count + 1 END,
    window_start  = CASE WHEN t.window_start < now() - INTERVAL '10 minutes' THEN now() ELSE t.window_start END,
    blocked_until = CASE WHEN t.window_start >= now() - INTERVAL '10 minutes' AND t.fail_count + 1 >= 15
                         THEN now() + INTERVAL '15 minutes' ELSE t.blocked_until END,
    updated_at    = now();
$$ LANGUAGE sql SET search_path = '';

-- ------------------------------------------------------------
-- 4. Hak akses fungsi eksplisit, lalu minta Data API memuat ulang skema
-- ------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION generate_secure_tracking_code(), check_tracking_rate_limit(TEXT), record_tracking_failure(TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION generate_secure_tracking_code(), check_tracking_rate_limit(TEXT), record_tracking_failure(TEXT)
  TO service_role;
REVOKE EXECUTE ON FUNCTION set_kode_publik() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION setujui_pendaftaran(UUID, UUID, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION setujui_pendaftaran(UUID, UUID, TEXT, INTEGER) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
