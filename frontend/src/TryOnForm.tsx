import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { api } from './merchantApi'
import { TryFitMirror, TryFitSample } from './TryFitMirror'
import GarmentRack from './GarmentRack'
import type { CatalogGarment } from './GarmentRack'
import { defaultUploadLimits, readinessError, usePhotoReadiness } from './photoReadiness'
import type { UploadLimits } from './photoReadiness'
import photoExample from './assets/mirror-original.webp'

type Job = {
  job_id: string
  status: 'waiting' | 'processing' | 'done' | 'failed'
  error_message: string | null
}

type UploadFieldProps = {
  id: string
  title: string
  file: File | null
  readiness: ReturnType<typeof usePhotoReadiness>
  issue: string
  limits: UploadLimits
  disabled: boolean
  onFile: (file: File) => void
}

function UploadField({ id, title, file, readiness, issue, limits, disabled, onFile }: UploadFieldProps) {
  const previewUrl = readiness?.previewUrl
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (file) onFile(file)
    event.target.value = ''
  }

  return (
    <div className="upload-card">
      <h3>{title}</h3>
      <label className="upload-area" htmlFor={id}>
        <input id={id} type="file" className="visually-hidden" accept="image/jpeg,image/png,.jpg,.jpeg,.png" disabled={disabled} aria-label={title} onChange={handleChange} />
        {previewUrl
          ? <img src={previewUrl} alt={title + ' preview'} />
          : <span className="upload-symbol" aria-hidden="true">↑</span>}
        <span className="upload-action">{file ? 'Change photo' : 'Choose a photo'}</span>
      </label>
      <p className="upload-caption" title={file?.name}>{file ? file.name : `JPG or PNG · up to ${limits.max_bytes / (1024 * 1024)} MB`}</p>
      <p className={`photo-readiness${issue ? ' photo-readiness-error' : ''}`} role="status">
        {file && (issue || (readiness?.format
          ? `Ready · ${readiness.format} · ${readiness.width} × ${readiness.height} px`
          : 'Checking image…'))}
      </p>
    </div>
  )
}

async function responseError(response: Response): Promise<string> {
  try {
    const body = await response.json()
    return typeof body.detail === 'string' ? body.detail : 'The request could not be completed.'
  } catch {
    return 'Could not reach the try-on service.'
  }
}

