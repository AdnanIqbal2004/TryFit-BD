import { useState } from 'react'
import type { FormEvent } from 'react'
import { api, postJson, previewHash } from './merchantApi'
import type { ActionMessage, Session } from './merchantApi'
import accountEditorial from './assets/tryfit-jade-studio.webp'

type Mode = 'login' | 'register' | 'forgot' | 'resend'
type Props = { session: Session | null; onSession: (value: Session) => void; route: string }
const modeLabels = { login: 'Sign in', register: 'Create account', forgot: 'Send reset link', resend: 'Send verification link' }
const minimumPasswordLength = 8

export default function MerchantAuth({ session, onSession, route }: Props) {
  const [mode, setMode] = useState<Mode>(route === '#sign-up' ? 'register' : 'login')
  const [message, setMessage] = useState<ActionMessage | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [accountType, setAccountType] = useState<'customer' | 'merchant'>('customer')
  const [showPassword, setShowPassword] = useState(false)
  const [signInMethod, setSignInMethod] = useState<'email' | 'phone'>(route === '#phone-sign-in' ? 'phone' : 'email')
  const [action, search = ''] = route.split('?')
  const token = new URLSearchParams(search).get('token')
  const verify = action === '#verify-email'
  const reset = action === '#reset-password'
  const invite = action === '#accept-invite'
  const ownerSetup = action === '#owner-setup'
  const ownerSignIn = action === '#platform'
  const actionPage = verify || reset || invite || ownerSetup
  const needsName = ownerSetup || (!actionPage && mode === 'register') || (invite && !session)
  const needsPassword = ownerSetup || reset || (invite && !session) || (!actionPage && (mode === 'register' || mode === 'login'))
  const createsPassword = ownerSetup || reset || invite || mode === 'register'
  const canChooseSignIn = !actionPage && !ownerSignIn && mode === 'login'
  const signingUp = !actionPage && mode === 'register'
  const phoneSignIn = canChooseSignIn && signInMethod === 'phone'

  function changeMode(next: Mode) {
    setMode(next)
    setShowPassword(false)
    setMessage(null)
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setShowPassword(false)
    setError('')
    setMessage(null)
    try {
      if (actionPage) {
        if (!token) throw new Error('Open a valid link to continue.')
        const endpoint = ownerSetup ? 'platform-setup' : verify ? 'verify-email' : reset ? 'password-reset/confirm' : 'invitations/accept'
        const result = await api<ActionMessage>('/api/auth/' + endpoint, postJson({ ...values, token }))
        if (invite) {
          onSession(await api<Session>('/api/auth/me'))
          window.location.replace('#merchant')
          return
        }
        changeMode('login')
        setMessage(result)
        window.history.replaceState(null, '', ownerSetup ? '#platform' : '#merchant')
        window.dispatchEvent(new HashChangeEvent('hashchange'))
      } else if (mode === 'login') {
        const endpoint = ownerSignIn ? 'platform-login' : phoneSignIn ? 'phone-login' : 'login'
        onSession(await api<Session>('/api/auth/' + endpoint, postJson(values)))
      } else {
        const endpoint = mode === 'register' ? 'register' : mode === 'forgot' ? 'password-reset/request' : 'resend-verification'
        setMessage(await api<ActionMessage>('/api/auth/' + endpoint, postJson(values)))
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  const title = ownerSetup ? 'Create owner account' : ownerSignIn && mode === 'login' ? 'Owner sign in' : verify ? 'Verify your email' : reset ? 'Set a new password' : invite ? 'Join the workspace' : modeLabels[mode]
  const developmentLink = previewHash(message?.preview_url)

  return (
    <main className="merchant-auth site-width">
      <div className="merchant-auth-intro">
        <p className="eyebrow"><span aria-hidden="true" /> TryFit BD accounts</p>
        {ownerSetup || ownerSignIn ? <>
          <h1>Platform <em>owner.</em></h1>
          <p>See accounts and activity across TryFit BD.</p>
        </> : <>
          <h1>Find your <em>fit.</em></h1>
          <p>Try an outfit in your personal fitting room or manage try-on previews for your store.</p>
        </>}
        <figure className="auth-visual"><img src={accountEditorial} alt="" width="960" height="640" /></figure>
      </div>
      <div className="merchant-card auth-card">
        {!actionPage && !ownerSignIn && <>
          <nav className="auth-mode-switch" aria-label="Account options">
            <a href="#sign-in" aria-current={mode === 'login' ? 'page' : undefined} onClick={() => changeMode('login')}>Sign in</a>
            <a href="#sign-up" aria-current={mode === 'register' ? 'page' : undefined} onClick={() => changeMode('register')}>Sign up</a>
          </nav>
          <a className="text-link admin-entry" href="#platform">Admin sign in <span aria-hidden="true">↗</span></a>
        </>}
        <h2>{title}</h2>
        {canChooseSignIn && <div className="auth-switch sign-in-method" role="group" aria-label="Sign-in method">
          <button type="button" aria-pressed={!phoneSignIn} disabled={busy} onClick={() => { setSignInMethod('email'); setError('') }}>Email</button>
          <button type="button" aria-pressed={phoneSignIn} disabled={busy} onClick={() => { setSignInMethod('phone'); setError('') }}>Phone number</button>
        </div>}
        {ownerSetup && <p>Use an email address you haven’t registered on TryFit BD.</p>}
        {error && <p className="notice notice-error" role="alert">{error}</p>}
        {message && <div className="notice" role="status">
          <p>{message.message}</p>
          {developmentLink && <a href={developmentLink}>Open development link</a>}
        </div>}
        <form className="merchant-fields" onSubmit={submit} key={actionPage ? action : mode}>
          {needsName && <label>Full name<input name="full_name" autoComplete="name" required minLength={2} maxLength={120} /></label>}
          {!actionPage && mode === 'register' && <fieldset className="profile-types">
            <legend>Account type</legend>
            <label><input className="visually-hidden" type="radio" name="account_type" value="customer" checked={accountType === 'customer'} onChange={() => setAccountType('customer')} /><span>Customer<small>Personal try-on</small></span></label>
            <label><input className="visually-hidden" type="radio" name="account_type" value="merchant" checked={accountType === 'merchant'} onChange={() => setAccountType('merchant')} /><span>Merchant<small>Manage a store</small></span></label>
          </fieldset>}
          {!actionPage && mode === 'register' && accountType === 'merchant' && <label>Business name<input name="business_name" autoComplete="organization" required minLength={2} maxLength={120} /></label>}
          {phoneSignIn
            ? <label key="phone">Phone number<input type="tel" name="phone_number" autoComplete="username" placeholder="01712345678" required maxLength={40} /><small>Use the Bangladesh mobile number linked to your account.</small></label>
            : (!actionPage || ownerSetup) && <label key="email">Email address<input type="email" name="email" autoComplete={needsPassword && !createsPassword ? 'username' : 'email'} required maxLength={254} /></label>}
          {signingUp && <label>Phone number (optional)
            <input type="tel" name="phone_number" autoComplete="tel" placeholder="01712345678" maxLength={40} />
            <small>Use this Bangladesh mobile number to sign in after you verify your email.</small>
          </label>}
          {needsPassword && <div className="password-field">
            <label htmlFor="account-password">{reset ? 'New password' : 'Password'}</label>
            <div className="password-control">
              <input id="account-password" type={showPassword ? 'text' : 'password'} name="password" autoComplete={createsPassword ? 'new-password' : 'current-password'} required minLength={createsPassword ? minimumPasswordLength : undefined} maxLength={256} aria-describedby={createsPassword ? 'password-hint' : undefined} />
              <button type="button" className="password-toggle" aria-controls="account-password" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(value => !value)}>{showPassword ? 'Hide' : 'Show'}</button>
            </div>
            {createsPassword && <small id="password-hint">Use at least {minimumPasswordLength} characters.</small>}
          </div>}
          <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Please wait…' : title}</button>
        </form>
        {signingUp && <div className="auth-help"><a className="text-link" href="#phone-sign-in">Already registered? Sign in with phone</a></div>}
        {mode === 'login' && !actionPage && <div className="auth-help">
          <button type="button" className="text-link" onClick={() => changeMode('forgot')}>Forgot password?</button>
          {!ownerSignIn && <button type="button" className="text-link" onClick={() => changeMode('resend')}>Resend verification</button>}
        </div>}
        {ownerSignIn && mode !== 'login' && <button type="button" className="text-link auth-help" onClick={() => changeMode('login')}>Back to owner sign in</button>}
        {ownerSignIn && mode === 'login' && <a className="text-link auth-help" href="#sign-in">Customer or merchant sign in</a>}
        {actionPage && <a className="text-link auth-help" href={ownerSetup ? '#platform' : '#merchant'}>Back to sign in</a>}
      </div>
    </main>
  )
}
