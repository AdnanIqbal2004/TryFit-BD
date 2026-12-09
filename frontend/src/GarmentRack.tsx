import { useId, useRef, useState } from 'react'
import dropShoulder from './assets/rack-drop-shoulder.jpg'
import kurti from './assets/rack-kurti.jpg'
import shirt from './assets/rack-shirt.jpg'
import './FittingRoom.css'

const garments = [
  { id: 'drop-shoulder', name: 'Maroon Drop-Shoulder Tee', image: dropShoulder, iconColor: '#dca6b2',
    outline: 'M16 9l4-3h8l4 3 8 5 5 12-9 4-2-5v17H14V25l-2 5-9-4 5-12z M20 6a4 4 0 0 0 8 0 M9 15l5 5 M39 15l-5 5' },
  { id: 'kurti', name: 'Rose Block-print Kurti', image: kurti, iconColor: '#edaaaf',
    outline: 'M17 7h3l4 5 4-5h3l8 5 5 13-6 3-5-10-1 10 6 16H10l6-16-1-10-5 10-6-3 5-13z M17 37l3-3 4 3 4-3 3 3' },
  { id: 'shirt', name: 'Sage Linen Shirt', image: shirt, iconColor: '#acd88c',
    outline: 'M17 7l7-2 7 2 8 5 6 10-8 5-4-6v21H15V21l-4 6-8-5 6-10z M17 7l2 11 5-5 5 5 2-11 M24 13v29 M28 24h4' },
]

export type CatalogGarment = typeof garments[number]

type Props = {
  onSelect?: (garment: CatalogGarment) => void
  selected?: string
  loading?: string
  disabled?: boolean
}

export default function GarmentRack({ onSelect, selected, loading, disabled }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [preview, setPreview] = useState<CatalogGarment | null>(null)
  const titleId = useId()

  function openPreview(garment: CatalogGarment) {
    setPreview(garment)
    dialogRef.current?.showModal()
  }

  return (
    <section className="garment-rack" aria-labelledby="garment-rack-title">
      <div className="garment-rack-heading">
        <h3 id="garment-rack-title">Bangladesh Garment Rack</h3>
        <p>Choose a garment icon to see its photo.</p>
      </div>
      <ul className="garment-rack-grid">
        {garments.map(garment => {
          const isSelected = selected === garment.id
          return (
            <li key={garment.id}>
              <button
                className={isSelected ? 'rack-card rack-card-selected' : 'rack-card'}
                type="button"
                aria-haspopup="dialog"
                onClick={() => openPreview(garment)}
              >
                <span className="rack-icon" style={{ color: garment.iconColor }}>
                  <svg aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
                    <path d={garment.outline} />
                  </svg>
                </span>
                <strong>{garment.name}</strong>
                <span className="rack-card-label">{loading === garment.id ? 'Loading…' : isSelected ? 'Selected' : 'View photo'}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <dialog ref={dialogRef} className="rack-preview" aria-labelledby={titleId} onClose={() => setPreview(null)}>
        <div className="rack-preview-heading">
          <h4 id={titleId}>{preview?.name}</h4>
          <button type="button" className="rack-preview-close" aria-label="Close garment preview" onClick={() => dialogRef.current?.close()}>×</button>
        </div>
        {preview && <>
          <img src={preview.image} alt={preview.name} width="480" height="600" />
          <div className="rack-preview-actions">
            {onSelect ? (
              <button
                type="button"
                className="button button-primary"
                disabled={disabled || selected === preview.id || loading === preview.id}
                onClick={() => { onSelect(preview); dialogRef.current?.close() }}
              >{selected === preview.id ? 'Selected' : loading === preview.id ? 'Loading…' : 'Use this garment'}</button>
            ) : <a href="#sign-in" className="button button-primary" onClick={() => dialogRef.current?.close()}>Sign in to try it on</a>}
          </div>
        </>}
      </dialog>
    </section>
  )
}
