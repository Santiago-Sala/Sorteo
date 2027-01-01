import type { Reservation, SorteoId } from '../types'
import { normalizePhone } from '../utils'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export interface ReservationStore {
  list(sorteo: SorteoId): Promise<Reservation[]>
  reserve(reservation: Omit<Reservation, 'reservadoEn'>): Promise<Reservation>
  update(sorteo: SorteoId, numero: number, nombre: string, telefono: string): Promise<void>
  release(sorteo: SorteoId, numero: number): Promise<void>
  subscribe(sorteo: SorteoId, callback: () => void): () => void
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
  subscribe(_sorteo: SorteoId, callback: () => void) {
    window.addEventListener('mdq-reservations-changed', callback)
    return () => window.removeEventListener('mdq-reservations-changed', callback)
  }

  async list(sorteo: SorteoId) {
    return readLocal()
      .filter((item) => item.sorteo === sorteo)
      .map((item) => ({ ...item, telefono: normalizePhone(item.telefono) }))
  }

  async reserve(input: Omit<Reservation, 'reservadoEn'>) {
    const reservations = readLocal()
    const telefono = normalizePhone(input.telefono)
    const samePhoneReservations = reservations.filter((item) =>
      item.sorteo === input.sorteo &&
      normalizePhone(item.telefono) === telefono
    )
    const reservationLimit = input.sorteo === 'vip' ? 2 : 1
    if (samePhoneReservations.length >= reservationLimit) {
      throw new Error(
        input.sorteo === 'vip'
          ? 'Este teléfono ya alcanzó el máximo de 2 reservas en el sorteo VIP.'
          : 'Este teléfono ya tiene un número reservado en el sorteo general.',
      )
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
    const samePhoneCount = reservations.filter((item) =>
      item.sorteo === sorteo &&
      !(item.sorteo === sorteo && item.numero === numero) &&
      normalizePhone(item.telefono) === cleanPhone
    ).length
    const reservationLimit = sorteo === 'vip' ? 2 : 1
    if (samePhoneCount >= reservationLimit) {
      throw new Error(
        sorteo === 'vip'
          ? 'Ese teléfono ya alcanzó el máximo de 2 reservas en el sorteo VIP.'
          : 'Ese teléfono ya tiene un número reservado.',
      )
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
  private client: SupabaseClient

  constructor(url: string, anonKey: string) {
    this.url = url
    this.anonKey = anonKey
    this.client = createClient(url, anonKey)
  }

  subscribe(sorteo: SorteoId, callback: () => void) {
    const channel = this.client
      .channel(`reservas-${sorteo}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'reservas',
          filter: `sorteo=eq.${sorteo}`,
        },
        callback,
      )
      .subscribe()

    return () => {
      void this.client.removeChannel(channel)
    }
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
    const response = await this.request('rpc/reservar_sorteo', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_sorteo: input.sorteo,
        p_numero: input.numero,
        p_nombre: input.nombre,
        p_telefono: telefono,
      }),
    })
    const result = await response.json() as {
      status: 'reservado' | 'numero_reservado' | 'telefono_reservado' | 'limite_reservas'
      numero?: number
      reservado_en?: string
    }

    if (result.status === 'numero_reservado') {
      throw new Error(`El número ${result.numero ?? input.numero} acaba de ser reservado por otra persona.`)
    }
    if (result.status === 'telefono_reservado') {
      throw new Error(`Este teléfono ya tiene reservado el número ${result.numero ?? ''}.`)
    }
    if (result.status === 'limite_reservas') {
      throw new Error('Este teléfono ya alcanzó el máximo de 2 reservas en el sorteo VIP.')
    }
    if (result.status !== 'reservado') {
      throw new Error('Los datos de la reserva no son válidos.')
    }

    return {
      ...input,
      telefono,
      reservadoEn: result.reservado_en ?? new Date().toISOString(),
      numero: result.numero ?? input.numero,
    }
  }

  async update(sorteo: SorteoId, numero: number, nombre: string, telefono: string) {
    const cleanPhone = normalizePhone(telefono)
    const existingResponse = await this.request(
      `reservas?select=sorteo,numero,telefono_normalizado&telefono_normalizado=eq.${encodeURIComponent(cleanPhone)}&sorteo=eq.${sorteo}`
    )
    const existing = await existingResponse.json() as Array<{sorteo: SorteoId; numero: number}>
    const otherReservations = existing.filter((item) => !(item.sorteo === sorteo && item.numero === numero))
    const reservationLimit = sorteo === 'vip' ? 2 : 1
    if (otherReservations.length >= reservationLimit) {
      throw new Error(
        sorteo === 'vip'
          ? 'Ese teléfono ya alcanzó el máximo de 2 reservas en el sorteo VIP.'
          : 'Ese teléfono ya tiene un número reservado.',
      )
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
