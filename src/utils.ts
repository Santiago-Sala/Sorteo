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

  if (digits.startsWith('11') && digits.slice(2, 4) === '15') {
    digits = `${digits.slice(0, 2)}${digits.slice(4)}`
  } else if (digits.slice(3, 5) === '15') {
    digits = `${digits.slice(0, 3)}${digits.slice(5)}`
  } else if (digits.slice(4, 6) === '15') {
    digits = `${digits.slice(0, 4)}${digits.slice(6)}`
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
