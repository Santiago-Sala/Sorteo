export function normalizePhone(value: string) {
  return value.replace(/\D/g, '')
}

export function formatNumber(value: number) {
  return String(value).padStart(3, '0')
}

export function formatDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
}
