import type { Reservation, SorteoId } from '../types'
import { normalizePhone } from '../utils'

export interface ReservationStore {
  list(sorteo: SorteoId): Promise<Reservation[]>
  reserve(reservation: Omit<Reservation, 'reservadoEn'>): Promise<Reservation>
  update(sorteo: SorteoId, numero: number, nombre: string, telefono: string): Promise<void>
  release(sorteo: SorteoId, numero: number): Promise<void>
}

const STORAGE_KEY = 'mdq-reservations-v1'

function readLocal(): Reservation[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') as Reservation[]
  } catch {
    return []
  }
}

function writeLocal(reservations: Reservation[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(reservations))
  window.dispatchEvent(new CustomEvent('mdq-reservations-changed'))
}

class LocalReservationStore implements ReservationStore {
  async list(sorteo: SorteoId) {
    return readLocal()
      .filter((item) => item.sorteo === sorteo)
      .map((item) => ({ ...item, telefono: normalizePhone(item.telefono) }))
  }

  async reserve(input: Omit<Reservation, 'reservadoEn'>) {
    const reservations = readLocal()
    const telefono = normalizePhone(input.telefono)
    if (reservations.some((item) =>
      item.sorteo === input.sorteo &&
      normalizePhone(item.telefono) === telefono
    )) {
      throw new Error(`Este teléfono ya tiene un número reservado en el sorteo ${input.sorteo}.`)
    }
    if (input.sorteo === 'vip' && !reservations.some((item) =>
      item.sorteo === 'general' &&
      normalizePhone(item.telefono) === telefono
    )) {
      throw new Error('Para participar en VIP primero necesitás tener un número reservado en el sorteo General.')
    }
    if (reservations.some((item) => item.sorteo === input.sorteo && item.numero === input.numero)) {
      throw new Error('Este número acaba de ser reservado.')
    }
    const reservation: Reservation = { ...input, telefono, reservadoEn: new Date().toISOString() }
    writeLocal([...reservations, reservation])
    return reservation
  }

  async update(sorteo: SorteoId, numero: number, nombre: string, telefono: string) {
    const reservations = readLocal()
    const cleanPhone = normalizePhone(telefono)
    if (reservations.some((item) =>
      item.sorteo === sorteo &&
      !(item.sorteo === sorteo && item.numero === numero) &&
      normalizePhone(item.telefono) === cleanPhone
    )) {
      throw new Error('Ese teléfono ya tiene un número reservado.')
    }
    const index = reservations.findIndex((item) => item.sorteo === sorteo && item.numero === numero)
    if (index === -1) throw new Error('Reserva no encontrada.')
    reservations[index] = { ...reservations[index], nombre, telefono }
    writeLocal(reservations)
  }

  async release(sorteo: SorteoId, numero: number) {
    writeLocal(readLocal().filter((item) => !(item.sorteo === sorteo && item.numero === numero)))
  }
}

class SupabaseReservationStore implements ReservationStore {
  private url: string
  private anonKey: string

  constructor(url: string, anonKey: string) {
    this.url = url
    this.anonKey = anonKey
  }

  private async request(path: string, init: RequestInit = {}) {
    const response = await fetch(`${this.url}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: this.anonKey,
        Authorization: `Bearer ${this.anonKey}`,
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    })
    if (!response.ok) {
      const body = await response.text()
      throw new Error(response.status === 409 ? 'Este número o teléfono acaba de ser reservado.' : body || 'Error de persistencia')
    }
    return response
  }

  async list(sorteo: SorteoId) {
    const response = await this.request(`reservas?select=sorteo,numero,nombre,telefono,reservado_en&sorteo=eq.${sorteo}&order=numero.asc`)
    const rows = await response.json() as Array<{sorteo: SorteoId; numero: number; nombre: string; telefono: string; reservado_en: string}>
    return rows.map((row) => ({
      sorteo: row.sorteo,
      numero: row.numero,
      nombre: row.nombre,
      telefono: row.telefono,
      reservadoEn: row.reservado_en,
    }))
  }

  async reserve(input: Omit<Reservation, 'reservadoEn'>) {
    const telefono = normalizePhone(input.telefono)
    if (input.sorteo === 'vip') {
      const generalResponse = await this.request(
        `reservas?select=sorteo,numero&telefono_normalizado=eq.${encodeURIComponent(telefono)}&sorteo=eq.general`,
      )
      const general = await generalResponse.json() as Array<{numero: number}>
      if (!general.length) {
        throw new Error('Para participar en VIP primero necesitás tener un número reservado en el sorteo General.')
      }
    }
    const existingResponse = await this.request(
      `reservas?select=sorteo,numero,telefono_normalizado&telefono_normalizado=eq.${encodeURIComponent(telefono)}&sorteo=eq.${input.sorteo}`,
    )
    const existing = await existingResponse.json() as Array<{sorteo: SorteoId; numero: number}>
    if (existing.length) {
      throw new Error(`Este teléfono ya tiene reservado el número ${existing[0].numero}.`)
    }
    const reservadoEn = new Date().toISOString()
    const response = await this.request('reservas', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        sorteo: input.sorteo,
        numero: input.numero,
        nombre: input.nombre,
        telefono,
        reservado_en: reservadoEn,
      }),
    })
    const [row] = await response.json() as Array<{numero: number}>
    return { ...input, telefono, reservadoEn: reservadoEn, numero: row?.numero ?? input.numero }
  }

  async update(sorteo: SorteoId, numero: number, nombre: string, telefono: string) {
    const cleanPhone = normalizePhone(telefono)
    const existingResponse = await this.request(
      `reservas?select=sorteo,numero,telefono_normalizado&telefono_normalizado=eq.${encodeURIComponent(cleanPhone)}&sorteo=eq.${sorteo}`
    )
    const existing = await existingResponse.json() as Array<{sorteo: SorteoId; numero: number}>
    if (existing.some((item) => !(item.sorteo === sorteo && item.numero === numero))) {
      throw new Error('Ese teléfono ya tiene un número reservado.')
    }
    await this.request(`reservas?sorteo=eq.${sorteo}&numero=eq.${numero}`, {
      method: 'PATCH',
      body: JSON.stringify({ nombre, telefono: cleanPhone }),
    })
  }

  async release(sorteo: SorteoId, numero: number) {
    await this.request(`reservas?sorteo=eq.${sorteo}&numero=eq.${numero}`, { method: 'DELETE' })
  }
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const reservationStore: ReservationStore =
  supabaseUrl && supabaseKey
    ? new SupabaseReservationStore(supabaseUrl.replace(/\/$/, ''), supabaseKey)
    : new LocalReservationStore()
