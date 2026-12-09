import { useEffect, useState } from 'react'
import MerchantAuth from './MerchantAuth'
import CustomerWorkspace from './CustomerWorkspace'
import MerchantDashboard from './MerchantDashboard'
import PlatformDashboard from './PlatformDashboard'
import AccountSettings from './AccountSettings'
import { api, postJson } from './merchantApi'
import type { Session } from './merchantApi'
import './App.css'
import './Merchant.css'
import './Account.css'
import coupleEditorial from './assets/tryfit-emerald-couple.webp'
import TryOnForm from './TryOnForm'
import { TryFitSample } from './TryFitMirror'
import GarmentRack from './GarmentRack'
import SiteSupport from './SiteSupport'

const steps = [
  { title: 'Add your photo', description: 'Use a clear, front-facing photo with your upper body visible.' },
  { title: 'Choose a garment', description: 'Upload a photo of the top, shirt, or cardigan you want to try.' },
  { title: 'Preview your look', description: 'See how the garment might look on you in an AI-generated image.' },
]

function App() {
  const [route, setRoute] = useState(window.location.hash)
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [selectedWorkspace, setSelectedWorkspace] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const workspace = session?.workspaces.find(item => item.id === selectedWorkspace) ?? session?.workspaces[0]
  const workspaceId = workspace?.id
  const customer = workspace?.kind === 'customer'
  const settingsPage = route === '#account-settings'
  const accountAction = ['#verify-email', '#reset-password', '#accept-invite', '#owner-setup'].includes(route.split('?')[0])
  const workspacePage = ['#merchant', '#customer', '#sign-in', '#phone-sign-in', '#sign-up'].includes(route)
  const platformPage = route === '#platform' || Boolean(session?.platform_owner && workspacePage)
  const accountPage = workspacePage || accountAction || platformPage || settingsPage
  const customerPage = customer && !accountAction && !platformPage && !settingsPage && (accountPage || route === '#try-on')

  async function logOut() {
    setLoggingOut(true)
    setLogoutError('')
    try {
      await api('/api/auth/logout', postJson())
      setSession(null)
      setSelectedWorkspace('')
      window.location.hash = '#sign-in'
    } catch (cause) {
      setLogoutError(cause instanceof Error ? cause.message : 'Could not log out. Try again.')
    } finally {
      setLoggingOut(false)
    }
  }

  useEffect(() => {
    const updateRoute = () => setRoute(window.location.hash)
    window.addEventListener('hashchange', updateRoute)
    const request = new AbortController()
    api<Session>('/api/auth/me', { signal: request.signal })
      .then(value => { if (!request.signal.aborted) setSession(value) })
      .catch(() => { if (!request.signal.aborted) setSession(null) })
    return () => {
      window.removeEventListener('hashchange', updateRoute)
      request.abort()
    }
  }, [])

  useEffect(() => {
    const id = accountPage ? 'home' : route.slice(1)
    if (!id) return
    const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView())
    return () => cancelAnimationFrame(frame)
  }, [accountPage, route])

  return (
    <div className="website" id="home">
      <header className="site-header">
        <div className="site-width header-inner">
          <a href="#home" className="brand">TryFit<span>BD</span></a>
          <nav className="nav-links" aria-label="Main navigation">
            <a href="#how-it-works">How it works</a>
            <a href="#try-on">Try it on</a>
            <a href="#contact">Contact</a>
          </nav>
          <div className="header-actions account-nav">
            {session ? <>
              {session.workspaces.length > 1 && <select aria-label="Active workspace" value={workspaceId} onChange={event => setSelectedWorkspace(event.target.value)}>
                {session.workspaces.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>}
              {session.platform_owner && <a href="#platform" className="text-link platform-link">Owner dashboard</a>}
              {workspace && <a href={customer ? '#customer' : '#merchant'} className="button button-outline header-cta">{customer ? 'My fitting room' : 'Workspace'} <span aria-hidden="true">↗</span></a>}
              {!session.platform_owner && <a href="#account-settings" className="text-link account-settings-link">Account settings</a>}
              <button className="logout-button" type="button" onClick={logOut} disabled={loggingOut}>{loggingOut ? 'Logging out…' : 'Log out'}</button>
            </> : <nav className="header-auth" aria-label="Account">
              <a href="#sign-in" className="header-auth-entry">Sign in</a>
              <a href="#sign-up" className="header-auth-join">Sign up <span aria-hidden="true">↗</span></a>
            </nav>}
          </div>
        </div>
      </header>

      {logoutError && <p className="site-width notice notice-error account-error" role="alert">{logoutError}</p>}
      {platformPage && session?.platform_owner ? (
        <PlatformDashboard />
      ) : platformPage && session !== undefined ? (
        <MerchantAuth key="platform" session={session} onSession={setSession} route={route} />
      ) : settingsPage && session ? (
        session.platform_owner ? <PlatformDashboard /> : <AccountSettings key={session.user.id} />
      ) : customerPage && session && workspaceId ? (
        <CustomerWorkspace key={workspaceId} session={session} workspaceId={workspaceId} />
      ) : accountPage ? (
        session === undefined ? <main className="site-width account-loading" role="status">Loading your account…</main>
          : session && workspaceId && !accountAction
            ? <MerchantDashboard key={workspaceId} session={session} workspaceId={workspaceId} />
            : <MerchantAuth key={route === '#sign-up' || route === '#phone-sign-in' ? route : 'account'} session={session} onSession={setSession} route={route} />
      ) : <main>
        <section className="hero site-width" aria-labelledby="hero-title">
          <div className="hero-content">
            <p className="eyebrow"><span aria-hidden="true" /> Virtual try-on</p>
            <h1 id="hero-title">Try before<br />you <em>buy.</em></h1>
            <p className="hero-description">See how a top might look on you before you shop. Upload your photo, choose a garment, and let AI build the preview.</p>
            <a href="#try-on" className="button button-primary">Open the fitting room <span aria-hidden="true">↗</span></a>
            <a href="#how-it-works" className="text-link">How it works <span aria-hidden="true">↓</span></a>
          </div>
          <figure className="hero-visual">
            <img src={coupleEditorial} alt="A couple wearing a jade kurti and a charcoal panjabi" width="1440" height="1080" fetchPriority="high" />
          </figure>
        </section>

        {workspaceId ? <TryOnForm key={workspaceId} workspaceId={workspaceId} /> : (
          <section className="studio" id="try-on" aria-labelledby="try-on-title">
            <div className="site-width">
              <div className="gated-studio">
                <div><h2 id="try-on-title">The fitting room</h2><p>Sign in to upload your photos and create a try-on preview.</p></div>
                <a href="#sign-in" className="button button-primary">Sign in to try it on ↗</a>
              </div>
              <TryFitSample />
              <GarmentRack />
            </div>
          </section>
        )}

        <section className="how-section site-width" id="how-it-works" aria-labelledby="how-title">
          <h2 id="how-title">How it works</h2>
          <ol className="steps">
            {steps.map((step, index) => (
              <li key={step.title}>
                <span className="step-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </li>
            ))}
          </ol>
        </section>
        <SiteSupport />
      </main>}

      <footer className="site-footer" id="about">
        <div className="site-width footer-inner">
          <a href="#home" className="brand">TryFit<span>BD</span></a>
          <p>An academic virtual try-on prototype for online shoppers in Bangladesh.</p>
          <div className="footer-links">
            <a className="text-link" href="#contact">Contact</a>
            <a className="text-link" href="#home">Back to top <span aria-hidden="true">↑</span></a>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default App
