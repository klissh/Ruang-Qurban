-- ============================================================
-- RUANG QURBAN: bootstrap database kosong (001 sampai 014, termasuk 003b)
-- Hanya untuk project Supabase baru. Tempel seluruh isi file ini di SQL Editor, lalu Run sekali.
-- Semua berjalan dalam satu transaksi: bila ada yang gagal, tidak ada yang tersimpan.
-- Gabungan supabase/migrations. Jangan diedit di sini.
-- Sesudahnya: storage_bukti_transfer.sql, lalu seed_demo.sql bila ingin mode demo.
-- ============================================================
BEGIN;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public'
             AND tablename IN ('workspaces', 'profiles', 'hewan', 'jamaah')) THEN
    RAISE EXCEPTION 'Dibatalkan: tabel Ruang Qurban sudah ada. Bootstrap hanya untuk project kosong.';
  END IF;
END $$;


-- >>>>>>>>>> 001_initial_schema.sql
-- ============================================================
-- PORTAL TRACKING QURBAN - Database Schema
-- ============================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- TABLE: workspaces
-- Menyimpan data kepanitiaan/masjid
-- ============================================================
CREATE TABLE workspaces (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama          VARCHAR(255) NOT NULL,
  logo_url      TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at    TIMESTAMPTZ
);

