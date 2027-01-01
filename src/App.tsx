import { useEffect, useMemo, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { SORTEOS } from './config'
import { reservationStore } from './data/reservationStore'
import type { Reservation, SorteoId } from './types'
import { formatDate, formatNumber, normalizePhone } from './utils'
import './App.css'

function Modal({ open, title, onClose, children }: {
  open: boolean
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  if (!open) return null
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => event.stopPropagation()}>
        <button className="modal-close" type="button" onClick={onClose} aria-label="Cerrar">×</button>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  )
}

function ReservaModal({ sorteo, numero, onClose, onReserved, onConflict }: {
  sorteo: SorteoId
  numero: number
  onClose: () => void
  onReserved: (reservation: Reservation) => void
  onConflict: () => void
}) {
  const [nombre, setNombre] = useState('')
  const [telefono, setTelefono] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    const cleanPhone = normalizePhone(telefono)
    if (!nombre.trim() || !cleanPhone) {
      setError('Completá nombre y teléfono.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const reservation = await reservationStore.reserve({
        sorteo,
        numero,
        nombre: nombre.trim(),
        telefono: cleanPhone,
      })
      onReserved(reservation)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo reservar el número.')
      onConflict()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open title={`Reservar número ${formatNumber(numero)}`} onClose={onClose}>
      <form className="modal-form" onSubmit={handleSubmit}>
        <label>
          Nombre *
          <input value={nombre} onChange={(event) => setNombre(event.target.value)} autoComplete="name" />
        </label>
        <label>
          Teléfono *
          <input
            value={telefono}
            onChange={(event) => setTelefono(normalizePhone(event.target.value))}
            inputMode="tel"
            autoComplete="tel"
            placeholder="Ej: 2235123456"
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="gold-button" type="submit" disabled={saving}>
          {saving ? 'Reservando...' : 'Confirmar reserva'}
        </button>
      </form>
    </Modal>
  )
}

