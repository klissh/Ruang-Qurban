'use client'

import { useSyncExternalStore } from 'react'

const langganan = () => () => {}

/** false saat render server dan hidrasi, lalu true di browser. */
export const useDiBrowser = () => useSyncExternalStore(langganan, () => true, () => false)
