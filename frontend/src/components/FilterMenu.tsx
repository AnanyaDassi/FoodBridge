import { useEffect, useId, useRef, useState } from 'react'
import { CATEGORIES } from '../lib/donations.ts'
import { DEFAULT_FILTERS, countFilters, type AvailableFilters } from '../lib/requests.ts'
import Field from './Field.tsx'

const DISTANCES = [2, 5, 10, 25, 50]
const EXPIRY_HOURS = [2, 6, 24]

/** A small "Filters" button that opens a panel with the filters in it. */
export default function FilterMenu({
  filters,
  onChange,
}: {
  filters: AvailableFilters
  onChange: (filters: AvailableFilters) => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const active = countFilters(filters)

  // Close on Esc, or on a click anywhere outside the menu.
  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    function onClick(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [open])

  function set(key: keyof AvailableFilters, value: string) {
    onChange({ ...filters, [key]: value })
  }

  return (
    <div className="filter-menu" ref={rootRef}>
      <button
        type="button"
        className="button small filter-button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 5h18l-7 8v5l-4 2v-7z" />
        </svg>
        Filters
        {active > 0 && <span className="count-badge">{active}</span>}
      </button>

      {open && (
        <div id={panelId} className="filter-panel" role="group" aria-label="Filters">
          <Field label="Distance">
            {(props) => (
              <select
                {...props}
                value={filters.maxKm}
                onChange={(e) => set('maxKm', e.target.value)}
              >
                <option value="">Any distance</option>
                {DISTANCES.map((km) => (
                  <option key={km} value={km}>
                    Within {km} km
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Expires">
            {(props) => (
              <select
                {...props}
                value={filters.maxHours}
                onChange={(e) => set('maxHours', e.target.value)}
              >
                <option value="">Any time</option>
                {EXPIRY_HOURS.map((h) => (
                  <option key={h} value={h}>
                    Within {h} hours
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Food type">
            {(props) => (
              <select
                {...props}
                value={filters.category}
                onChange={(e) => set('category', e.target.value)}
              >
                <option value="">All types</option>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="filter-foot">
            <button type="button" className="text-button" onClick={() => onChange(DEFAULT_FILTERS)}>
              Reset to within 50 km
            </button>
            <button type="button" className="button small" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
