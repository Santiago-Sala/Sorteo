import type { SorteoId } from './types'

export interface SorteoConfig {
  id: SorteoId
  label: string
  title: string
  subtitle: string
  total: number
  prizeCount: string
  prizes: string[]
  extraNote?: string
  pinEnvName: 'VITE_GENERAL_PIN' | 'VITE_VIP_PIN'
}

export const SORTEOS: Record<SorteoId, SorteoConfig> = {
  general: {
    id: 'general',
    label: 'Sorteo General',
    title: 'CIERRE DE AÑO 2026',
    subtitle: 'Gracias por ser parte de este año increíble.',
    total: 300,
    prizeCount: '9 PREMIOS',
    prizes: [
      '1º Orden de compra $50.000 para usar en nuestro catálogo',
      '2º 2 productos a elección',
      '3º 3 descuentos del 50% en tu próxima compra',
      '4º 3 descuentos especiales de $8.000 en tu compra',
    ],
    pinEnvName: 'VITE_GENERAL_PIN',
  },
  vip: {
    id: 'vip',
    label: 'Clientes especiales',
    title: 'Por haber estado más en el año',
    subtitle: 'Gracias por todo.',
    total: 100,
    prizeCount: '8 PREMIOS',
    prizes: [
      '1º 2 productos a elección',
      '2º 3 descuentos del 50% en tu próxima compra',
      '3º 3 descuentos especiales de $8.000 en tu compra',
    ],
    extraNote: 'Un premio por cabeza entre los dos sorteos.',
    pinEnvName: 'VITE_VIP_PIN',
  },
}
