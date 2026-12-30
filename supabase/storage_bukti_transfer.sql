-- ============================================================
-- Private Bucket "bukti-transfer" untuk foto bukti transfer jamaah
-- ============================================================
-- Jalankan sekali di SQL Editor setelah migrasi 012. Boleh dijalankan ulang:
-- pengaturannya dikembalikan ke nilai di bawah, isi bucket tidak disentuh.
--
-- Sengaja TANPA policy di storage.objects. Tanpa policy, anon dan pengguna yang login
-- tidak bisa membaca atau mengunggah langsung. Semua lewat server dengan service_role:
--   unggah  : POST /api/daftar/[slug]          (isi berkas diperiksa dulu)
--   lihat   : GET  /api/pendaftaran/[id]/bukti (signed URL 5 menit)
--
-- Lewat Dashboard: Storage > New bucket > nama "bukti-transfer", Public bucket MATI,
-- Restrict file size 2 MB, Restrict MIME types: image/jpeg, image/png, image/webp.
-- ============================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('bukti-transfer', 'bukti-transfer', false, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Periksa hasilnya. "publik" harus false dan "policy_storage" harus 0.
-- Bila policy_storage lebih dari 0, pastikan policy itu tidak mencakup bucket ini.
SELECT b.id, b.public AS publik, b.file_size_limit, b.allowed_mime_types,
       (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects') AS policy_storage
FROM storage.buckets b
WHERE b.id = 'bukti-transfer';
