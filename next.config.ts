import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Halaman yang baru dibuka dipakai ulang 30 detik di browser, jadi pindah menu bolak-balik terasa instan.
    // Setiap perubahan data di layar wajib memanggil router.refresh() supaya halaman lain tidak basi.
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
