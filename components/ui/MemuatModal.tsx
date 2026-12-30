import ModalPortal from './ModalPortal'

/** Pengganti sementara selama kode modal (next/dynamic) diunduh. */
export default function MemuatModal() {
  return (
    <ModalPortal>
      <div role="status" className="fixed inset-0 z-[9999] grid place-items-center bg-(--overlay)">
        <p className="rounded-2xl border border-line bg-surface px-5 py-4 text-sm font-semibold text-body">Memuat...</p>
      </div>
    </ModalPortal>
  )
}
