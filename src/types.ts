export type SorteoId = 'general' | 'vip'

export interface Reservation {
  sorteo: SorteoId
  numero: number
  nombre: string
  telefono: string
  reservadoEn: string
}
