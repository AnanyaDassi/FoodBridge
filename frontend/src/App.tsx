import { useEffect, useState } from 'react'

type ApiStatus = 'checking' | 'online' | 'offline'

export default function App() {
  const [status, setStatus] = useState<ApiStatus>('checking')

  useEffect(() => {
    fetch('/api/health')
      .then((res) => setStatus(res.ok ? 'online' : 'offline'))
      .catch(() => setStatus('offline'))
  }, [])

  return (
    <main>
      <h1>FoodBridge</h1>
      <p>Connecting food donors with verified NGOs and volunteers.</p>
      <p>
        API status: <strong data-status={status}>{status}</strong>
      </p>
    </main>
  )
}
