-- ============================================================
-- MIGRATION 013: Workspace demo untuk pengunjung anonim, baca saja
-- ============================================================
-- Jalankan setelah 012, SEBELUM memasang kode aplikasi yang memakainya.
-- Satu transaksi dan boleh dijalankan ulang. Data lama tidak diubah.
-- Sesudahnya: jalankan supabase/seed_demo.sql, lalu nyalakan "Allow anonymous sign-ins" di dashboard Supabase.
-- ============================================================
BEGIN;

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

COMMIT;
