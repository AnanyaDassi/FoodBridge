import { useEffect, useState } from 'react'

type Loaded<T> = { items: T[]; total: number }

/** Loads one page of a list at a time. `load` must be the same function on every render. */
export function usePaged<T>(load: (page: number) => Promise<Loaded<T>>) {
  const [page, setPage] = useState(1)
  const [state, setState] = useState<{
    items: T[]
    total: number
    loading: boolean
    error: string
  }>({ items: [], total: 0, loading: true, error: '' })

  useEffect(() => {
    let cancelled = false
    load(page)
      .then((data) => {
        if (!cancelled)
          setState({ items: data.items, total: data.total, loading: false, error: '' })
      })
      .catch(() => {
        if (!cancelled) {
          setState((s) => ({
            ...s,
            loading: false,
            error: 'Could not load this. Please try again.',
          }))
        }
      })
    return () => {
      cancelled = true
    }
  }, [load, page])

  return { ...state, page, setPage }
}
