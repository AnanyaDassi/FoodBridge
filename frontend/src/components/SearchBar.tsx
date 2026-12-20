import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'
import {
  KIND_HEADINGS,
  MIN_SEARCH_LENGTH,
  searchEverything,
  statusLabel,
  type SearchResult,
} from '../lib/search.ts'

/** How long to wait after the last key before searching. */
const WAIT_MS = 250

/** Search box for the top bar. Finds the person's own donations, requests, pickups and so on. */
export default function SearchBar() {
  const [text, setText] = useState('')
  const [results, setResults] = useState<SearchResult[] | null>(null)
  const [error, setError] = useState(false)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const rootRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const navigate = useNavigate()
  const query = text.trim()

  // Search a moment after the person stops typing.
  useEffect(() => {
    if (query.length < MIN_SEARCH_LENGTH) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      searchEverything(query)
        .then((found) => {
          if (cancelled) return
          setResults(found)
          setError(false)
          setActive(-1)
        })
        .catch(() => {
          if (!cancelled) setError(true)
        })
    }, WAIT_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query])

  // Close on a click elsewhere.
  useEffect(() => {
    if (!open) return
    function onClick(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  function choose(result: SearchResult) {
    setText('')
    setResults(null)
    setOpen(false)
    navigate(result.link)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const count = results?.length ?? 0
    if (event.key === 'Escape') {
      setOpen(false)
    } else if (event.key === 'ArrowDown' && count > 0) {
      event.preventDefault()
      setOpen(true)
      setActive((i) => (i + 1) % count)
    } else if (event.key === 'ArrowUp' && count > 0) {
      event.preventDefault()
      setActive((i) => (i <= 0 ? count - 1 : i - 1))
    } else if (event.key === 'Enter' && active >= 0 && results?.[active]) {
      event.preventDefault()
      choose(results[active])
    }
  }

  const searching = query.length >= MIN_SEARCH_LENGTH
  const showPanel = open && searching && (results !== null || error)

  // Results come grouped by kind, already in the order of the headings.
  let index = -1
  const groups = (Object.keys(KIND_HEADINGS) as SearchResult['kind'][])
    .map((kind) => ({ kind, items: (results ?? []).filter((r) => r.kind === kind) }))
    .filter((group) => group.items.length > 0)

  return (
    <div className="search" ref={rootRef}>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        type="search"
        placeholder="Search…"
        aria-label="Search"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        maxLength={50}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setOpen(true)
          if (e.target.value.trim().length < MIN_SEARCH_LENGTH) setResults(null)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />

      {showPanel && (
        <div className="search-panel" id={listId} role="listbox" aria-label="Search results">
          {error ? (
            <p className="search-note">Could not search. Please try again.</p>
          ) : groups.length === 0 ? (
            <p className="search-note">Nothing found for “{query}”.</p>
          ) : (
            groups.map((group) => (
              <div key={group.kind} role="group" aria-label={KIND_HEADINGS[group.kind]}>
                <p className="search-heading">{KIND_HEADINGS[group.kind]}</p>
                {group.items.map((result) => {
                  index += 1
                  const position = index
                  return (
                    <div
                      key={`${result.kind}-${result.id}`}
                      id={`${listId}-${position}`}
                      role="option"
                      aria-selected={position === active}
                      className="search-item"
                      onMouseEnter={() => setActive(position)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(result)}
                    >
                      <span className="search-title">{result.title}</span>
                      {result.status && (
                        <span className="search-status">{statusLabel(result)}</span>
                      )}
                      {result.detail && <span className="search-detail">{result.detail}</span>}
                    </div>
                  )
                })}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
