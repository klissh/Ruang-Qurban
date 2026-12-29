'use client'

import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

const langganan = () => () => {}

/** Portal ke document.body; tidak merender apa pun di server. */
export default function ModalPortal({ children }: { children: React.ReactNode }) {
  const diBrowser = useSyncExternalStore(langganan, () => true, () => false)
  return diBrowser ? createPortal(children, document.body) : null
}