function OrganizerModal({ sorteo, onClose }: { sorteo: SorteoId; onClose: () => void }) {
  const [pin, setPin] = useState('')
  const [unlocked, setUnlocked] = useState(false)
  const [error, setError] = useState('')
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [editPhone, setEditPhone] = useState('')

  async function load() {
    setReservations(await reservationStore.list(sorteo))
  }

  useEffect(() => {
    if (unlocked) void load()
  }, [unlocked, sorteo])

  function unlock(event: React.FormEvent) {
    event.preventDefault()
    const configuredPin =
      sorteo === 'general'
        ? '051220'
        : '051220'
    if (pin === configuredPin) {
      setUnlocked(true)
      setError('')
    } else {
      setError('PIN incorrecto.')
    }
  }

  async function release(numero: number) {
    if (!window.confirm(`¿Liberar el número ${formatNumber(numero)}?`)) return
    await reservationStore.release(sorteo, numero)
    await load()
  }

  function beginEdit(reservation: Reservation) {
    setEditing(reservation.numero)
    setEditName(reservation.nombre)
    setEditPhone(reservation.telefono)
  }

  async function saveEdit(numero: number) {
    const cleanPhone = normalizePhone(editPhone)
    if (!editName.trim() || !cleanPhone) {
      setError('Nombre y teléfono son obligatorios.')
      return
    }
    await reservationStore.update(sorteo, numero, editName.trim(), cleanPhone)
    setEditing(null)
    setError('')
    await load()
  }

  function exportCsv() {
    const rows = [
      ['Numero', 'Nombre', 'Telefono', 'Fecha/Hora'],
      ...reservations.map((item) => [
        formatNumber(item.numero),
        item.nombre,
        item.telefono,
        formatDate(item.reservadoEn),
      ]),
    ]
    const csv = '\uFEFF' + rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `reservas-${sorteo}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const filtered = reservations.filter((item) => {
    const term = search.toLowerCase().trim()
    if (!term) return true
    return (
      formatNumber(item.numero).includes(term) ||
      String(item.numero).includes(term) ||
      item.nombre.toLowerCase().includes(term) ||
      item.telefono.includes(normalizePhone(term))
    )
  })

  return (
    <Modal open title="Modo organizador" onClose={onClose}>
      {!unlocked ? (
        <form className="modal-form" onSubmit={unlock}>
          <label>
            PIN numérico
            <input
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
              inputMode="numeric"
              type="password"
              autoComplete="off"
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <button className="gold-button" type="submit">Ingresar</button>
        </form>
      ) : (
        <div className="organizer">
          <div className="organizer-tools">
            <input
              className="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar número, nombre o teléfono"
            />
            <button className="outline-button" type="button" onClick={exportCsv} disabled={!reservations.length}>
              Exportar CSV
            </button>
          </div>
          {error && <p className="form-error">{error}</p>}
          <div className="reservation-table-wrap">
            <table className="reservation-table">
              <thead>
                <tr>
                  <th>Número</th>
                  <th>Nombre</th>
                  <th>Teléfono</th>
                  <th>Fecha/Hora</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.numero}>
                    <td>{formatNumber(item.numero)}</td>
                    {editing === item.numero ? (
                      <>
                        <td><input value={editName} onChange={(event) => setEditName(event.target.value)} /></td>
                        <td><input value={editPhone} onChange={(event) => setEditPhone(normalizePhone(event.target.value))} inputMode="tel" /></td>
                        <td>{formatDate(item.reservadoEn)}</td>
                        <td className="row-actions">
                          <button type="button" onClick={() => saveEdit(item.numero)}>Guardar</button>
                          <button type="button" onClick={() => setEditing(null)}>Cancelar</button>
                        </td>
                      </>
                    ) : (
                      <>
                        <td>{item.nombre}</td>
                        <td>{item.telefono}</td>
                        <td>{formatDate(item.reservadoEn)}</td>
                        <td className="row-actions">
                          <button type="button" onClick={() => beginEdit(item)}>Editar</button>
                          <button type="button" className="danger" onClick={() => release(item.numero)}>Liberar</button>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
                {!filtered.length && (
                  <tr><td colSpan={5} className="empty-row">No hay reservas para mostrar.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  )
}

function SorteoPage({ sorteo }: { sorteo: SorteoId }) {
  const sorteoId = sorteo
  const config = SORTEOS[sorteoId]
  const visiblePrizes = sorteoId === 'vip' ? SORTEOS.vip.prizes : SORTEOS.general.prizes
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [selectedNumber, setSelectedNumber] = useState<number | null>(null)
  const [organizerOpen, setOrganizerOpen] = useState(false)
  const [browserLocked, setBrowserLocked] = useState(false)

  async function load() {
    const items = await reservationStore.list(sorteoId)
    setReservations(items)
    let saved = localStorage.getItem('mdq-browser-reservations')
    if (!saved) {
      const legacy = localStorage.getItem('mdq-browser-reservation')
      if (legacy) {
        try {
          const legacyReservation = JSON.parse(legacy) as { telefono: string; numero: number; sorteo: SorteoId }
          saved = JSON.stringify([legacyReservation])
          localStorage.setItem('mdq-browser-reservations', saved)
          localStorage.removeItem('mdq-browser-reservation')
        } catch {
          saved = null
        }
      }
    }
    if (!saved) {
      setBrowserLocked(false)
      return
    }
    try {
      const savedReservations = JSON.parse(saved) as Array<{ sorteo: SorteoId }>
      const sorteoReservations = savedReservations.filter((item) => item.sorteo === sorteoId)
      setBrowserLocked(
        sorteoId === 'vip'
          ? sorteoReservations.length >= 2
          : sorteoReservations.length >= 1,
      )
    } catch {
      setBrowserLocked(false)
    }
  }

  useEffect(() => {
    void load()
    const refresh = () => void load()
    const unsubscribe = reservationStore.subscribe(sorteoId, refresh)
    const interval = window.setInterval(refresh, 2000)
    const refreshOnFocus = () => void load()
    const refreshOnVisibility = () => {
      if (document.visibilityState === 'visible') void load()
    }
    window.addEventListener('focus', refreshOnFocus)
    document.addEventListener('visibilitychange', refreshOnVisibility)
    return () => {
      unsubscribe()
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshOnFocus)
      document.removeEventListener('visibilitychange', refreshOnVisibility)
    }
  }, [sorteoId])

  const occupied = useMemo(
    () => new Set(reservations.map((item) => item.numero)),
    [reservations],
  )

  return (
    <main className={`sorteo-page sorteo-${sorteoId}`}>
      <div className="spark spark-one" />
      <div className="spark spark-two" />
      <header className="brand-header">
        <div className="brand-box">
          <span>MDQ</span>
          <strong>IMPORTACIONES</strong>
        </div>
      </header>

      <section className="hero-section">
        <div className="title-ribbon">
          <span className="ribbon-line" />
          <h1>{config.title}</h1>
          <span className="ribbon-line" />
        </div>
        <p className="subtitle">{config.subtitle}</p>
      </section>

      <section className="numbers-section" aria-label="Números disponibles">
        {browserLocked && (
          <p className="browser-reserved-message">
            {sorteoId === 'vip'
              ? 'Ya reservaste los 2 números disponibles para tu teléfono en este sorteo.'
              : 'Ya reservaste un número en este sorteo. No puedes seleccionar otro.'}
          </p>
        )}
        <div className="numbers-grid">
          {Array.from({ length: config.total }, (_, index) => index + 1).map((numero) => {
            const isOccupied = occupied.has(numero)
            return (
              <button
                type="button"
                key={numero}
                className={`number-cell ${isOccupied ? 'occupied' : ''}`}
                onClick={() => !isOccupied && !browserLocked && setSelectedNumber(numero)}
                disabled={isOccupied || browserLocked}
                aria-label={
                  browserLocked
                    ? 'Ya reservaste un número'
                    : isOccupied
                      ? `Número ${formatNumber(numero)}, reservado`
                      : `Reservar número ${formatNumber(numero)}`
                }
              >
                {isOccupied ? <span className="reserved-label">Reservado</span> : formatNumber(numero)}
              </button>
            )
          })}
        </div>
      </section>

      <footer className="prizes-footer">
        <div className="prizes-heading">
          <span />
          <strong>{config.prizeCount}</strong>
          <span />
        </div>
        <div className={`prizes-list ${sorteoId === 'vip' ? 'prizes-vip' : ''}`}>
          {visiblePrizes.map((prize, index) => (
            <div className="prize-card" key={prize}>
              <span className="prize-number">{String(index + 1).padStart(2, '0')}</span>
              <p>{prize}</p>
            </div>
          ))}
        </div>
        {config.extraNote && <p className="extra-note">{config.extraNote}</p>}
      </footer>

      <button className="organizer-trigger" type="button" onClick={() => setOrganizerOpen(true)}>
        Modo organizador
      </button>

      {selectedNumber !== null && (
        <ReservaModal
          sorteo={sorteoId}
          numero={selectedNumber}
          onClose={() => setSelectedNumber(null)}
          onConflict={() => void load()}
          onReserved={(reservation) => {
            const saved = localStorage.getItem('mdq-browser-reservations')
            const savedReservations = saved
              ? JSON.parse(saved) as Array<{ telefono: string; numero: number; sorteo: SorteoId }>
              : []
            if (!savedReservations.some((item) =>
              item.sorteo === reservation.sorteo && item.numero === reservation.numero
            )) {
              savedReservations.push(reservation)
            }
            localStorage.setItem(
              'mdq-browser-reservations',
              JSON.stringify(savedReservations),
            )
            const sorteoReservations = savedReservations.filter((item) => item.sorteo === reservation.sorteo)
            setBrowserLocked(
              reservation.sorteo === 'vip'
                ? sorteoReservations.length >= 2
                : true,
            )
            void load()
          }}
        />
      )}
      {organizerOpen && <OrganizerModal sorteo={sorteoId} onClose={() => setOrganizerOpen(false)} />}
    </main>
  )
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/general" replace />} />
      <Route path="/general" element={<SorteoPage sorteo="general" />} />
      <Route path="/vip" element={<SorteoPage sorteo="vip" />} />
      <Route path="*" element={<Navigate to="/general" replace />} />
    </Routes>
  )
}
