'use client'
import { useState, useRef, useEffect } from 'react'
import { ChevronDown, Check } from 'lucide-react'

export interface SelectOption {
  value: string
  label: string
}

interface Props {
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  placeholder?: string
  id?: string
  /** Nama untuk pembaca layar; nilai terpilih ikut dibacakan */
  label?: string
}

export function CustomSelect({ value, onChange, options, placeholder = '— Pilih —', id, label }: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const selected = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  return (
    <div ref={ref} style={{ position: 'relative', minWidth: 0 }}>
      {/* Trigger button */}
      <button
        id={id}
        type="button"
        aria-label={label && `${label}: ${selected?.label ?? placeholder}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }}
        className="min-h-[44px] text-sm"
        style={{
          width: '100%',
          background: 'var(--surface)',
          border: `1px solid ${open ? 'var(--primary)' : 'var(--border-strong)'}`,
          borderRadius: 10,
          padding: '10px 14px',
          color: selected ? 'var(--heading)' : 'var(--muted)',
          textAlign: 'left',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          transition: 'border-color 0.15s',
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
          {selected?.label ?? placeholder}
        </span>
        <ChevronDown
          size={14}
          style={{
            color: 'var(--muted)',
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.2s',
            flexShrink: 0,
          }}
        />
      </button>

      {/* Dropdown list */}
      {open && (
        <div
          role="listbox"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            right: 0,
            minWidth: '100%',
            width: 'max-content',
            maxWidth: 'max(100%, 15rem)',
            background: 'var(--surface)',
            border: '1px solid var(--border-strong)',
            borderRadius: 10,
            maxHeight: 280,
            overflowY: 'auto',
            zIndex: 99999,
            boxShadow: 'var(--shadow-modal)',
          }}
        >
          {options.map((opt, i) => {
            const isSel = opt.value === value
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSel}
                onClick={() => { onChange(opt.value); setOpen(false) }}
                className={`min-h-[44px] text-base sm:text-sm ${isSel ? 'bg-primary-soft' : 'hover:bg-surface-2'}`}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  textAlign: 'left',
                  fontWeight: isSel ? 700 : 400,
                  color: isSel ? 'var(--primary-text)' : 'var(--body)',
                  border: 'none',
                  borderBottom: i < options.length - 1 ? '1px solid var(--border)' : 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {opt.label}
                </span>
                {isSel && <Check size={13} style={{ flexShrink: 0, color: 'var(--primary-text)' }} />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
