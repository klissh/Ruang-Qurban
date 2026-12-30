-- ============================================================
-- MIGRATION 018: Satu kode lacak untuk semua persetujuan pendaftaran
-- ============================================================
-- Jalankan setelah 017, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Kode hewan yang sudah ada tidak diubah.
-- ============================================================
BEGIN;

-- ------------------------------------------------------------
-- 1. Semua hewan baru berkode 12 huruf. Kolomnya sengaja tanpa DEFAULT: isi kosong maupun NULL
--    diisi trigger ini, jadi pembuat kode tidak perlu dibuka untuk authenticated.
--    Kode 8 huruf yang dikirim langsung juga diganti, kecuali kode contoh di halaman tracking.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_kode_publik()
RETURNS TRIGGER AS $$
BEGIN
  IF COALESCE(NEW.kode_publik, '') = ''
     OR (NEW.kode_publik ~ '^[A-Z0-9]{4}-[A-Z0-9]{4}$' AND NEW.kode_publik <> 'DEMO-2026') THEN
    NEW.kode_publik := public.generate_secure_tracking_code();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ------------------------------------------------------------
-- 2. Persetujuan pendaftaran: sama dengan 017, tetapi kode Tanda Terima selalu menjadi kode hewan
--    kecuali sapinya sudah berisi keluarga lain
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
-- 3. Penjaga kolom (dari 011) mengizinkan satu perubahan kode_publik itu saja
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
  -- Hanya untuk setujui_pendaftaran(): hewan kosong mengambil kode pendaftaran yang sedang disetujui
  IF v_data AND NEW.kode_publik IS DISTINCT FROM OLD.kode_publik
     AND NOT EXISTS (SELECT 1 FROM public.jamaah WHERE id_hewan = OLD.id AND deleted_at IS NULL)
     AND EXISTS (SELECT 1 FROM public.pendaftaran_masuk WHERE kode_pendaftaran = NEW.kode_publik AND status = 'MENUNGGU'
                   AND id_workspace = OLD.id_workspace AND periode_id = OLD.periode_id) THEN
    v_boleh := v_boleh || ARRAY['kode_publik'];
  END IF;

  IF to_jsonb(NEW) - v_boleh IS DISTINCT FROM to_jsonb(OLD) - v_boleh THEN
    RAISE EXCEPTION 'Tidak punya izin mengubah kolom ini pada hewan' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- ------------------------------------------------------------
-- 4. Hak akses fungsi eksplisit, lalu minta Data API memuat ulang skema
-- ------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION set_kode_publik(), jaga_kolom_hewan() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION setujui_pendaftaran(UUID, UUID, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION setujui_pendaftaran(UUID, UUID, TEXT, INTEGER) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
