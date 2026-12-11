import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'

const SESSION_KEY = 'gbo_demo_portal_user'

export const DEMO_USERS = [
  { username: 'cashier', password: 'demo123', role: 'POS Cashier' },
  { username: 'manager', password: 'demo123', role: 'Store Manager (POS + Accounting)' },
  { username: 'accountant', password: 'demo123', role: 'Accountant (Accounting)' },
] as const

export function DemoLoginGate({
  portalName,
  defaultUsername,
  children,
}: {
  portalName: string
  defaultUsername: string
  children: ReactNode
}) {
  const [user, setUser] = useState<string | null>(null)
  const [username, setUsername] = useState(defaultUsername)
  const [password, setPassword] = useState('demo123')
  const [error, setError] = useState('')

  useEffect(() => {
    const saved = window.sessionStorage.getItem(SESSION_KEY)
    if (saved) setUser(saved)
  }, [])

  if (user) {
    return <>{children}</>
  }

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault()
    const match = DEMO_USERS.find(
      (u) => u.username === username.trim().toLowerCase() && u.password === password,
    )
    if (!match) {
      setError('Invalid demo credentials. Use cashier / demo123 or manager / demo123.')
      return
    }
    window.sessionStorage.setItem(SESSION_KEY, match.username)
    setUser(match.username)
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#0f172a',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      }}
    >
      <form
        onSubmit={handleLogin}
        style={{
          background: '#ffffff',
          borderRadius: '12px',
          padding: '1.75rem',
          maxWidth: '400px',
          width: '100%',
          boxShadow: '0 20px 40px rgba(0,0,0,0.35)',
        }}
      >
        <div
          style={{
            display: 'inline-block',
            background: '#fef3c7',
            color: '#92400e',
            fontSize: '0.72rem',
            fontWeight: 800,
            padding: '0.2rem 0.55rem',
            borderRadius: '4px',
            marginBottom: '0.65rem',
          }}
        >
          SIMULATED FIREBASE • TEST SANDBOX
        </div>
        <h1 style={{ margin: '0 0 0.35rem', fontSize: '1.25rem', color: '#0f172a' }}>
          {portalName}
        </h1>
        <p style={{ margin: '0 0 1rem', fontSize: '0.85rem', color: '#475569' }}>
          Demo login gate (synthetic data only; will use Firebase Auth in production).
        </p>

        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.25rem' }}>
          Username
        </label>
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          style={{
            width: '100%',
            padding: '0.55rem 0.75rem',
            border: '1px solid #94a3b8',
            borderRadius: '6px',
            marginBottom: '0.75rem',
            fontSize: '0.95rem',
          }}
        />

        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.25rem' }}>
          Password
        </label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={{
            width: '100%',
            padding: '0.55rem 0.75rem',
            border: '1px solid #94a3b8',
            borderRadius: '6px',
            marginBottom: '0.75rem',
            fontSize: '0.95rem',
          }}
        />

        {error && (
          <div style={{ color: '#dc2626', fontSize: '0.82rem', marginBottom: '0.75rem' }}>
            {error}
          </div>
        )}

        <button
          type="submit"
          style={{
            width: '100%',
            padding: '0.7rem',
            background: '#2563eb',
            color: '#ffffff',
            border: 'none',
            borderRadius: '8px',
            fontWeight: 700,
            fontSize: '0.95rem',
            cursor: 'pointer',
          }}
        >
          Sign In to Test Portal
        </button>

        <div
          style={{
            marginTop: '1rem',
            paddingTop: '0.75rem',
            borderTop: '1px solid #e2e8f0',
            fontSize: '0.78rem',
            color: '#64748b',
          }}
        >
          <strong>Default test logins:</strong>
          <div>• <code>cashier</code> / <code>demo123</code> (POS)</div>
          <div>• <code>manager</code> / <code>demo123</code> (POS + Accounting)</div>
          <div>• <code>accountant</code> / <code>demo123</code> (Accounting)</div>
        </div>
      </form>
    </div>
  )
}
