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
