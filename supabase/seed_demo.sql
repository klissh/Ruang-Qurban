-- ============================================================
-- DATA CONTOH: Masjid Al-Ikhlas (Demo)
-- ============================================================
-- Jalankan setelah migrasi 020. Boleh dijalankan ulang kapan saja untuk mengembalikan demo ke awal.
-- Seluruh nama, alamat, dan nomor di sini karangan. Awalan 0800-0000 dipakai supaya tidak menghubungi siapa pun.
-- Hanya workspace demo yang disentuh; data masjid lain tidak pernah dibaca maupun diubah.
-- ============================================================
BEGIN;

DO $$
DECLARE
  c_urutan CONSTANT TEXT[] := ARRAY['TERDAFTAR', 'SAMPAI_MASJID', 'MENUNGGU_SEMBELIH', 'DIPANGGIL', 'SEDANG_DISEMBELIH',
                                    'SUDAH_DISEMBELIH', 'PENGULITAN', 'PENCACAHAN', 'PACKING', 'SELESAI'];
  -- 35 dan 14 nama: gabungannya baru berulang setelah orang ke-70
  c_depan CONSTANT TEXT[] := ARRAY['Ahmad', 'Siti', 'Budi', 'Nur', 'Hasan', 'Dewi', 'Rizky', 'Fatimah', 'Agus', 'Rina', 'Yusuf',
    'Aisyah', 'Hendra', 'Laila', 'Irfan', 'Wulan', 'Fajar', 'Khadijah', 'Bayu', 'Maryam', 'Dimas', 'Zahra', 'Arif', 'Indah',
    'Taufik', 'Salma', 'Reza', 'Halimah', 'Eko', 'Nabila', 'Iqbal', 'Ratna', 'Farhan', 'Sari', 'Umar'];
  c_belakang CONSTANT TEXT[] := ARRAY['Hidayat', 'Rahmawati', 'Santoso', 'Azizah', 'Firmansyah', 'Lestari', 'Pratama',
    'Maulana', 'Wibowo', 'Anggraini', 'Ramadhan', 'Kurniawan', 'Permata', 'Setiawan'];
  c_jalan CONSTANT TEXT[] := ARRAY['Melati', 'Kenanga', 'Anggrek', 'Mawar', 'Cempaka', 'Flamboyan', 'Dahlia'];
  c_catatan CONSTANT TEXT[] := ARRAY['Daging dibagi dua kantong', 'Hubungi dulu sebelum diantar', 'Tanpa jeroan',
    'Titip ke tetangga bila rumah kosong', 'Hati dan paru dipisah'];
  c_kurir CONSTANT TEXT[] := ARRAY['Pak Joko', 'Mas Andi', 'Pak Rahmat'];
  c_antar CONSTANT TEXT[] := ARRAY['SUDAH_DIANTAR', 'SEDANG_DIANTAR', 'SUDAH_DIANTAR', 'GAGAL_DIANTAR', 'SEDANG_DIANTAR',
    'SUDAH_DIANTAR', 'BELUM_DIANTAR'];
  v_tahun  INT := EXTRACT(YEAR FROM now())::INT;
  v_ws     UUID;
  v_arsip  UUID;
  v_aktif  UUID;
  v_hewan  UUID;
  v_jamaah UUID;
  v_no     INT := 0;  -- nomor urut orang
  v_tahap  INT;
  v_mulai  TIMESTAMPTZ;
  v_harga  INT;
  v_bayar  TEXT;
  v_metode TEXT;
  v_antar  TEXT;
  v_kurir  TEXT;
  v_waktu  TIMESTAMPTZ;
  h        RECORD;
