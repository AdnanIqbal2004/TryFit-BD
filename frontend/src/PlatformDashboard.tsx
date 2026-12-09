import { useEffect, useState } from 'react'
import { api } from './merchantApi'

type AccountKind = 'customer' | 'merchant' | 'unassigned'

type Overview = {
  owner: { full_name: string; email: string; last_signed_in_at: string | null; sign_in_count: number }
  counts: {
    total: number
    customers: number
    merchants: number
    unverified: number
    merchant_workspaces: number
    stores: number
    tryon_requests: number
  }
  accounts: {
    id: string
    full_name: string
    email: string
    kind: 'customer' | 'merchant' | 'unassigned'
    verified: boolean
    created_at: string
    last_signed_in_at: string | null
    sign_in_count: number
  }[]
  page: number
  page_size: number
}

const accountLabels = { customer: 'Customer', merchant: 'Merchant', unassigned: 'Unassigned' }
const countFormatter = new Intl.NumberFormat()
const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const signInFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export default function PlatformDashboard() {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [page, setPage] = useState(1)
  const [kind, setKind] = useState<AccountKind>('customer')
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const request = new AbortController()
    api<Overview>(`/api/platform/overview?page=${page}&kind=${kind}`, { signal: request.signal })
      .then(data => {
        if (request.signal.aborted) return
        setOverview(data)
        setLoading(false)
      })
      .catch(cause => {
        if (request.signal.aborted) return
        setOverview(null)
        setError(cause instanceof Error ? cause.message : 'Could not load the dashboard.')
        setLoading(false)
      })
    return () => request.abort()
  }, [page, refresh, kind])

  function loadPage(nextPage: number) {
    setError('')
    setLoading(true)
    if (nextPage === page) setRefresh(value => value + 1)
    else setPage(nextPage)
  }

  const counts = overview?.counts
  const accountGroups: { kind: AccountKind; label: string; count: number }[] = counts ? [
    { kind: 'customer', label: 'Customers', count: counts.customers },
    { kind: 'merchant', label: 'Merchants', count: counts.merchants },
    { kind: 'unassigned', label: 'Unassigned', count: counts.total - counts.customers - counts.merchants },
  ] : []
  const selectedCount = accountGroups.find(group => group.kind === kind)?.count ?? 0
  const nameHeading = kind === 'unassigned' ? 'Full name' : `${accountLabels[kind]} name`
  const metrics = counts ? [
    { label: 'Total accounts', value: counts.total },
    { label: 'Customer accounts', value: counts.customers },
    { label: 'Merchant accounts', value: counts.merchants },
    { label: 'Unverified emails', value: counts.unverified },
  ] : []

  return (
    <main className="site-width merchant-workspace platform-dashboard">
      <div className="workspace-heading">
        <div>
          <h1>Owner dashboard</h1>
          <p>See sign-ups and activity across TryFit BD.</p>
        </div>
        <button className="button button-outline" type="button" disabled={loading} onClick={() => loadPage(page)}>Refresh</button>
      </div>
      {loading && <p className="notice" role="status">Loading platform activity…</p>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {overview && counts && <>
        <section className="merchant-card dashboard-panel" aria-labelledby="owner-profile">
          <h2 id="owner-profile">Platform admin</h2>
          <p><strong>{overview.owner.full_name}</strong> · {overview.owner.email}</p>
          <p className="platform-report-note">
            Last sign-in {overview.owner.last_signed_in_at
              ? <time dateTime={overview.owner.last_signed_in_at}>{signInFormatter.format(new Date(overview.owner.last_signed_in_at))}</time>
              : 'unrecorded'} · {countFormatter.format(overview.owner.sign_in_count)} recorded sign-ins
          </p>
        </section>
        <div className="workspace-metrics platform-metrics">
          {metrics.map(metric => <div className="merchant-card" key={metric.label}>
            <strong>{countFormatter.format(metric.value)}</strong><p>{metric.label}</p>
          </div>)}
        </div>
        <dl className="platform-activity">
          <div><dt>Merchant workspaces</dt><dd>{countFormatter.format(counts.merchant_workspaces)}</dd></div>
          <div><dt>Registered stores</dt><dd>{countFormatter.format(counts.stores)}</dd></div>
          <div><dt>Try-on requests</dt><dd>{countFormatter.format(counts.tryon_requests)}</dd></div>
        </dl>
        <section className="merchant-card dashboard-panel" aria-labelledby="platform-accounts">
          <div className="panel-heading platform-accounts-heading">
            <h2 id="platform-accounts">Customer and merchant accounts</h2>
            <a className="button button-outline" href="/api/platform/accounts.xlsx" download>Download Excel</a>
          </div>
          <p className="platform-report-note">Sign-in activity is recorded from the date this report was enabled.</p>
          <div className="workspace-nav" role="group" aria-label="Account type">
            {accountGroups.filter(group => group.kind !== 'unassigned' || group.count > 0).map(group => (
              <button key={group.kind} type="button" aria-pressed={kind === group.kind} onClick={() => {
                if (group.kind === kind) return
                setLoading(true)
                setPage(1)
                setKind(group.kind)
              }}>{group.label} ({countFormatter.format(group.count)})</button>
            ))}
          </div>
          {loading ? null : selectedCount === 0 ? <p>No accounts of this type yet.</p> : <>
            <div className="platform-table">
              <table aria-labelledby="platform-accounts">
                <thead><tr><th scope="col">{nameHeading}</th><th scope="col">Email address</th><th scope="col">Account type</th><th scope="col">Email status</th><th scope="col">Joined</th><th scope="col">Last sign-in</th><th scope="col">Sign-ins</th></tr></thead>
                <tbody>{overview.accounts.map(account => (
                  <tr key={account.id}>
                    <th scope="row" className="platform-account-name">{account.full_name}</th>
                    <td className="platform-account-email">{account.email}</td>
                    <td>{accountLabels[account.kind]}</td>
                    <td><span className={`job-status ${account.verified ? 'job-done' : ''}`}>{account.verified ? 'Verified' : 'Unverified'}</span></td>
                    <td><time dateTime={account.created_at}>{dateFormatter.format(new Date(account.created_at))}</time></td>
                    <td>{account.last_signed_in_at
                      ? <time dateTime={account.last_signed_in_at}>{signInFormatter.format(new Date(account.last_signed_in_at))}</time>
                      : 'No sign-in recorded'}</td>
                    <td>{countFormatter.format(account.sign_in_count)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <nav className="platform-pagination" aria-label="Account pages">
              <button className="button button-outline" type="button" disabled={loading || overview.page === 1} onClick={() => loadPage(overview.page - 1)}>Previous</button>
              <span>Page {overview.page}</span>
              <button className="button button-outline" type="button" disabled={loading || overview.page * overview.page_size >= selectedCount} onClick={() => loadPage(overview.page + 1)}>Next</button>
            </nav>
          </>}
        </section>
      </>}
    </main>
  )
}