-- ============================================================
-- TABLE: profiles
-- Ekstensi dari auth.users milik Supabase Auth
-- ============================================================
CREATE TABLE profiles (
  id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  id_workspace  UUID REFERENCES workspaces(id) ON DELETE SET NULL,
  nama_lengkap  VARCHAR(255) NOT NULL,
  role          VARCHAR(30) NOT NULL CHECK (role IN ('SUPER_ADMIN', 'ADMIN_PENDAFTARAN', 'PETUGAS_LAPANGAN')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: hewan
-- Entitas hewan qurban — poros sistem tracking
-- ============================================================
CREATE TABLE hewan (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_workspace    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kode_resi       VARCHAR(20) NOT NULL UNIQUE,   -- SAPI-A01 (untuk panitia & petugas)
  kode_publik     VARCHAR(20) NOT NULL UNIQUE,   -- X7KQ-2M9R (untuk portal publik jamaah)
  jenis_hewan     VARCHAR(10) NOT NULL CHECK (jenis_hewan IN ('SAPI', 'KAMBING')),
  status          VARCHAR(30) NOT NULL DEFAULT 'BELUM_DISEMBELIH'
                  CHECK (status IN ('BELUM_DISEMBELIH', 'SEDANG_DISEMBELIH', 'PENCACAHAN', 'SELESAI')),
  url_dokumentasi TEXT,                          -- Google Drive preview link
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at      TIMESTAMPTZ
);

-- ============================================================
-- TABLE: jamaah
-- Data individu pengqurban
-- ============================================================
CREATE TABLE jamaah (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_workspace  UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  id_hewan      UUID REFERENCES hewan(id) ON DELETE SET NULL,
  nama_lengkap  VARCHAR(255) NOT NULL,
  atas_nama     VARCHAR(255),                    -- nama keluarga jika mewakili (opsional)
  no_hp         VARCHAR(20),
  alamat_lengkap TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at    TIMESTAMPTZ
);

-- ============================================================
-- TABLE: status_log
-- Audit trail setiap perubahan status hewan
-- ============================================================
CREATE TABLE status_log (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_hewan      UUID NOT NULL REFERENCES hewan(id) ON DELETE CASCADE,
  id_user       UUID REFERENCES profiles(id) ON DELETE SET NULL,
  nama_user     VARCHAR(255),                    -- disimpan snapshot agar tidak hilang jika user dihapus
  status_lama   VARCHAR(30),
  status_baru   VARCHAR(30) NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- INDEXES — untuk performa query yang sering dipakai
-- ============================================================
CREATE INDEX idx_hewan_workspace     ON hewan(id_workspace);
CREATE INDEX idx_hewan_kode_publik   ON hewan(kode_publik);     -- public tracking search
CREATE INDEX idx_hewan_status        ON hewan(status);
CREATE INDEX idx_jamaah_workspace    ON jamaah(id_workspace);
CREATE INDEX idx_jamaah_hewan        ON jamaah(id_hewan);
CREATE INDEX idx_status_log_hewan    ON status_log(id_hewan);
CREATE INDEX idx_profiles_workspace  ON profiles(id_workspace);

-- ============================================================
-- FUNCTION: auto-update updated_at
-- ============================================================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_workspaces_updated_at BEFORE UPDATE ON workspaces
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_hewan_updated_at BEFORE UPDATE ON hewan
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_jamaah_updated_at BEFORE UPDATE ON jamaah
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- FUNCTION: generate kode_publik acak (format: XXXX-XXXX)
-- ============================================================
CREATE OR REPLACE FUNCTION generate_kode_publik()
RETURNS TEXT AS $$
DECLARE
  chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- hapus karakter ambigu (0,O,I,1)
  result TEXT := '';
  i INT;
BEGIN
  FOR i IN 1..4 LOOP
    result := result || substr(chars, floor(random() * length(chars) + 1)::int, 1);
  END LOOP;
  result := result || '-';
  FOR i IN 1..4 LOOP
    result := result || substr(chars, floor(random() * length(chars) + 1)::int, 1);
  END LOOP;
  RETURN result;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- FUNCTION: auto-generate kode_publik unik sebelum INSERT hewan
-- ============================================================
CREATE OR REPLACE FUNCTION set_kode_publik()
RETURNS TRIGGER AS $$
DECLARE
  new_kode TEXT;
  attempts INT := 0;
BEGIN
  IF NEW.kode_publik IS NULL OR NEW.kode_publik = '' THEN
    LOOP
      new_kode := generate_kode_publik();
      IF NOT EXISTS (SELECT 1 FROM hewan WHERE kode_publik = new_kode) THEN
        NEW.kode_publik := new_kode;
        EXIT;
      END IF;
      attempts := attempts + 1;
      IF attempts > 10 THEN
        RAISE EXCEPTION 'Gagal generate kode_publik unik setelah 10 percobaan';
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_hewan_kode_publik BEFORE INSERT ON hewan
  FOR EACH ROW EXECUTE FUNCTION set_kode_publik();

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================
ALTER TABLE workspaces  ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles    ENABLE ROW LEVEL SECURITY;
ALTER TABLE hewan       ENABLE ROW LEVEL SECURITY;
ALTER TABLE jamaah      ENABLE ROW LEVEL SECURITY;
ALTER TABLE status_log  ENABLE ROW LEVEL SECURITY;

-- Helper function: ambil workspace dari user yang sedang login
CREATE OR REPLACE FUNCTION get_my_workspace_id()
RETURNS UUID AS $$
  SELECT id_workspace FROM profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER;

-- Helper function: ambil role dari user yang sedang login
CREATE OR REPLACE FUNCTION get_my_role()
RETURNS TEXT AS $$
  SELECT role FROM profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER;

-- Profiles: user hanya bisa lihat sesama workspace
CREATE POLICY "profiles_select_own_workspace"
  ON profiles FOR SELECT
  USING (id_workspace = get_my_workspace_id());

CREATE POLICY "profiles_update_own"
  ON profiles FOR UPDATE
  USING (id = auth.uid());

-- Hewan: hanya bisa akses hewan dari workspace sendiri
CREATE POLICY "hewan_workspace_isolation"
  ON hewan FOR ALL
  USING (id_workspace = get_my_workspace_id());

-- Hewan publik: siapa pun bisa SELECT berdasarkan kode_publik (untuk tracking)
CREATE POLICY "hewan_public_tracking"
  ON hewan FOR SELECT
  USING (true);  -- di-filter di API level dengan rate limiting

-- Jamaah: hanya bisa akses jamaah dari workspace sendiri
CREATE POLICY "jamaah_workspace_isolation"
  ON jamaah FOR ALL
  USING (id_workspace = get_my_workspace_id());

-- Status log: hanya bisa lihat log dari hewan di workspace sendiri
CREATE POLICY "status_log_workspace_isolation"
  ON status_log FOR SELECT
  USING (
    id_hewan IN (SELECT id FROM hewan WHERE id_workspace = get_my_workspace_id())
  );

CREATE POLICY "status_log_insert"
  ON status_log FOR INSERT
  WITH CHECK (
    id_hewan IN (SELECT id FROM hewan WHERE id_workspace = get_my_workspace_id())
  );


-- >>>>>>>>>> 002_pengantaran_dan_status_perluasan.sql
-- ============================================================
-- MIGRATION 002: Monitoring Pengantaran + Perluasan Status Hewan
-- ============================================================
-- Jalankan file ini di Supabase SQL Editor (production project).
-- Aman dijalankan sekali; backfill data lama sudah termasuk di dalamnya.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Perluas status hewan: 4 tahap -> 8 tahap
-- ------------------------------------------------------------
ALTER TABLE hewan DROP CONSTRAINT hewan_status_check;

-- Migrasi data lama ke status baru yang paling sesuai
UPDATE hewan SET status = 'MENUNGGU_SEMBELIH' WHERE status = 'BELUM_DISEMBELIH';
-- SEDANG_DISEMBELIH, PENCACAHAN, SELESAI: key-nya tetap sama, tidak perlu diubah

ALTER TABLE hewan ADD CONSTRAINT hewan_status_check
  CHECK (status IN (
    'TERDAFTAR', 'SAMPAI_MASJID', 'MENUNGGU_SEMBELIH', 'SEDANG_DISEMBELIH',
    'SUDAH_DISEMBELIH', 'PENCACAHAN', 'PACKING', 'SELESAI'
  ));

ALTER TABLE hewan ALTER COLUMN status SET DEFAULT 'TERDAFTAR';

-- ------------------------------------------------------------
-- 2. Tambah kolom pengantaran + kode_jamaah individual di jamaah
-- ------------------------------------------------------------
ALTER TABLE jamaah
  ADD COLUMN kode_jamaah   VARCHAR(30),
  ADD COLUMN status_antar  VARCHAR(20) NOT NULL DEFAULT 'BELUM_DIANTAR'
              CHECK (status_antar IN ('BELUM_DIANTAR', 'SEDANG_DIANTAR', 'SUDAH_DIANTAR')),
  ADD COLUMN waktu_antar   TIMESTAMPTZ,
  ADD COLUMN diantar_oleh  VARCHAR(255);

-- Unique DEFERRABLE supaya recompute (swap/transfer) tidak bentrok constraint
-- di tengah transaksi yang sama
ALTER TABLE jamaah
  ADD CONSTRAINT jamaah_kode_jamaah_unique UNIQUE (kode_jamaah)
  DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX idx_jamaah_status_antar ON jamaah(status_antar);
CREATE INDEX idx_jamaah_kode_jamaah  ON jamaah(kode_jamaah);

-- ------------------------------------------------------------
-- 3. Auto-generate kode_jamaah (kode resi per-orang)
--    SAPI    -> kode_resi hewan + "-" + urutan (1..7, berdasar created_at)
--    KAMBING -> sama dengan kode_resi hewan (sudah 1:1 per orang)
--    Otomatis ter-update saat: jamaah baru, pindah hewan, tukar hewan,
--    atau soft-delete/restore — tidak perlu ubah kode di API manapun.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION recompute_kode_jamaah(p_id_hewan UUID)
RETURNS VOID AS $$
DECLARE
  v_kode_resi TEXT;
  v_jenis     TEXT;
BEGIN
  IF p_id_hewan IS NULL THEN RETURN; END IF;

  SELECT kode_resi, jenis_hewan INTO v_kode_resi, v_jenis
    FROM hewan WHERE id = p_id_hewan;

  IF v_kode_resi IS NULL THEN RETURN; END IF;

  IF v_jenis = 'KAMBING' THEN
    UPDATE jamaah SET kode_jamaah = v_kode_resi
      WHERE id_hewan = p_id_hewan AND deleted_at IS NULL;
  ELSE
    WITH ordered AS (
      SELECT id, ROW_NUMBER() OVER (ORDER BY created_at) AS rn
      FROM jamaah
      WHERE id_hewan = p_id_hewan AND deleted_at IS NULL
    )
    UPDATE jamaah j SET kode_jamaah = v_kode_resi || '-' || ordered.rn
    FROM ordered
    WHERE j.id = ordered.id;
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION trg_jamaah_kode_jamaah()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM recompute_kode_jamaah(NEW.id_hewan);
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.id_hewan IS DISTINCT FROM OLD.id_hewan THEN
      PERFORM recompute_kode_jamaah(OLD.id_hewan);
      PERFORM recompute_kode_jamaah(NEW.id_hewan);
    ELSIF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
      PERFORM recompute_kode_jamaah(NEW.id_hewan);
    END IF;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_jamaah_kode_jamaah_aiu
AFTER INSERT OR UPDATE ON jamaah
FOR EACH ROW EXECUTE FUNCTION trg_jamaah_kode_jamaah();

-- Backfill kode_jamaah untuk data yang sudah ada
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT DISTINCT id_hewan FROM jamaah WHERE deleted_at IS NULL AND id_hewan IS NOT NULL LOOP
    PERFORM recompute_kode_jamaah(r.id_hewan);
  END LOOP;
END $$;

-- ------------------------------------------------------------
-- 4. Index tambahan buat query halaman Pengantaran
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_hewan_status_selesai ON hewan(status) WHERE status = 'SELESAI';


-- >>>>>>>>>> 003_periode_arsip.sql
-- ============================================================
-- MIGRATION 003: Sistem Periode & Arsip Tahunan
-- ============================================================
-- Jalankan file ini di Supabase SQL Editor (production project).
-- Aman dijalankan sekali; backfill data lama sudah termasuk di dalamnya.
-- ============================================================

-- ------------------------------------------------------------
-- 1. TABLE: periode_qurban
--    Satu baris = satu tahun pelaksanaan qurban di satu workspace
-- ------------------------------------------------------------
CREATE TABLE periode_qurban (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_workspace          UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  tahun                 INT NOT NULL,
  nama_event            VARCHAR(255),                 -- misal "Qurban 1447H"
  tanggal_penyembelihan DATE,
  status                VARCHAR(10) NOT NULL DEFAULT 'aktif'
                         CHECK (status IN ('aktif', 'arsip')),
  diarsipkan_oleh       UUID REFERENCES profiles(id) ON DELETE SET NULL,
  diarsipkan_pada       TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id_workspace, tahun)
);

CREATE TRIGGER trg_periode_qurban_updated_at BEFORE UPDATE ON periode_qurban
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Hanya boleh ada SATU periode berstatus 'aktif' per workspace di waktu yang sama
CREATE UNIQUE INDEX idx_periode_satu_aktif_per_workspace
  ON periode_qurban(id_workspace)
  WHERE status = 'aktif';

CREATE INDEX idx_periode_workspace ON periode_qurban(id_workspace);
CREATE INDEX idx_periode_status    ON periode_qurban(status);

-- ------------------------------------------------------------
-- 2. Tambah periode_id ke hewan & jamaah
-- ------------------------------------------------------------
ALTER TABLE hewan  ADD COLUMN periode_id UUID REFERENCES periode_qurban(id) ON DELETE RESTRICT;
ALTER TABLE jamaah ADD COLUMN periode_id UUID REFERENCES periode_qurban(id) ON DELETE RESTRICT;

CREATE INDEX idx_hewan_periode  ON hewan(periode_id);
CREATE INDEX idx_jamaah_periode ON jamaah(periode_id);

-- ------------------------------------------------------------
-- 3. Backfill: buat 1 periode 'aktif' per workspace yang sudah
--    punya data, lalu tempelkan periode_id itu ke semua hewan/jamaah
--    existing (termasuk yang soft-deleted, biar tidak ada baris yatim)
-- ------------------------------------------------------------
DO $$
DECLARE
  ws RECORD;
  new_periode_id UUID;
  tahun_default INT := EXTRACT(YEAR FROM NOW())::INT;
BEGIN
  FOR ws IN SELECT DISTINCT id_workspace FROM hewan LOOP
    INSERT INTO periode_qurban (id_workspace, tahun, nama_event, status)
    VALUES (ws.id_workspace, tahun_default, 'Qurban ' || tahun_default, 'aktif')
    ON CONFLICT (id_workspace, tahun) DO NOTHING
    RETURNING id INTO new_periode_id;

    IF new_periode_id IS NULL THEN
      SELECT id INTO new_periode_id FROM periode_qurban
        WHERE id_workspace = ws.id_workspace AND tahun = tahun_default;
    END IF;

    UPDATE hewan  SET periode_id = new_periode_id WHERE id_workspace = ws.id_workspace AND periode_id IS NULL;
    UPDATE jamaah SET periode_id = new_periode_id WHERE id_workspace = ws.id_workspace AND periode_id IS NULL;
  END LOOP;
END $$;

-- Mulai sekarang periode_id wajib diisi untuk baris baru
ALTER TABLE hewan  ALTER COLUMN periode_id SET NOT NULL;
ALTER TABLE jamaah ALTER COLUMN periode_id SET NOT NULL;

-- ------------------------------------------------------------
-- 4. Helper functions
-- ------------------------------------------------------------

-- Ambil id periode yang sedang 'aktif' di workspace user yang login
CREATE OR REPLACE FUNCTION get_active_periode_id()
RETURNS UUID AS $$
  SELECT id FROM periode_qurban
  WHERE id_workspace = get_my_workspace_id() AND status = 'aktif'
  LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Cek apakah sebuah periode_id tertentu masih berstatus 'aktif'
CREATE OR REPLACE FUNCTION is_periode_aktif(p_periode_id UUID)
RETURNS BOOLEAN AS $$
  SELECT status = 'aktif' FROM periode_qurban WHERE id = p_periode_id;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- ------------------------------------------------------------
-- 5. RLS: periode_qurban
-- ------------------------------------------------------------
ALTER TABLE periode_qurban ENABLE ROW LEVEL SECURITY;

CREATE POLICY "periode_select_own_workspace"
  ON periode_qurban FOR SELECT
  USING (id_workspace = get_my_workspace_id());

-- Hanya SUPER_ADMIN yang boleh buat/ubah periode (buka periode baru, arsip, buka-arsip-lagi)
CREATE POLICY "periode_write_super_admin"
  ON periode_qurban FOR INSERT
  WITH CHECK (id_workspace = get_my_workspace_id() AND get_my_role() = 'SUPER_ADMIN');

CREATE POLICY "periode_update_super_admin"
  ON periode_qurban FOR UPDATE
  USING (id_workspace = get_my_workspace_id() AND get_my_role() = 'SUPER_ADMIN');

-- ------------------------------------------------------------
-- 6. RLS: kunci tulis (INSERT/UPDATE/DELETE) ke hewan & jamaah
--    kalau periode-nya sudah 'arsip'. SELECT tetap terbuka penuh
--    (arsip harus tetap bisa dibaca).
-- ------------------------------------------------------------

-- Ganti policy lama "hewan_workspace_isolation" (FOR ALL) jadi granular per aksi
DROP POLICY IF EXISTS "hewan_workspace_isolation" ON hewan;

CREATE POLICY "hewan_select_own_workspace"
  ON hewan FOR SELECT
  USING (id_workspace = get_my_workspace_id());

CREATE POLICY "hewan_insert_periode_aktif"
  ON hewan FOR INSERT
  WITH CHECK (id_workspace = get_my_workspace_id() AND is_periode_aktif(periode_id));

CREATE POLICY "hewan_update_periode_aktif"
  ON hewan FOR UPDATE
  USING (id_workspace = get_my_workspace_id() AND is_periode_aktif(periode_id));

CREATE POLICY "hewan_delete_periode_aktif"
  ON hewan FOR DELETE
  USING (id_workspace = get_my_workspace_id() AND is_periode_aktif(periode_id));

-- Sama untuk jamaah
DROP POLICY IF EXISTS "jamaah_workspace_isolation" ON jamaah;

CREATE POLICY "jamaah_select_own_workspace"
  ON jamaah FOR SELECT
  USING (id_workspace = get_my_workspace_id());

CREATE POLICY "jamaah_insert_periode_aktif"
  ON jamaah FOR INSERT
  WITH CHECK (id_workspace = get_my_workspace_id() AND is_periode_aktif(periode_id));

CREATE POLICY "jamaah_update_periode_aktif"
  ON jamaah FOR UPDATE
  USING (id_workspace = get_my_workspace_id() AND is_periode_aktif(periode_id));

CREATE POLICY "jamaah_delete_periode_aktif"
  ON jamaah FOR DELETE
  USING (id_workspace = get_my_workspace_id() AND is_periode_aktif(periode_id));

-- ------------------------------------------------------------
-- 7. Function: tutup & arsipkan periode aktif workspace user
--    (dipanggil dari API route, bukan langsung dari client)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION arsipkan_periode_aktif()
RETURNS UUID AS $$
DECLARE
  v_periode_id UUID;
BEGIN
  IF get_my_role() != 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Hanya SUPER_ADMIN yang boleh mengarsipkan periode';
  END IF;

  SELECT id INTO v_periode_id FROM periode_qurban
    WHERE id_workspace = get_my_workspace_id() AND status = 'aktif';

  IF v_periode_id IS NULL THEN
    RAISE EXCEPTION 'Tidak ada periode aktif untuk diarsipkan';
  END IF;

  UPDATE periode_qurban
    SET status = 'arsip', diarsipkan_oleh = auth.uid(), diarsipkan_pada = NOW()
    WHERE id = v_periode_id;

  RETURN v_periode_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ------------------------------------------------------------
-- 8. Function: buka kembali arsip (unarchive) — emergency override
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION buka_kembali_arsip(p_periode_id UUID)
RETURNS VOID AS $$
BEGIN
  IF get_my_role() != 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Hanya SUPER_ADMIN yang boleh membuka kembali arsip';
  END IF;

  IF EXISTS (
    SELECT 1 FROM periode_qurban
    WHERE id_workspace = get_my_workspace_id() AND status = 'aktif' AND id != p_periode_id
  ) THEN
    RAISE EXCEPTION 'Sudah ada periode aktif lain — arsipkan dulu periode itu sebelum membuka periode ini';
  END IF;

  UPDATE periode_qurban
    SET status = 'aktif', diarsipkan_oleh = NULL, diarsipkan_pada = NULL
    WHERE id = p_periode_id AND id_workspace = get_my_workspace_id();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ------------------------------------------------------------
-- 9. Function: buat periode baru (SUPER_ADMIN)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION buat_periode_baru(p_tahun INT, p_nama_event TEXT DEFAULT NULL)
RETURNS UUID AS $$
DECLARE
  v_new_id UUID;
BEGIN
  IF get_my_role() != 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Hanya SUPER_ADMIN yang boleh membuat periode baru';
  END IF;

  IF EXISTS (
    SELECT 1 FROM periode_qurban
    WHERE id_workspace = get_my_workspace_id() AND status = 'aktif'
  ) THEN
    RAISE EXCEPTION 'Masih ada periode aktif — arsipkan dulu sebelum membuat periode baru';
  END IF;

  INSERT INTO periode_qurban (id_workspace, tahun, nama_event, status)
  VALUES (get_my_workspace_id(), p_tahun, COALESCE(p_nama_event, 'Qurban ' || p_tahun), 'aktif')
  RETURNING id INTO v_new_id;

  RETURN v_new_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- >>>>>>>>>> 003b_fix_kode_uniqueness.sql
-- ============================================================
-- MIGRATION 003b: Perbaiki unique constraint kode_resi & kode_jamaah
-- agar scoped per workspace+periode (bukan global lagi)
-- ============================================================
-- Tanpa ini, periode baru 2026 tidak bisa re-pakai SAPI-A01
-- karena constraint lama melihat seluruh tabel secara global.
-- Jalankan SETELAH 003_periode_arsip.sql selesai dijalankan.
-- ============================================================

-- ------------------------------------------------------------
-- 1. kode_resi: dari UNIQUE global → UNIQUE per (id_workspace, periode_id)
-- ------------------------------------------------------------
ALTER TABLE hewan DROP CONSTRAINT IF EXISTS hewan_kode_resi_key;

-- Setiap workspace boleh punya SAPI-A01 di setiap periode berbeda
CREATE UNIQUE INDEX hewan_kode_resi_periode_unique
  ON hewan(id_workspace, periode_id, kode_resi);

-- ------------------------------------------------------------
-- 2. kode_jamaah: dari UNIQUE global → UNIQUE per periode
--    Tetap DEFERRABLE INITIALLY DEFERRED agar trigger swap tidak
--    bertabrakan di tengah transaksi
-- ------------------------------------------------------------
ALTER TABLE jamaah DROP CONSTRAINT IF EXISTS jamaah_kode_jamaah_unique;

ALTER TABLE jamaah
  ADD CONSTRAINT jamaah_kode_jamaah_periode_unique
  UNIQUE (periode_id, kode_jamaah)
  DEFERRABLE INITIALLY DEFERRED;

-- kode_publik (untuk tracking publik) tetap UNIQUE global — sudah random,
-- tidak mungkin collision antar periode, dan URL publik harus universal unik.


-- >>>>>>>>>> 004_workspace_saas.sql
-- ============================================================
-- MIGRATION 004: Multi-Tenant SaaS Workspace
-- ============================================================
-- Jalankan di Supabase SQL Editor setelah 003b selesai.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Tambah slug & created_by ke workspaces
-- ------------------------------------------------------------
ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS slug        TEXT,
  ADD COLUMN IF NOT EXISTS created_by  UUID REFERENCES auth.users(id);

-- Backfill slug untuk workspace yang sudah ada
UPDATE workspaces SET slug = 'default' WHERE slug IS NULL;

-- Enforce NOT NULL & UNIQUE
ALTER TABLE workspaces ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS workspaces_slug_unique ON workspaces(slug);

-- ------------------------------------------------------------
-- 2. Tambah email ke profiles (untuk pencarian user oleh SUPER_ADMIN)
-- ------------------------------------------------------------
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS email TEXT;

-- Backfill email dari auth.users untuk user yang sudah ada
UPDATE profiles p
SET email = u.email
FROM auth.users u
WHERE p.id = u.id AND p.email IS NULL;

-- ------------------------------------------------------------
-- 3. RLS Policies untuk workspaces
--    Gunakan DO block + DROP IF EXISTS agar idempotent
-- ------------------------------------------------------------
DO $$ BEGIN
  DROP POLICY IF EXISTS "workspaces_select_own"       ON workspaces;
  DROP POLICY IF EXISTS "workspaces_update_super_admin" ON workspaces;
END $$;

CREATE POLICY "workspaces_select_own"
  ON workspaces FOR SELECT
  USING (id = get_my_workspace_id());

CREATE POLICY "workspaces_update_super_admin"
  ON workspaces FOR UPDATE
  USING (
    id = get_my_workspace_id()
    AND get_my_role() = 'SUPER_ADMIN'
  );

-- ------------------------------------------------------------
-- 4. RLS tambahan untuk profiles
-- ------------------------------------------------------------
DO $$ BEGIN
  DROP POLICY IF EXISTS "profiles_select_own"         ON profiles;
  DROP POLICY IF EXISTS "profiles_super_admin_manage" ON profiles;
END $$;

-- User bisa baca profil sendiri (meski belum assign workspace)
CREATE POLICY "profiles_select_own"
  ON profiles FOR SELECT
  USING (id = auth.uid());

-- SUPER_ADMIN bisa update role/workspace anggota di workspace yang sama
CREATE POLICY "profiles_super_admin_manage"
  ON profiles FOR UPDATE
  USING (
    id_workspace = get_my_workspace_id()
    AND get_my_role() = 'SUPER_ADMIN'
  );

-- ------------------------------------------------------------
-- 5. Helper functions tambahan
-- ------------------------------------------------------------

-- Ambil slug workspace untuk user yang sedang login
CREATE OR REPLACE FUNCTION get_my_workspace_slug()
RETURNS TEXT AS $$
  SELECT w.slug FROM workspaces w
  JOIN profiles p ON p.id_workspace = w.id
  WHERE p.id = auth.uid()
  LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- ------------------------------------------------------------
-- Catatan:
-- Setelah migration ini, set slug yang tepat untuk workspace
-- yang sudah ada (jika masih 'default'):
--   UPDATE workspaces SET slug = 'nama-masjid-anda' WHERE slug = 'default';
-- ------------------------------------------------------------


-- >>>>>>>>>> 005_custom_roles.sql
-- ============================================================
-- MIGRATION 005: Custom Role System
-- ============================================================

-- 1. Tabel workspace_roles
CREATE TABLE IF NOT EXISTS workspace_roles (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id  uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  nama          text NOT NULL,
  permissions   jsonb NOT NULL DEFAULT '{}',
  is_super_admin boolean DEFAULT false,
  created_at    timestamptz DEFAULT now(),
  UNIQUE(workspace_id, nama)
);

ALTER TABLE workspace_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "roles_select_workspace"     ON workspace_roles;
DROP POLICY IF EXISTS "roles_manage_super_admin"   ON workspace_roles;

CREATE POLICY "roles_select_workspace"
  ON workspace_roles FOR SELECT
  USING (workspace_id = get_my_workspace_id());

CREATE POLICY "roles_manage_super_admin"
  ON workspace_roles FOR ALL
  USING (workspace_id = get_my_workspace_id() AND get_my_role() = 'SUPER_ADMIN');

-- 2. Tambah workspace_role_id ke profiles
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS workspace_role_id uuid REFERENCES workspace_roles(id) ON DELETE SET NULL;

-- 3. Seed role "Super Admin" untuk workspace yang sudah ada
INSERT INTO workspace_roles (workspace_id, nama, permissions, is_super_admin)
SELECT id,
  'Super Admin',
  '{
    "analitik":           "full",
    "data_hewan":         "full",
    "status":             "full",
    "pengantaran":        "full",
    "log":                "full",
    "arsip":              "full",
    "manajemen_anggota":  "full"
  }'::jsonb,
  true
FROM workspaces
ON CONFLICT (workspace_id, nama) DO NOTHING;

-- 4. Assign SUPER_ADMIN profiles ke role Super Admin
UPDATE profiles p
SET workspace_role_id = wr.id
FROM workspace_roles wr
WHERE wr.workspace_id = p.id_workspace
  AND wr.is_super_admin = true
  AND p.role = 'SUPER_ADMIN'
  AND p.workspace_role_id IS NULL;


-- >>>>>>>>>> 006_kurir_gagal_diantar.sql
-- ============================================================
-- MIGRATION 006: Tabel Kurir + Status GAGAL_DIANTAR
-- Jalankan di Supabase SQL Editor
-- ============================================================

-- 1. Tabel kurir — daftar pengantar per workspace
CREATE TABLE IF NOT EXISTS kurir (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_workspace  UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  nama          VARCHAR(255) NOT NULL,
  no_hp         VARCHAR(20),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_kurir_updated_at BEFORE UPDATE ON kurir
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX idx_kurir_workspace ON kurir(id_workspace);

ALTER TABLE kurir ENABLE ROW LEVEL SECURITY;

CREATE POLICY "kurir_workspace_isolation"
  ON kurir FOR ALL
  USING (id_workspace = get_my_workspace_id());

-- 2. Tambah GAGAL_DIANTAR ke status_antar enum
-- Hapus constraint lama, buat yang baru dengan nilai tambahan
ALTER TABLE jamaah DROP CONSTRAINT IF EXISTS jamaah_status_antar_check;
ALTER TABLE jamaah ADD CONSTRAINT jamaah_status_antar_check
  CHECK (status_antar IN (
    'BELUM_DIANTAR',
    'SEDANG_DIANTAR',
    'SUDAH_DIANTAR',
    'GAGAL_DIANTAR'
  ));


-- >>>>>>>>>> 007_keterangan_gagal.sql
-- ============================================================
-- MIGRATION 007: Keterangan Gagal Diantar
-- Jalankan di Supabase SQL Editor
-- ============================================================

-- Tambah kolom keterangan_gagal di tabel jamaah
ALTER TABLE jamaah ADD COLUMN IF NOT EXISTS keterangan_gagal TEXT NULL;

-- Update RLS tidak perlu — kolom baru otomatis ikut policy workspace_isolation


-- >>>>>>>>>> 008_hardening.sql
-- ============================================================
-- MIGRATION 008: Hardening RLS, izin peran, dan integritas data
-- ============================================================
-- Jalankan setelah 007. Aman hanya untuk database hasil 001-007.
-- ============================================================

-- ------------------------------------------------------------
-- 1. GRANT eksplisit
--    Project Supabase baru tidak lagi membuka tabel public ke Data API
--    secara otomatis. anon sengaja tidak diberi akses tabel apa pun:
--    tracking publik lewat /api/tracking (service role).
-- ------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;

GRANT SELECT ON workspaces, profiles, periode_qurban, workspace_roles, kurir, status_log, hewan, jamaah
  TO authenticated;
GRANT INSERT, UPDATE, DELETE ON hewan, jamaah, kurir, workspace_roles TO authenticated;
GRANT INSERT ON status_log TO authenticated;
GRANT UPDATE (nama) ON workspaces TO authenticated;
-- role, id_workspace, workspace_role_id, email hanya bisa diubah service role
GRANT UPDATE (nama_lengkap) ON profiles TO authenticated;
-- periode_qurban ditulis hanya lewat RPC (buat_periode_baru, arsipkan_periode_aktif, buka_kembali_arsip)

-- ------------------------------------------------------------
-- 2. Tutup kebocoran lintas workspace
-- ------------------------------------------------------------
DROP POLICY "hewan_public_tracking" ON hewan;
-- Semua perubahan anggota lewat /api/workspace/* memakai service role
DROP POLICY "profiles_super_admin_manage" ON profiles;

ALTER TABLE workspaces DROP CONSTRAINT workspaces_created_by_fkey;
ALTER TABLE workspaces ADD CONSTRAINT workspaces_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

-- ------------------------------------------------------------
-- 3. Izin custom role: satu aturan yang sama dengan lib/permissions.ts
--    'full' = boleh menulis. Anggota tanpa custom role tidak punya izin.
-- ------------------------------------------------------------
CREATE FUNCTION has_perm(p_key TEXT)
RETURNS BOOLEAN AS $$
  SELECT COALESCE((
    SELECT p.role = 'SUPER_ADMIN' OR COALESCE(r.permissions ->> p_key = 'full', false)
    FROM public.profiles p
    LEFT JOIN public.workspace_roles r
      ON r.id = p.workspace_role_id AND r.workspace_id = p.id_workspace
    WHERE p.id = auth.uid() AND p.id_workspace IS NOT NULL
  ), false);
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '';

DROP POLICY "hewan_insert_periode_aktif" ON hewan;
DROP POLICY "hewan_update_periode_aktif" ON hewan;
DROP POLICY "hewan_delete_periode_aktif" ON hewan;

CREATE POLICY "hewan_insert" ON hewan FOR INSERT TO authenticated
  WITH CHECK (id_workspace = get_my_workspace_id() AND is_periode_aktif(periode_id) AND has_perm('data_hewan'));
CREATE POLICY "hewan_update" ON hewan FOR UPDATE TO authenticated
  USING (id_workspace = get_my_workspace_id() AND is_periode_aktif(periode_id)
         AND (has_perm('data_hewan') OR has_perm('status')));
CREATE POLICY "hewan_delete" ON hewan FOR DELETE TO authenticated
  USING (id_workspace = get_my_workspace_id() AND is_periode_aktif(periode_id) AND has_perm('data_hewan'));

DROP POLICY "jamaah_insert_periode_aktif" ON jamaah;
DROP POLICY "jamaah_update_periode_aktif" ON jamaah;
DROP POLICY "jamaah_delete_periode_aktif" ON jamaah;

CREATE POLICY "jamaah_insert" ON jamaah FOR INSERT TO authenticated
  WITH CHECK (id_workspace = get_my_workspace_id() AND is_periode_aktif(periode_id) AND has_perm('data_hewan'));
CREATE POLICY "jamaah_update" ON jamaah FOR UPDATE TO authenticated
  USING (id_workspace = get_my_workspace_id() AND is_periode_aktif(periode_id)
         AND (has_perm('data_hewan') OR has_perm('status') OR has_perm('pengantaran')));
CREATE POLICY "jamaah_delete" ON jamaah FOR DELETE TO authenticated
  USING (id_workspace = get_my_workspace_id() AND is_periode_aktif(periode_id) AND has_perm('data_hewan'));

DROP POLICY "kurir_workspace_isolation" ON kurir;
CREATE POLICY "kurir_select" ON kurir FOR SELECT TO authenticated
  USING (id_workspace = get_my_workspace_id());
CREATE POLICY "kurir_write_super_admin" ON kurir FOR ALL TO authenticated
  USING (id_workspace = get_my_workspace_id() AND get_my_role() = 'SUPER_ADMIN');

DROP POLICY "status_log_insert" ON status_log;
CREATE POLICY "status_log_insert" ON status_log FOR INSERT TO authenticated
  WITH CHECK (id_user = auth.uid() AND has_perm('status')
    AND id_hewan IN (SELECT id FROM hewan WHERE id_workspace = get_my_workspace_id()));

-- ------------------------------------------------------------
-- 4. Penjaga kolom: RLS hanya menyaring baris, bukan kolom.
--    Memakai daftar kolom yang BOLEH berubah, jadi kolom baru otomatis
--    tertutup sampai ditambahkan di sini. service_role dilewatkan.
-- ------------------------------------------------------------
CREATE FUNCTION jaga_kolom_hewan()
RETURNS TRIGGER AS $$
DECLARE
  v_boleh TEXT[] := ARRAY['updated_at'];
BEGIN
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;

  IF public.has_perm('data_hewan') THEN v_boleh := v_boleh || ARRAY['deleted_at']; END IF;
  IF public.has_perm('status') THEN v_boleh := v_boleh || ARRAY['status', 'url_dokumentasi']; END IF;

  IF to_jsonb(NEW) - v_boleh IS DISTINCT FROM to_jsonb(OLD) - v_boleh THEN
    RAISE EXCEPTION 'Tidak punya izin mengubah kolom ini pada hewan' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

CREATE FUNCTION jaga_kolom_jamaah()
RETURNS TRIGGER AS $$
DECLARE
  v_boleh TEXT[] := ARRAY['updated_at'];
BEGIN
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;

  IF public.has_perm('data_hewan') THEN
    v_boleh := v_boleh || ARRAY['deleted_at', 'id_hewan', 'nama_lengkap', 'atas_nama', 'no_hp', 'alamat_lengkap', 'kode_jamaah'];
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

-- Trigger BEFORE berjalan urut abjad: "jaga" harus sebelum "lepas_kode" dan "updated_at"
CREATE TRIGGER trg_hewan_jaga_kolom BEFORE UPDATE ON hewan
  FOR EACH ROW EXECUTE FUNCTION jaga_kolom_hewan();
CREATE TRIGGER trg_jamaah_jaga_kolom BEFORE UPDATE ON jamaah
  FOR EACH ROW EXECUTE FUNCTION jaga_kolom_jamaah();

-- ------------------------------------------------------------
-- 5. Hewan, jamaah, dan periode wajib satu workspace
--    FK lama dilepas dulu: dua FK ke tabel yang sama membuat embed
--    PostgREST (hewan!inner) ambigu.
-- ------------------------------------------------------------
ALTER TABLE hewan  DROP CONSTRAINT hewan_periode_id_fkey;
ALTER TABLE jamaah DROP CONSTRAINT jamaah_periode_id_fkey, DROP CONSTRAINT jamaah_id_hewan_fkey;

ALTER TABLE periode_qurban ADD CONSTRAINT periode_qurban_id_workspace_unique UNIQUE (id, id_workspace);
ALTER TABLE hewan          ADD CONSTRAINT hewan_id_workspace_unique          UNIQUE (id, id_workspace);

ALTER TABLE hewan  ADD CONSTRAINT hewan_periode_fkey
  FOREIGN KEY (periode_id, id_workspace) REFERENCES periode_qurban (id, id_workspace);
ALTER TABLE jamaah ADD CONSTRAINT jamaah_periode_fkey
  FOREIGN KEY (periode_id, id_workspace) REFERENCES periode_qurban (id, id_workspace);
ALTER TABLE jamaah ADD CONSTRAINT jamaah_hewan_fkey
  FOREIGN KEY (id_hewan, id_workspace) REFERENCES hewan (id, id_workspace) ON DELETE SET NULL (id_hewan);

-- ------------------------------------------------------------
-- 6. Jamaah yang dihapus melepas kodenya, supaya penomoran ulang dan
--    pengisian ulang slot tidak bentrok dengan baris terhapus
-- ------------------------------------------------------------
UPDATE jamaah SET kode_jamaah = NULL WHERE deleted_at IS NOT NULL;

CREATE FUNCTION lepas_kode_jamaah()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN NEW.kode_jamaah := NULL; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = '';

CREATE TRIGGER trg_jamaah_lepas_kode BEFORE UPDATE ON jamaah
  FOR EACH ROW EXECUTE FUNCTION lepas_kode_jamaah();

-- ------------------------------------------------------------
-- 7. Batas slot: 7 orang per sapi, 1 per kambing.
--    Baris hewan dikunci agar dua input bersamaan tidak lolos berdua.
-- ------------------------------------------------------------
CREATE FUNCTION cek_slot_hewan()
RETURNS TRIGGER AS $$
DECLARE
  v_jenis TEXT;
  v_maks  INT;
BEGIN
  IF NEW.id_hewan IS NULL OR NEW.deleted_at IS NOT NULL THEN RETURN NULL; END IF;

  SELECT jenis_hewan INTO v_jenis FROM public.hewan WHERE id = NEW.id_hewan FOR UPDATE;
  v_maks := CASE v_jenis WHEN 'SAPI' THEN 7 ELSE 1 END;

  IF (SELECT count(*) FROM public.jamaah WHERE id_hewan = NEW.id_hewan AND deleted_at IS NULL) > v_maks THEN
    RAISE EXCEPTION 'Slot hewan penuh (maks. %)', v_maks USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE CONSTRAINT TRIGGER trg_jamaah_slot
  AFTER INSERT OR UPDATE OF id_hewan, deleted_at ON jamaah
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION cek_slot_hewan();

-- ------------------------------------------------------------
-- 8. Tukar isi dua kambing dalam satu transaksi
-- ------------------------------------------------------------
CREATE FUNCTION tukar_kambing(p_a UUID, p_b UUID)
RETURNS INT AS $$
DECLARE
  v_jumlah INT;
BEGIN
  IF NOT public.has_perm('data_hewan') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_a = p_b OR (
    SELECT count(*) FROM public.hewan
    WHERE id IN (p_a, p_b)
      AND jenis_hewan = 'KAMBING'
      AND deleted_at IS NULL
      AND id_workspace = public.get_my_workspace_id()
      AND public.is_periode_aktif(periode_id)
  ) <> 2 THEN
    RAISE EXCEPTION 'Harus dua kambing berbeda milik workspace ini di periode aktif' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.jamaah
    SET id_hewan = CASE id_hewan WHEN p_a THEN p_b ELSE p_a END
    WHERE id_hewan IN (p_a, p_b) AND deleted_at IS NULL;
  GET DIAGNOSTICS v_jumlah = ROW_COUNT;
  RETURN v_jumlah;
END;
$$ LANGUAGE plpgsql SET search_path = '';

-- ------------------------------------------------------------
-- 9. Kunci search_path fungsi lama (001-004)
-- ------------------------------------------------------------
ALTER FUNCTION get_my_workspace_id()        SET search_path = public, pg_temp;
ALTER FUNCTION get_my_role()                SET search_path = public, pg_temp;
ALTER FUNCTION get_active_periode_id()      SET search_path = public, pg_temp;
ALTER FUNCTION is_periode_aktif(UUID)       SET search_path = public, pg_temp;
ALTER FUNCTION get_my_workspace_slug()      SET search_path = public, pg_temp;
ALTER FUNCTION update_updated_at()          SET search_path = public, pg_temp;
ALTER FUNCTION generate_kode_publik()       SET search_path = public, pg_temp;
ALTER FUNCTION recompute_kode_jamaah(UUID)  SET search_path = public, pg_temp;
ALTER FUNCTION trg_jamaah_kode_jamaah()     SET search_path = public, pg_temp;
-- Cek kode_publik kembar harus melihat semua workspace, sedangkan RLS kini membatasinya
ALTER FUNCTION set_kode_publik() SECURITY DEFINER SET search_path = public, pg_temp;

-- Tiga RPC periode ditulis ulang: "!=" tidak menolak role NULL
CREATE OR REPLACE FUNCTION arsipkan_periode_aktif()
RETURNS UUID AS $$
DECLARE
  v_periode_id UUID;
BEGIN
  IF get_my_role() IS DISTINCT FROM 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Hanya SUPER_ADMIN yang boleh mengarsipkan periode' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_periode_id FROM periode_qurban
    WHERE id_workspace = get_my_workspace_id() AND status = 'aktif';

  IF v_periode_id IS NULL THEN
    RAISE EXCEPTION 'Tidak ada periode aktif untuk diarsipkan';
  END IF;

  UPDATE periode_qurban
    SET status = 'arsip', diarsipkan_oleh = auth.uid(), diarsipkan_pada = NOW()
    WHERE id = v_periode_id;

  RETURN v_periode_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION buka_kembali_arsip(p_periode_id UUID)
RETURNS VOID AS $$
BEGIN
  IF get_my_role() IS DISTINCT FROM 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Hanya SUPER_ADMIN yang boleh membuka kembali arsip' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM periode_qurban
    WHERE id_workspace = get_my_workspace_id() AND status = 'aktif' AND id != p_periode_id
  ) THEN
    RAISE EXCEPTION 'Sudah ada periode aktif lain — arsipkan dulu periode itu sebelum membuka periode ini';
  END IF;

  UPDATE periode_qurban
    SET status = 'aktif', diarsipkan_oleh = NULL, diarsipkan_pada = NULL
    WHERE id = p_periode_id AND id_workspace = get_my_workspace_id();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION buat_periode_baru(p_tahun INT, p_nama_event TEXT DEFAULT NULL)
RETURNS UUID AS $$
DECLARE
  v_new_id UUID;
BEGIN
  IF get_my_role() IS DISTINCT FROM 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Hanya SUPER_ADMIN yang boleh membuat periode baru' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM periode_qurban
    WHERE id_workspace = get_my_workspace_id() AND status = 'aktif'
  ) THEN
    RAISE EXCEPTION 'Masih ada periode aktif — arsipkan dulu sebelum membuat periode baru';
  END IF;

  INSERT INTO periode_qurban (id_workspace, tahun, nama_event, status)
  VALUES (get_my_workspace_id(), p_tahun, COALESCE(p_nama_event, 'Qurban ' || p_tahun), 'aktif')
  RETURNING id INTO v_new_id;

  RETURN v_new_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ------------------------------------------------------------
-- 10. Hak EXECUTE: tidak ada fungsi yang bisa dipanggil tanpa login
-- ------------------------------------------------------------
DO $$
DECLARE
  f REGPROCEDURE;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'get_my_workspace_id()', 'get_my_role()', 'get_active_periode_id()', 'is_periode_aktif(uuid)',
    'get_my_workspace_slug()', 'has_perm(text)', 'update_updated_at()', 'generate_kode_publik()',
    'set_kode_publik()', 'recompute_kode_jamaah(uuid)', 'trg_jamaah_kode_jamaah()',
    'jaga_kolom_hewan()', 'jaga_kolom_jamaah()', 'lepas_kode_jamaah()', 'cek_slot_hewan()',
    'tukar_kambing(uuid, uuid)', 'arsipkan_periode_aktif()', 'buka_kembali_arsip(uuid)',
    'buat_periode_baru(int, text)'
  ]::REGPROCEDURE[] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END $$;


-- >>>>>>>>>> 009_buat_workspace.sql
-- ============================================================
-- MIGRATION 009: Pembuatan workspace atomik
-- ============================================================
-- Dipanggil app/auth/callback/route.ts lewat service role setelah email
-- terverifikasi. Workspace, role "Super Admin", profil, dan periode aktif
-- dibuat bersama; bila satu gagal, semuanya batal.
-- ============================================================
CREATE FUNCTION buat_workspace(
  p_user_id      UUID,
  p_nama         TEXT,
  p_slug         TEXT,
  p_nama_lengkap TEXT,
  p_email        TEXT DEFAULT NULL
)
RETURNS TEXT AS $$
DECLARE
  v_workspace_id UUID;
  v_role_id      UUID;
  v_dasar        TEXT;
  v_slug         TEXT;
  -- shortcut: paruh kedua tahun dianggap musim berikutnya, tinjau saat Idul Adha mendekati Juli atau Januari
  v_tahun        INT := EXTRACT(YEAR FROM NOW() + INTERVAL '6 months')::INT;
BEGIN
  -- Link konfirmasi yang dibuka dua kali tidak boleh membuat dua workspace
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::TEXT, 0));

  SELECT w.slug INTO v_slug
    FROM public.profiles p JOIN public.workspaces w ON w.id = p.id_workspace
    WHERE p.id = p_user_id;
  IF v_slug IS NOT NULL THEN RETURN v_slug; END IF;

  -- Slug berasal dari metadata pendaftaran, jadi dibersihkan ulang di sini
  v_dasar := trim(BOTH '-' FROM left(regexp_replace(lower(COALESCE(p_slug, '')), '[^a-z0-9]+', '-', 'g'), 40));
  IF v_dasar = '' THEN v_dasar := 'workspace'; END IF;
  v_slug := v_dasar;

  -- Slug bisa keburu dipakai orang lain sebelum email dikonfirmasi: beri akhiran, jangan gagal
  LOOP
    INSERT INTO public.workspaces (nama, slug, created_by)
    VALUES (left(COALESCE(NULLIF(trim(p_nama), ''), 'Workspace Baru'), 255), v_slug, p_user_id)
    ON CONFLICT (slug) DO NOTHING
    RETURNING id INTO v_workspace_id;
    EXIT WHEN v_workspace_id IS NOT NULL;
    v_slug := v_dasar || '-' || substr(gen_random_uuid()::TEXT, 1, 4);
  END LOOP;

  INSERT INTO public.workspace_roles (workspace_id, nama, permissions, is_super_admin)
  VALUES (v_workspace_id, 'Super Admin', '{
    "analitik": "full", "data_hewan": "full", "status": "full", "pengantaran": "full",
    "log": "full", "arsip": "full", "manajemen_anggota": "full"
  }'::JSONB, true)
  RETURNING id INTO v_role_id;

  INSERT INTO public.profiles (id, id_workspace, nama_lengkap, role, email, workspace_role_id)
  VALUES (p_user_id, v_workspace_id,
          left(COALESCE(NULLIF(trim(p_nama_lengkap), ''), 'Pengguna Baru'), 255),
          'SUPER_ADMIN', p_email, v_role_id)
  ON CONFLICT (id) DO UPDATE
    SET id_workspace = EXCLUDED.id_workspace, role = EXCLUDED.role, workspace_role_id = EXCLUDED.workspace_role_id;

  INSERT INTO public.periode_qurban (id_workspace, tahun, nama_event, status)
  VALUES (v_workspace_id, v_tahun, 'Qurban ' || v_tahun, 'aktif');

  RETURN v_slug;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Hanya server (service role): user tidak boleh membuat workspace atas nama orang lain
REVOKE EXECUTE ON FUNCTION buat_workspace(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION buat_workspace(UUID, TEXT, TEXT, TEXT, TEXT) TO service_role;


-- >>>>>>>>>> 010_fondasi_lapangan.sql
-- ============================================================
-- MIGRATION 010: Fondasi lapangan dan integritas data
-- ============================================================
-- Jalankan setelah 009, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Data lama tidak diubah.
-- ============================================================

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


-- >>>>>>>>>> 011_station_dan_qr.sql
-- ============================================================
-- MIGRATION 011: Station Belakang-Depan, checklist bagian, packing, dan token QR
-- ============================================================
-- Jalankan setelah 010, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Data lama tidak diubah, hanya diberi token QR.
-- ============================================================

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


-- >>>>>>>>>> 012_pendaftaran_dan_bayar.sql
-- ============================================================
-- MIGRATION 012: Pendaftaran online, antrean verifikasi, dan status pembayaran
-- ============================================================
-- Jalankan setelah 011, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Data lama tidak diubah.
-- Bucket foto bukti transfer dibuat terpisah: supabase/storage_bukti_transfer.sql
-- ============================================================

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


-- >>>>>>>>>> 013_demo_workspace.sql
-- ============================================================
-- MIGRATION 013: Workspace demo untuk pengunjung anonim, baca saja
-- ============================================================
-- Jalankan setelah 012, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Data lama tidak diubah.
-- Sesudahnya: jalankan supabase/seed_demo.sql, lalu nyalakan "Allow anonymous sign-ins" di dashboard Supabase.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Penanda workspace demo. Tidak ada GRANT UPDATE untuk kolom ini, jadi hanya bisa diisi lewat SQL.
-- ------------------------------------------------------------
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false;

-- Form publik demo tidak pernah bisa dibuka, jadi tidak ada foto yang bisa diunggah ke sana
ALTER TABLE workspaces DROP CONSTRAINT IF EXISTS workspaces_demo_pendaftaran_tutup;
ALTER TABLE workspaces ADD CONSTRAINT workspaces_demo_pendaftaran_tutup
  CHECK (NOT (is_demo AND pendaftaran_dibuka));

-- ------------------------------------------------------------
-- 2. Anggota workspace demo ditolak menulis di semua tabel, apa pun role-nya.
--    Policy RESTRICTIVE selalu digabung dengan AND, jadi policy lain tidak bisa melonggarkannya.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION di_demo()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p JOIN public.workspaces w ON w.id = p.id_workspace
    WHERE p.id = auth.uid() AND w.is_demo
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '';

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['workspaces', 'profiles', 'workspace_roles', 'periode_qurban', 'hewan', 'jamaah',
                           'kurir', 'status_log', 'pengantaran_log', 'pendaftaran_masuk'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "demo_tanpa_insert" ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS "demo_tanpa_update" ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS "demo_tanpa_delete" ON public.%I', t);
    -- (SELECT ...) membuat fungsinya dihitung sekali per perintah, bukan sekali per baris
    EXECUTE format('CREATE POLICY "demo_tanpa_insert" ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT (SELECT public.di_demo()))', t);
    EXECUTE format('CREATE POLICY "demo_tanpa_update" ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT (SELECT public.di_demo()))', t);
    EXECUTE format('CREATE POLICY "demo_tanpa_delete" ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (NOT (SELECT public.di_demo()))', t);
  END LOOP;
END $$;

-- Antrean pendaftaran biasanya tertutup untuk mode lihat saja. Di demo isinya data contoh, jadi boleh dibaca.
DROP POLICY IF EXISTS "pendaftaran_select_demo" ON pendaftaran_masuk;
CREATE POLICY "pendaftaran_select_demo" ON pendaftaran_masuk FOR SELECT TO authenticated
  USING (id_workspace = get_my_workspace_id() AND (SELECT di_demo()));

-- ------------------------------------------------------------
-- 3. Pasang pengunjung anonim ke workspace demo. Dipanggil app/api/demo/attach lewat service_role.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION pasang_profil_demo(p_user_id UUID)
RETURNS TEXT AS $$
DECLARE
  v_workspace_id UUID;
  v_slug         TEXT;
  v_role_id      UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id AND is_anonymous) THEN
    RAISE EXCEPTION 'Hanya pengunjung anonim yang bisa masuk demo' USING ERRCODE = '42501';
  END IF;

  SELECT id, slug INTO v_workspace_id, v_slug
    FROM public.workspaces WHERE slug = 'demo' AND is_demo AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workspace demo belum disiapkan' USING ERRCODE = 'P0002';
  END IF;

  -- Izinnya ditulis ulang tiap kali, jadi role ini selalu baca saja
  INSERT INTO public.workspace_roles (workspace_id, nama, permissions, is_super_admin)
  VALUES (v_workspace_id, 'Demo Pengunjung', '{
    "analitik": "visitor", "data_hewan": "visitor", "status": "visitor", "pengantaran": "visitor",
    "log": "visitor", "arsip": "visitor", "manajemen_anggota": "visitor"
  }'::JSONB, false)
  ON CONFLICT (workspace_id, nama) DO UPDATE
    SET permissions = EXCLUDED.permissions, is_super_admin = false
  RETURNING id INTO v_role_id;

  -- Profil yang sudah tergabung di masjid lain tidak pernah dipindahkan
  INSERT INTO public.profiles (id, id_workspace, nama_lengkap, role, workspace_role_id)
  VALUES (p_user_id, v_workspace_id, 'Pengunjung Demo', 'PETUGAS_LAPANGAN', v_role_id)
  ON CONFLICT (id) DO UPDATE
    SET id_workspace = EXCLUDED.id_workspace, role = EXCLUDED.role, workspace_role_id = EXCLUDED.workspace_role_id
    WHERE profiles.id_workspace IS NULL OR profiles.id_workspace = EXCLUDED.id_workspace;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun ini sudah tergabung di masjid lain' USING ERRCODE = '42501';
  END IF;

  RETURN v_slug;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- ------------------------------------------------------------
-- 4. Hak akses eksplisit, lalu minta Data API memuat ulang skema
-- ------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION di_demo() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION di_demo() TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION pasang_profil_demo(UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION pasang_profil_demo(UUID) TO service_role;

NOTIFY pgrst, 'reload schema';


-- >>>>>>>>>> 014_pendaftaran_rombongan.sql
-- ============================================================
-- MIGRATION 014: Pendaftaran rombongan, biaya flat penitipan, dan info masjid untuk pendaftar
-- ============================================================
-- Jalankan setelah 013, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Kode Sprint 5 yang masih terpasang tetap jalan:
-- nama dan parameter setujui_pendaftaran() tidak berubah, jawabannya hanya bertambah.
--
-- PERHATIAN: harga_sapi_b sekarang biaya FLAT per ekor, bukan per orang. Periksa lagi angkanya di Pengaturan.
-- ============================================================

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

-- Verifikasi. Hasil yang benar: tabel 10, tabel_rls 10, policy 57, anon_bisa_baca 0, anon_bisa_eksekusi 0, rpc_workspace true
SELECT
  (SELECT count(*) FROM pg_tables WHERE schemaname = 'public') AS tabel,
  (SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND rowsecurity) AS tabel_rls,
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'public') AS policy,
  (SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
     AND has_table_privilege('anon', oid, 'SELECT')) AS anon_bisa_baca,
  (SELECT count(*) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
     AND has_function_privilege('anon', p.oid, 'EXECUTE')
     AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')) AS anon_bisa_eksekusi,
  to_regprocedure('public.buat_workspace(uuid,text,text,text,text)') IS NOT NULL AS rpc_workspace;
