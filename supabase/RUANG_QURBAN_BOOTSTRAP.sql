-- ============================================================
-- RUANG QURBAN: bootstrap database kosong (001 sampai 020, termasuk 003b)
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


-- >>>>>>>>>> 015_penomoran_dan_kuota_permintaan.sql
-- ============================================================
-- MIGRATION 015: Nomor hewan aktif terkecil, katalog permintaan per masjid, kuota bagian, dan pool surplus
-- ============================================================
-- Jalankan setelah 014, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Data hewan, jamaah, dan pendaftaran lama tidak diubah.
-- Kode Sprint 6.1 yang masih terpasang tetap jalan: nama dan parameter setujui_pendaftaran() sama.
-- ============================================================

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


-- >>>>>>>>>> 016_porsi_per_paket.sql
-- ============================================================
-- MIGRATION 016: Keterangan porsi daging per paket
-- ============================================================
-- Jalankan setelah 015, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Hanya menambah kolom, jadi kode Sprint 6.3 yang masih terpasang tetap jalan.
-- ============================================================

SET LOCAL search_path = public, pg_temp;

ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS porsi_sapi    TEXT,  -- mis. "2 kg daging + 5 kantong"
  ADD COLUMN IF NOT EXISTS porsi_kambing TEXT;  -- mis. "1/3 bagian daging"

-- Lebih dari 200 karakter tidak disalin karena melewati batas isian Pengaturan dan akan menahan tombol Simpan.
-- Yang panjang tetap tampil ke jamaah: aplikasi memakai info_porsi selama porsi_sapi kosong.
UPDATE workspaces SET porsi_sapi = btrim(info_porsi)
  WHERE porsi_sapi IS NULL AND btrim(info_porsi) <> '' AND char_length(btrim(info_porsi)) <= 200;

-- Baris tetap dibatasi policy "workspaces_update_super_admin" (004) dan "demo_tanpa_update" (013)
GRANT UPDATE (porsi_sapi, porsi_kambing) ON workspaces TO authenticated;


-- >>>>>>>>>> 017_unified_tracking_code_dan_keamanan.sql
-- ============================================================
-- MIGRATION 017: Satu kode untuk Tanda Terima dan tracking, serta pembatas tebak kode
-- ============================================================
-- Jalankan setelah 016, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Kode yang sudah beredar tidak diubah dan tetap bisa dilacak.
-- ============================================================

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


-- >>>>>>>>>> 018_penyatuan_kode_lacak_penuh.sql
-- ============================================================
-- MIGRATION 018: Satu kode lacak untuk semua persetujuan pendaftaran
-- ============================================================
-- Jalankan setelah 017, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Kode hewan yang sudah ada tidak diubah.
-- ============================================================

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


-- >>>>>>>>>> 019_hardening_pembukuan_dan_keamanan.sql
-- ============================================================
-- MIGRATION 019: Hardening pembukuan, kuota, dan pendaftaran
-- ============================================================
-- Jalankan setelah 018, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Yang diisi hanya snapshot harga pendaftaran lama yang masih kosong;
-- data hewan, jamaah, dan pembayaran yang sudah ada tidak diubah.
-- ============================================================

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


-- >>>>>>>>>> 020_paket_dinamis_abcd_dan_kustom.sql
-- ============================================================
-- MIGRATION 020: Paket qurban dinamis (bawaan A, B, C, D dan paket kustom E sampai Z)
-- ============================================================
-- Jalankan setelah 019, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang: paket yang sudah ada tidak pernah ditimpa.
-- Nomor hewan (KMB-001), kode lacak, jamaah, dan pembayaran yang sudah ada tidak diubah.
-- Kolom paket lama di workspaces dibiarkan supaya kode sebelumnya tetap jalan; perubahannya diteruskan ke paket bawaan.
-- ============================================================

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

-- Verifikasi. Hasil yang benar: tabel 13, tabel_rls 13, policy 71, anon_bisa_baca 0, anon_bisa_eksekusi 0, rpc_workspace true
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
