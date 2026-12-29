'use client'

import { createPortal } from 'react-dom'
import { useDiBrowser } from '@/lib/useDiBrowser'

/** Portal ke document.body; tidak merender apa pun di server. */
export default function ModalPortal({ children }: { children: React.ReactNode }) {
  return useDiBrowser() ? createPortal(children, document.body) : null
}
