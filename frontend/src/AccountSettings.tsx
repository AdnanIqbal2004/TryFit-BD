import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api, postJson } from './merchantApi'

type LinkedPhone = { phone_number: string | null }

export default function AccountSettings() {
  const [linked, setLinked] = useState<LinkedPhone | null>(null)
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const request = new AbortController()
    api<LinkedPhone>('/api/auth/phone', { signal: request.signal })
      .then(value => {
        if (request.signal.aborted) return
        setLinked(value)
        setPhone(value.phone_number ?? '')
      })
      .catch(cause => { if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load your phone settings.') })
    return () => request.abort()
  }, [])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setStatus('')
    setError('')
    try {
      const options = postJson({ phone_number: phone.trim() || null, current_password: password })
      const updated = await api<LinkedPhone>('/api/auth/phone', { ...options, method: 'PUT' })
      setLinked(updated)
      setPhone(updated.phone_number ?? '')
      setPassword('')
      setStatus(updated.phone_number ? 'Phone number saved. You can use it to sign in.' : 'Phone number removed.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save your phone number.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="site-width merchant-workspace">
      <div className="merchant-card phone-settings">
        <h1>Account settings</h1>
        <p>Link a Bangladesh mobile number to sign in with your existing password.</p>
        {error && <p className="notice notice-error" role="alert">{error}</p>}
        {status && <p className="notice" role="status">{status}</p>}
        {!linked && !error && <p className="notice" role="status">Loading phone settings…</p>}
        {linked && <form className="merchant-fields" onSubmit={save}>
          <label>Phone number
            <input type="tel" autoComplete="tel" required={!linked.phone_number} maxLength={40} value={phone} onChange={event => setPhone(event.target.value)} placeholder="01712345678" />
            {linked.phone_number && <small>Clear the number and save to unlink it.</small>}
          </label>
          <label>Current password<input type="password" autoComplete="current-password" required maxLength={256} value={password} onChange={event => setPassword(event.target.value)} /></label>
          <button className="button button-primary" disabled={saving} type="submit">{saving ? 'Saving…' : 'Save phone number'}</button>
        </form>}
      </div>
    </main>
  )
}
