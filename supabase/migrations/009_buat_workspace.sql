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
