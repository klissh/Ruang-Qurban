// Dipakai berkas *.test.mjs: node belum mengenal alias "@/" milik tsconfig dan paket server-only.
import { registerHooks } from 'node:module'

registerHooks({
  resolve(nama, konteks, lanjut) {
    if (nama === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true }
    if (nama.startsWith('@/')) return lanjut(new URL(`../${nama.slice(2)}.ts`, import.meta.url).href, konteks)
    return lanjut(nama, konteks)
  },
})
