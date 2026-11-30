import panjabi from './assets/rack-panjabi.jpg'
import kurti from './assets/rack-kurti.jpg'
import shirt from './assets/rack-shirt.jpg'
import './FittingRoom.css'

const garments = [
  { id: 'panjabi', name: 'Indigo Panjabi', image: panjabi },
  { id: 'kurti', name: 'Rose Block-print Kurti', image: kurti },
  { id: 'shirt', name: 'Sage Linen Shirt', image: shirt },
]

export type CatalogGarment = typeof garments[number]

type Props = {
  onSelect?: (garment: CatalogGarment) => void
  selected?: string
  loading?: string
  disabled?: boolean
}

export default function GarmentRack({ onSelect, selected, loading, disabled }: Props) {
  return (
    <section className="garment-rack" aria-labelledby="garment-rack-title">
      <div className="garment-rack-heading">
        <h3 id="garment-rack-title">Bangladesh Garment Rack</h3>
        <p>{onSelect ? 'Choose a sample for your fitting room.' : 'Browse sample garments. Sign in to try one with your photo.'}</p>
      </div>
      <ul className="garment-rack-grid">
        {garments.map(garment => {
          const isSelected = selected === garment.id
          return (
            <li key={garment.id} className={isSelected ? 'rack-card rack-card-selected' : 'rack-card'}>
              <img src={garment.image} alt="" width="480" height="600" loading="lazy" />
              <div className="rack-card-info">
                <strong>{garment.name}</strong>
                {onSelect && <button
                  className="rack-select"
                  type="button"
                  aria-label={`Select ${garment.name}`}
                  aria-pressed={isSelected}
                  disabled={disabled}
                  onClick={() => onSelect(garment)}
                >{loading === garment.id ? 'Loading…' : isSelected ? 'Selected' : 'Select'}</button>}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
