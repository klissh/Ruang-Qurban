import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Halaman yang baru dibuka dipakai ulang 30 detik di browser, jadi pindah menu bolak-balik terasa instan.
    // Setiap perubahan data di layar wajib memanggil router.refresh() supaya halaman lain tidak basi.
    staleTimes: { dynamic: 30 },
  },
  // Kode tracking tidak boleh tersimpan di cache, terkirim lewat Referer, atau masuk mesin pencari
  async headers() {
    const headers = [
      { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
    ];
    return [{ source: '/tracking', headers }, { source: '/api/tracking', headers }];
  },
};

export default nextConfig;
