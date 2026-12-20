import { useEffect, useState } from 'react'

type Status = 'checking' | 'online' | 'offline'

/** Small indicator showing whether the API answers. */
export default function ApiStatus() {
  const [status, setStatus] = useState<Status>('checking')

  useEffect(() => {
    fetch('/api/health')
      .then((res) => setStatus(res.ok ? 'online' : 'offline'))
      .catch(() => setStatus('offline'))
  }, [])

  return (
    <span className="api-status">
      <span className="dot" data-status={status} aria-hidden="true" />
      API {status}
    </span>
  )
}
