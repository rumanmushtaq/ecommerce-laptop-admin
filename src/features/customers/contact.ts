/** "+923001234567" → "0300 1234567" (the API stores phones as +92…). Anything else is shown as is. */
export function formatPhone(phone: string): string {
  const m = /^\+92(3\d{2})(\d{7})$/.exec(phone)
  return m ? `0${m[1]} ${m[2]}` : phone
}

/** wa.me wants the number without "+" or leading zeros: +923001234567 → 923001234567. */
export function whatsappUrl(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  const intl = digits.startsWith('0') ? `92${digits.slice(1)}` : digits
  return `https://wa.me/${intl}`
}

/**
 * Search text sent to the API. Phones are stored as +923001234567, so a typed "0300 123" becomes "300123"
 * (matches inside the stored number); anything else is sent as typed.
 */
export function searchTerm(q: string): string {
  const text = q.trim()
  if (!/^[+\d\s()-]+$/.test(text)) return text
  const digits = text.replace(/\D/g, '')
  if (digits.length < 4) return text
  return digits.replace(/^(?:92|0)(?=3)/, '')
}
