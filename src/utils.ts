export function normalizePhone(value: string) {
  let digits = value.replace(/\D/g, '')

  if (digits.startsWith('54')) {
    digits = digits.slice(2)
  }
  if (digits.startsWith('9')) {
    digits = digits.slice(1)
  }
  if (digits.startsWith('0')) {
    digits = digits.slice(1)
  }

  return digits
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