BEGIN
  IF EXISTS (SELECT 1 FROM workspaces WHERE slug = 'demo' AND NOT is_demo) THEN
    RAISE EXCEPTION 'Slug "demo" sudah dipakai masjid sungguhan. Tidak ada yang diubah.';
  END IF;

  -- Akun pengunjung lama dibersihkan: Supabase tidak menghapusnya sendiri
  DELETE FROM auth.users u WHERE u.is_anonymous AND u.created_at < now() - INTERVAL '1 day'
    AND NOT EXISTS (SELECT 1 FROM profiles p JOIN workspaces w ON w.id = p.id_workspace WHERE p.id = u.id AND NOT w.is_demo);

  INSERT INTO workspaces (nama, slug, is_demo) VALUES ('Masjid Al-Ikhlas (Demo)', 'demo', true)
  ON CONFLICT (slug) DO UPDATE SET nama = EXCLUDED.nama, deleted_at = NULL
  RETURNING id INTO v_ws;
  UPDATE workspaces SET sapi_a_aktif = true, sapi_b_aktif = true, kambing_aktif = true, kambing_is_penitipan = true,
    harga_sapi_a = 3500000, harga_sapi_b = 1000000, harga_kambing = 100000,
    nama_bank = 'Bank Contoh', kode_bank = '000', no_rekening = '0000000000',
    atas_nama_rekening = 'Panitia Qurban (contoh, jangan ditransfer)', info_rekening = NULL,
    info_pelaksanaan = '10 Dzulhijjah, mulai pukul 07.00 di halaman masjid (contoh).',
    info_porsi = 'Tiap pengqurban menerima 2 kg daging dan 5 paket untuk dibagikan. Sisanya dibagikan ke warga sekitar masjid (contoh).',
    porsi_sapi = '2 kg daging + 5 kantong', porsi_kambing = '1/3 bagian daging',
    catatan_pendaftaran = 'Data ini hanya contoh.',
    cp_panitia = '[{"nama": "Pak Ridwan", "no_hp": "0800-0000-9001", "peran": "Ketua panitia"},
                   {"nama": "Bu Aminah", "no_hp": "0800-0000-9002", "peran": "Bendahara"}]',
    permintaan_aktif = true, maks_permintaan_sapi = 2, maks_permintaan_kambing = NULL,
    -- Bawaan migrasi 015, ditambah satu pilihan buatan masjid
    katalog_permintaan = '[
      {"kode":"kaki","label":"Kaki","aktif":true,"punya_kuota":true,"kuota_per_hewan":4,"berlaku_untuk":"SEMUA"},
      {"kode":"buntut","label":"Buntut","aktif":true,"punya_kuota":true,"kuota_per_hewan":1,"berlaku_untuk":"SEMUA"},
      {"kode":"kepala","label":"Kepala","aktif":true,"punya_kuota":true,"kuota_per_hewan":1,"berlaku_untuk":"SEMUA"},
      {"kode":"iga","label":"Iga","aktif":true,"punya_kuota":true,"kuota_per_hewan":4,"berlaku_untuk":"SAPI"},
      {"kode":"tanpa_tulang","label":"Tanpa Tulang","aktif":true,"punya_kuota":false,"kuota_per_hewan":null,"berlaku_untuk":"SEMUA"},
      {"kode":"sembelih_sendiri","label":"Sembelih Sendiri","aktif":true,"punya_kuota":false,"kuota_per_hewan":null,"berlaku_untuk":"SEMUA"},
      {"kode":"kulit_utuh","label":"Kulit Utuh","aktif":true,"punya_kuota":true,"kuota_per_hewan":1,"berlaku_untuk":"KAMBING"}
    ]'
    WHERE id = v_ws;

  DELETE FROM pendaftaran_masuk WHERE id_workspace = v_ws;
  DELETE FROM jamaah            WHERE id_workspace = v_ws;  -- riwayat pengantaran ikut terhapus
  DELETE FROM hewan             WHERE id_workspace = v_ws;  -- riwayat status ikut terhapus
  -- Paket kembali ke empat bawaan, semuanya ditawarkan
  DELETE FROM paket_qurban      WHERE id_workspace = v_ws AND NOT is_default;
  UPDATE paket_qurban p SET nama = x.nama, deskripsi = x.deskripsi, harga = x.harga, porsi = x.porsi, aktif = true
    FROM (VALUES
      ('A', 'Sapi Paket Masjid',         'Patungan 1/7 sapi yang disediakan masjid',        3500000, '2 kg daging + 5 kantong'),
      ('B', 'Sapi Penitipan Sendiri',    'Titip sapi sendiri, biaya pemotongan per ekor',   1000000, '2 kg daging + 5 kantong'),
      ('C', 'Kambing Paket Masjid',      'Kambing disediakan masjid',                       3000000, '1/3 bagian daging'),
      ('D', 'Kambing Penitipan Sendiri', 'Titip kambing sendiri, biaya pemotongan per ekor', 100000, '1/3 bagian daging')
    ) x(huruf, nama, deskripsi, harga, porsi)
    WHERE p.id_workspace = v_ws AND p.kode_huruf = x.huruf;
  DELETE FROM kurir             WHERE id_workspace = v_ws;
  DELETE FROM periode_qurban    WHERE id_workspace = v_ws;

  INSERT INTO kurir (id_workspace, nama, no_hp)
    SELECT v_ws, nama, '0800-0000-90' || lpad(i::TEXT, 2, '0') FROM unnest(c_kurir) WITH ORDINALITY k(nama, i);
  INSERT INTO periode_qurban (id_workspace, tahun, nama_event, status, diarsipkan_pada)
    VALUES (v_ws, v_tahun - 1, 'Qurban ' || v_tahun - 1, 'arsip', now() - INTERVAL '11 months') RETURNING id INTO v_arsip;
  INSERT INTO periode_qurban (id_workspace, tahun, nama_event, status)
    VALUES (v_ws, v_tahun, 'Qurban ' || v_tahun, 'aktif') RETURNING id INTO v_aktif;

  FOR h IN
    SELECT * FROM (VALUES
      -- arsip, kode, jumlah orang, tahap, status penerimaan
      (false, 'SAPI-A01', 7, 'SELESAI',           'TERVERIFIKASI'),
      (false, 'SAPI-A02', 7, 'SELESAI',           'TERVERIFIKASI'),
      (false, 'SAPI-A03', 7, 'PACKING',           'TERVERIFIKASI'),
      (false, 'SAPI-A04', 7, 'PENGULITAN',        'TERVERIFIKASI'),
      (false, 'SAPI-A05', 6, 'DIPANGGIL',         'TERVERIFIKASI'),
      (false, 'SAPI-A06', 3, 'TERDAFTAR',         'BELUM_TIBA'),
      (false, 'SAPI-B01', 7, 'PENCACAHAN',        'TERVERIFIKASI'),
      (false, 'SAPI-B02', 7, 'SEDANG_DISEMBELIH', 'TERVERIFIKASI'),
      (false, 'SAPI-B03', 5, 'MENUNGGU_SEMBELIH', 'TERVERIFIKASI'),
      (false, 'SAPI-B04', 2, 'SAMPAI_MASJID',     'TERVERIFIKASI'),
      (false, 'KMB-C01',  1, 'SELESAI',           'TERVERIFIKASI'),
      (false, 'KMB-D01',  1, 'SELESAI',           'TERVERIFIKASI'),
      (false, 'KMB-D02',  1, 'SELESAI',           'TERVERIFIKASI'),
      (false, 'KMB-C02',  1, 'PACKING',           'TERVERIFIKASI'),
      (false, 'KMB-D03',  1, 'PENCACAHAN',        'TERVERIFIKASI'),
      (false, 'KMB-D04',  1, 'PENGULITAN',        'TERVERIFIKASI'),
      (false, 'KMB-C03',  1, 'SUDAH_DISEMBELIH',  'TERVERIFIKASI'),
      (false, 'KMB-D05',  1, 'SEDANG_DISEMBELIH', 'TERVERIFIKASI'),
      (false, 'KMB-D06',  1, 'MENUNGGU_SEMBELIH', 'TERVERIFIKASI'),
      (false, 'KMB-D07',  1, 'SAMPAI_MASJID',     'TERVERIFIKASI'),
      (false, 'KMB-D08',  1, 'TERDAFTAR',         'SALAH_ALAMAT'),
      (false, 'KMB-D09',  1, 'TERDAFTAR',         'PERLU_KONFIRMASI'),
      (true,  'SAPI-A01', 7, 'SELESAI',           'TERVERIFIKASI'),
      (true,  'SAPI-B01', 7, 'SELESAI',           'TERVERIFIKASI'),
      (true,  'KMB-C01',  1, 'SELESAI',           'TERVERIFIKASI'),
      (true,  'KMB-D01',  1, 'SELESAI',           'TERVERIFIKASI'),
      (true,  'KMB-D02',  1, 'SELESAI',           'TERVERIFIKASI')
    ) x(arsip, kode, orang, status, penerimaan)
  LOOP
    v_tahap := array_position(c_urutan, h.status);
    -- Tiap tahap berjarak 20 menit dan tahap terakhir baru saja terjadi
    v_mulai := now() - make_interval(mins => 20 * v_tahap + v_no % 15) - CASE WHEN h.arsip THEN INTERVAL '1 year' ELSE INTERVAL '0' END;
    v_harga := CASE WHEN h.kode LIKE 'SAPI-A%' THEN 3500000 WHEN h.kode LIKE 'SAPI-B%' THEN 1000000
                    WHEN h.kode LIKE 'KMB-C%' THEN 3000000 ELSE 100000 END;

    INSERT INTO hewan (id_workspace, periode_id, kode_resi, kode_publik, jenis_hewan, status, created_at,
                       sumber_hewan, status_penerimaan, nama_pengirim, no_hp_pengirim, ciri_fisik, nametag_terpasang, waktu_tiba,
                       diterima_oleh, dipanggil_pada, bagian_terverifikasi)
    VALUES (v_ws, CASE WHEN h.arsip THEN v_arsip ELSE v_aktif END, h.kode,
            CASE WHEN h.kode = 'SAPI-A01' AND NOT h.arsip THEN 'DEMO-2026' ELSE '' END,
            CASE WHEN h.kode LIKE 'SAPI%' THEN 'SAPI' ELSE 'KAMBING' END, h.status, v_mulai - INTERVAL '14 days',
            CASE WHEN h.penerimaan = 'BELUM_TIBA' THEN NULL WHEN h.kode LIKE 'KMB%' AND v_no % 2 = 0 THEN 'BAWA_SENDIRI' ELSE 'PEDAGANG' END,
            h.penerimaan,
            CASE WHEN h.penerimaan <> 'BELUM_TIBA' THEN 'Kandang Contoh Jaya' END,
            CASE WHEN h.penerimaan <> 'BELUM_TIBA' THEN '0800-0000-9900' END,
            CASE WHEN h.penerimaan <> 'BELUM_TIBA' THEN CASE WHEN h.kode LIKE 'SAPI%' THEN 'Cokelat, tanduk pendek' ELSE 'Putih, telinga hitam' END END,
            h.penerimaan = 'TERVERIFIKASI' AND h.kode <> 'KMB-D07',
            CASE WHEN h.penerimaan <> 'BELUM_TIBA' THEN v_mulai END,
            CASE WHEN h.penerimaan <> 'BELUM_TIBA' THEN 'Pak Ridwan' END,
            CASE WHEN v_tahap >= 4 THEN v_mulai + INTERVAL '60 minutes' END,
            jsonb_build_object('kepala', v_tahap >= 7, 'kaki', v_tahap >= 7, 'buntut', v_tahap >= 8,
                               'kulit_jeroan', v_tahap >= 8, 'karkas', v_tahap >= 8))
    RETURNING id INTO v_hewan;

    INSERT INTO status_log (id_hewan, nama_user, status_lama, status_baru, created_at)
      SELECT v_hewan, CASE WHEN i < 3 THEN 'Pak Ridwan' WHEN i < 7 THEN 'Ust. Hasan' ELSE 'Bu Aminah' END,
             c_urutan[i], c_urutan[i + 1], v_mulai + make_interval(mins => 20 * i)
        FROM generate_series(1, v_tahap - 1) i;

    FOR k IN 1..h.orang LOOP
      v_metode := CASE WHEN v_no % 11 = 9 THEN 'DISEDEKAHKAN' WHEN v_no % 6 = 4 THEN 'AMBIL_SENDIRI' ELSE 'DIANTAR' END;
      IF k > 1 AND h.kode LIKE 'SAPI-B%' THEN
        v_harga := 0;  -- biaya titip sapi flat per ekor: dicatat di nama pertama, status bayarnya ikut nama pertama
      ELSE
        v_bayar := CASE WHEN h.arsip OR h.status = 'SELESAI' THEN 'LUNAS' WHEN v_tahap <= 2 AND k % 2 = 1 THEN 'BELUM_BAYAR'
                        WHEN v_no % 7 = 3 THEN 'DP' ELSE 'LUNAS' END;
      END IF;
      v_antar  := CASE WHEN h.arsip THEN 'SUDAH_DIANTAR' WHEN h.status <> 'SELESAI' THEN 'BELUM_DIANTAR'
                       ELSE c_antar[CASE WHEN h.kode LIKE 'KMB%' THEN right(h.kode, 2)::INT ELSE k END] END;
      -- Yang diambil sendiri tidak pernah sedang atau gagal diantar
      IF v_metode <> 'DIANTAR' AND v_antar <> 'BELUM_DIANTAR' THEN v_antar := 'SUDAH_DIANTAR'; END IF;
      v_kurir  := CASE WHEN v_antar <> 'BELUM_DIANTAR' THEN CASE WHEN v_metode = 'DIANTAR' THEN c_kurir[v_no % 3 + 1] ELSE 'Panitia masjid' END END;
      v_waktu  := CASE WHEN v_antar <> 'BELUM_DIANTAR' THEN v_mulai + make_interval(mins => 20 * v_tahap - 8 + k) END;

      INSERT INTO jamaah (id_workspace, periode_id, id_hewan, nama_lengkap, atas_nama, no_hp, alamat_lengkap, metode_ambil,
                          catatan_khusus, nominal_tagihan, nominal_terbayar, status_bayar, diverifikasi_oleh, diverifikasi_pada,
                          sudah_dipacking, waktu_packing, dipacking_oleh,
                          status_antar, waktu_antar, diantar_oleh, keterangan_gagal, created_at)
      VALUES (v_ws, CASE WHEN h.arsip THEN v_arsip ELSE v_aktif END, v_hewan,
              c_depan[v_no % 35 + 1] || ' ' || c_belakang[v_no % 14 + 1],
              CASE WHEN v_no % 8 = 5 THEN 'Keluarga ' || c_belakang[v_no % 14 + 1] END,
              '0800-0000-' || lpad((v_no + 1)::TEXT, 4, '0'),
              format('Jl. %s No. %s, RT 0%s/RW 0%s (alamat contoh)', c_jalan[v_no % 7 + 1], v_no + 3, v_no % 5 + 1, v_no % 3 + 1),
              v_metode, CASE WHEN v_no % 5 = 2 THEN c_catatan[v_no / 5 % 5 + 1] END,
              v_harga, CASE v_bayar WHEN 'LUNAS' THEN v_harga WHEN 'DP' THEN v_harga / 2 ELSE 0 END, v_bayar,
              CASE WHEN v_bayar <> 'BELUM_BAYAR' THEN 'Bu Aminah' END,
              CASE WHEN v_bayar <> 'BELUM_BAYAR' THEN v_mulai - INTERVAL '10 days' END,
              v_metode <> 'DISEDEKAHKAN' AND (v_tahap = 10 OR (v_tahap = 9 AND k <= 4)),
              CASE WHEN v_metode <> 'DISEDEKAHKAN' AND (v_tahap = 10 OR (v_tahap = 9 AND k <= 4)) THEN v_mulai + make_interval(mins => 20 * v_tahap - 10) END,
              CASE WHEN v_metode <> 'DISEDEKAHKAN' AND (v_tahap = 10 OR (v_tahap = 9 AND k <= 4)) THEN 'Bu Aminah' END,
              v_antar, v_waktu, v_kurir,
              CASE WHEN v_antar = 'GAGAL_DIANTAR' THEN 'Rumah kosong, diantar ulang sore' END,
              v_mulai - INTERVAL '14 days' + make_interval(secs => k))
      RETURNING id INTO v_jamaah;

      IF v_antar <> 'BELUM_DIANTAR' THEN
        INSERT INTO pengantaran_log (id_jamaah, id_workspace, nama_user, status_lama, status_baru, kurir, keterangan, created_at)
          VALUES (v_jamaah, v_ws, 'Bu Aminah', 'BELUM_DIANTAR', v_antar, v_kurir,
                  CASE WHEN v_antar = 'GAGAL_DIANTAR' THEN 'Rumah kosong, diantar ulang sore' END, v_waktu);
      END IF;
      v_no := v_no + 1;
    END LOOP;
  END LOOP;

  -- Permintaan per orang. Statusnya dihitung trigger migrasi 015 dari kuota katalog.
  INSERT INTO permintaan_bagian (id_jamaah, kode_item)
    SELECT j.id, x.item FROM (VALUES
      ('SAPI-A03-1', 'kaki'), ('SAPI-A03-2', 'kaki'), ('SAPI-A03-3', 'kaki'), ('SAPI-A03-4', 'kaki'),
      ('SAPI-A03-5', 'kaki'),    -- kaki kelima: mendapat sisa SAPI-A04 di bawah
      ('SAPI-A03-1', 'tanpa_tulang'), ('SAPI-A03-6', 'buntut'),
      ('SAPI-A04-1', 'kaki'), ('SAPI-A04-2', 'buntut'), ('SAPI-A04-3', 'iga'), ('SAPI-A04-3', 'tanpa_tulang'),
      ('SAPI-A05-1', 'kepala'), ('SAPI-A05-1', 'sembelih_sendiri'),
      ('SAPI-A05-2', 'kepala'),  -- kepala kedua: menunggu di antrean cadangan
      ('SAPI-A06-1', 'kaki'), ('SAPI-B01-1', 'kepala'), ('SAPI-B01-2', 'kaki'),
      ('KMB-D04', 'kaki'), ('KMB-D04', 'kulit_utuh'), ('KMB-D06', 'sembelih_sendiri')
    ) x(kode, item)
    JOIN jamaah j ON j.periode_id = v_aktif AND j.kode_jamaah = x.kode
    ORDER BY x.kode, x.item;
  UPDATE permintaan_bagian SET status = 'TERPENUHI_SURPLUS',
      id_hewan_sumber = (SELECT id FROM hewan WHERE periode_id = v_aktif AND kode_resi = 'SAPI-A04')
    WHERE status = 'CADANGAN' AND kode_item = 'kaki' AND periode_id = v_aktif;

  -- Tanpa foto bukti: demo tidak menyimpan berkas apa pun di storage
  INSERT INTO pendaftaran_masuk (id_workspace, periode_id, kode_pendaftaran, jenis_pilihan, nama_lengkap, atas_nama, daftar_pengqurban,
                                 jumlah_slot, no_hp, alamat_lengkap, metode_ambil, catatan_khusus, sumber_hewan, nama_pengirim,
                                 no_hp_pengirim, sudah_transfer, nominal_transfer, created_at)
  SELECT v_ws, v_aktif, x.kode, x.jenis, x.pendaftar, x.nama[1] || CASE WHEN cardinality(x.nama) > 1 THEN format(' (+%s lainnya)', cardinality(x.nama) - 1) ELSE '' END,
         (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('atas_nama', n, 'permintaan_kode', x.minta -> n)) ORDER BY i) FROM unnest(x.nama) WITH ORDINALITY u(n, i)),
         cardinality(x.nama), x.hp, x.alamat, x.metode, NULL, x.sumber, x.pengirim, x.hp_pengirim, x.transfer > 0, x.transfer,
         now() - make_interval(mins => x.menit)
  FROM (VALUES
    ('DEMO-2026-0001', 'SAPI_A', 'Hamzah Nugroho', ARRAY['Hamzah Nugroho'], '0800-0000-0201',
     'Jl. Melati No. 88, RT 02/RW 01 (alamat contoh)', 'DIANTAR', '{"Hamzah Nugroho": ["kaki"]}'::JSONB, NULL, NULL, NULL, 3500000, 300),
    ('DEMO-2026-0002', 'KAMBING_D', 'Aminah Puspita', ARRAY['Aminah Puspita'], '0800-0000-0202',
     NULL, 'AMBIL_SENDIRI', '{"Aminah Puspita": ["sembelih_sendiri"]}', 'BAWA_SENDIRI', NULL, NULL, 100000, 180),
    ('DEMO-2026-0003', 'SAPI_A', 'Fauzan Hakim', ARRAY['Fauzan Hakim', 'Mira Hakim', 'Rafi Hakim', 'Nadia Hakim'], '0800-0000-0203',
     'Jl. Kenanga No. 17, RT 03/RW 02 (alamat contoh)', 'DIANTAR', '{"Fauzan Hakim": ["kaki", "tanpa_tulang"], "Mira Hakim": ["kaki"]}', NULL, NULL, NULL, 14000000, 95),
    ('DEMO-2026-0004', 'SAPI_B', 'Lukman Harahap', ARRAY['Lukman Harahap', 'Yuni Harahap', 'Ilham Harahap', 'Tiara Harahap',
     'Galih Harahap', 'Putri Harahap', 'Damar Harahap'], '0800-0000-0204',
     'Jl. Anggrek No. 5, RT 01/RW 03 (alamat contoh)', 'DIANTAR', '{}', 'PEDAGANG', 'Kandang Contoh Jaya', '0800-0000-9900', 0, 40)
  ) x(kode, jenis, pendaftar, nama, hp, alamat, metode, minta, sumber, pengirim, hp_pengirim, transfer, menit);
END $$;

COMMIT;