export default function TryOnForm({ workspaceId, onJobChange }: { workspaceId: string; onJobChange?: () => void }) {
  const [person, setPerson] = useState<File | null>(null)
  const [garment, setGarment] = useState<File | null>(null)
  const [catalogSelection, setCatalogSelection] = useState('')
  const [loadingGarment, setLoadingGarment] = useState('')
  const [catalogError, setCatalogError] = useState('')
  const catalogRequest = useRef<AbortController | null>(null)
  const [limits, setLimits] = useState(defaultUploadLimits)
  const personReadiness = usePhotoReadiness(person, limits.max_bytes)
  const garmentReadiness = usePhotoReadiness(garment, limits.max_bytes)
  const personIssue = readinessError(person, personReadiness, limits)
  const garmentIssue = readinessError(garment, garmentReadiness, limits)
  const [consent, setConsent] = useState(false)
  const [job, setJob] = useState<Job | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [resultImage, setResultImage] = useState<{ jobId: string; url: string; originalUrl?: string } | null>(null)
  const [submittedPerson, setSubmittedPerson] = useState<{ jobId: string; file: File } | null>(null)
  const [modelConfigured, setModelConfigured] = useState<boolean | null>(null)
  const jobId = job?.job_id
  const activeJob = job?.status === 'waiting' || job?.status === 'processing'
  const waiting = busy || (activeJob && !error)
  const canSubmit = Boolean(personReadiness?.format && garmentReadiness?.format && !personIssue && !garmentIssue
    && consent && !waiting && !loadingGarment && modelConfigured !== false)

  useEffect(() => {
    const request = new AbortController()
    api<{ model_configured?: boolean; model_available: boolean; upload_limits?: UploadLimits }>('/api/health', { signal: request.signal })
      .then(health => {
        if (request.signal.aborted) return
        setModelConfigured(health.model_configured ?? health.model_available)
        if (health.upload_limits) setLimits(health.upload_limits)
      })
      .catch(() => {})
    return () => {
      request.abort()
      catalogRequest.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (!jobId || !activeJob) return
    const request = new AbortController()
    let timer: number | undefined

    const poll = async () => {
      try {
        const response = await fetch('/api/jobs/' + encodeURIComponent(jobId), { cache: 'no-store', signal: request.signal, headers: { 'X-Organization-Id': workspaceId } })
        if (!response.ok) throw new Error(await responseError(response))
        const next: Job = await response.json()
        if (request.signal.aborted) return
        setError('')
        setJob(next)
        if (next.status === 'waiting' || next.status === 'processing') {
          timer = window.setTimeout(() => { void poll() }, 1200)
        } else {
          onJobChange?.()
        }
      } catch (cause) {
        if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not read job status.')
      }
    }

    void poll()
    return () => {
      request.abort()
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [jobId, activeJob, workspaceId, onJobChange])

  useEffect(() => {
    if (job?.status !== 'done') return
    const request = new AbortController()
    let url: string | undefined
    let originalUrl: string | undefined
    const loadImage = async () => {
      try {
        const response = await fetch('/api/jobs/' + encodeURIComponent(job.job_id) + '/result', {
          cache: 'no-store', signal: request.signal, headers: { 'X-Organization-Id': workspaceId },
        })
        if (!response.ok) throw new Error(await responseError(response))
        const blob = await response.blob()
        if (request.signal.aborted) return
        url = URL.createObjectURL(blob)
        if (submittedPerson?.jobId === job.job_id) originalUrl = URL.createObjectURL(submittedPerson.file)
        setResultImage({ url, originalUrl, jobId: job.job_id })
      } catch (cause) {
        if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load the preview.')
      }
    }
    void loadImage()
    return () => {
      request.abort()
      if (url) URL.revokeObjectURL(url)
      if (originalUrl) URL.revokeObjectURL(originalUrl)
    }
  }, [job, workspaceId, submittedPerson])

  async function removeJob() {
    if (!jobId) return

    const response = await fetch('/api/jobs/' + encodeURIComponent(jobId), { method: 'DELETE', headers: { 'X-Organization-Id': workspaceId } })
    if (!response.ok && response.status !== 404) throw new Error(await responseError(response))
    setJob(null)
    setSubmittedPerson(null)
    onJobChange?.()
  }

  function selectUploadedGarment(file: File | null) {
    catalogRequest.current?.abort()
    setCatalogSelection('')
    setCatalogError('')
    setLoadingGarment('')
    setGarment(file)
  }

  async function selectCatalogGarment(item: CatalogGarment) {
    catalogRequest.current?.abort()
    const request = new AbortController()
    catalogRequest.current = request
    setLoadingGarment(item.id)
    setCatalogError('')
    try {
      const response = await fetch(item.image, { signal: request.signal })
      if (!response.ok) throw new Error('Could not load this garment. Try selecting it again.')
      const blob = await response.blob()
      if (request.signal.aborted) return
      setGarment(new File([blob], `${item.name}.jpg`, { type: 'image/jpeg' }))
      setCatalogSelection(item.id)
    } catch {
      if (!request.signal.aborted) setCatalogError('Could not load this garment. Try selecting it again.')
    } finally {
      if (!request.signal.aborted) setLoadingGarment('')
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!person || !garment || !canSubmit) return

    setBusy(true)
    setError('')
    try {
      await removeJob()
      const form = new FormData()
      form.set('consent', 'true')
      form.set('category', 'upper')
      form.set('person_image', person)
      form.set('garment_image', garment)
      const response = await fetch('/api/jobs', { method: 'POST', body: form, headers: { 'X-Organization-Id': workspaceId } })
      if (!response.ok) throw new Error(await responseError(response))
      const created: { job_id: string; status: Job['status'] } = await response.json()
      setSubmittedPerson({ jobId: created.job_id, file: person })
      setJob({ job_id: created.job_id, status: created.status, error_message: null })
      onJobChange?.()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start the try-on request.')
    } finally {
      setBusy(false)
    }
  }

  async function deleteImages() {
    setBusy(true)
    setError('')
    try {
      await removeJob()
      setPerson(null)
      selectUploadedGarment(null)
      setConsent(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete the job.')
    } finally {
      setBusy(false)
    }
  }

  const result = job?.status === 'done' && resultImage?.jobId === job.job_id ? resultImage : null
  const message = error || job?.error_message
  const status = job?.status === 'waiting' ? 'Your request is in the queue.'
    : job?.status === 'processing' ? 'Preparing your preview…'
      : job?.status === 'done' ? (result ? 'AI-generated preview ready.' : 'Loading your preview…')
        : 'Try-on generation failed.'

  return (
    <section className="studio" id="try-on" aria-labelledby="try-on-title">
      <div className="site-width">
        <div className="studio-heading">
          <h2 id="try-on-title">The fitting room</h2>
          <p>Upload your photo, then pick a garment from the rack or add your own.</p>
        </div>
        {modelConfigured === false && <p className="runtime-note" role="status">Live try-on is unavailable because CatVTON is not configured on this server. Open the sample below to see the TryFit Mirror.</p>}
        <TryFitSample />
        <GarmentRack onSelect={selectCatalogGarment} selected={catalogSelection} loading={loadingGarment} disabled={waiting} />
        {catalogError && <p className="photo-readiness photo-readiness-error" role="alert">{catalogError}</p>}
        <div className="studio-grid">
          <form className="studio-form" onSubmit={submit}>
            <div className="upload-grid">
              <UploadField id="person-image" title="Your photo" file={person} readiness={personReadiness} issue={personIssue} limits={limits} disabled={waiting} onFile={setPerson} />
              <UploadField id="garment-image" title="Garment image" file={garment} readiness={garmentReadiness} issue={garmentIssue} limits={limits} disabled={waiting} onFile={selectUploadedGarment} />
            </div>
            <details className="photo-guide">
              <summary>What makes a good photo?</summary>
              <div><img src={photoExample} alt="Example of a front-facing person photo" loading="lazy" /><p>Face the camera with your shoulders and upper body visible. Keep your arms relaxed and use even lighting.</p></div>
            </details>
            <label className="consent">
              <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
              <span>I have permission to use these images and consent to temporary processing. Images are excluded from model training.</span>
            </label>
            <div className="studio-actions">
              <button className="button button-primary" type="submit" disabled={!canSubmit}>
                {waiting ? 'Working…' : 'Create preview'} <span aria-hidden="true">↗</span>
              </button>
              {(job || person || garment) && <button className="text-link delete-button" type="button" onClick={deleteImages} disabled={busy}>Delete images &amp; reset</button>}
            </div>
          </form>
          <div className="result-card">
            <div className="result-heading">
              <h3>{result?.originalUrl ? 'The TryFit Mirror' : 'Your preview'}</h3>
              {result && <span>AI-generated</span>}
            </div>
            <div className="result-stage" aria-live="polite">
              {result && !error
                ? result.originalUrl
                  ? <TryFitMirror key={jobId} original={result.originalUrl} result={result.url} />
                  : <img src={result.url} alt="AI-generated virtual try-on preview" />
                : <div className="result-message">
                    <span className="result-symbol" aria-hidden="true">{message ? '!' : '✧'}</span>
                    <strong>{error ? 'Request issue' : job ? status : 'Your result appears here'}</strong>
                    {message && <p>{message}</p>}
                  </div>}
            </div>
            <p className="result-note">AI-generated previews approximate appearance. Check the retailer’s size chart for fit.</p>
          </div>
        </div>
      </div>
    </section>
  )
}
