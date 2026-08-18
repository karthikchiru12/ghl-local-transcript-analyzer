const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi
const PHONE_RE = /(?<!\d)(?:\+?1[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}(?!\d)/g

export function redactSensitiveText(value: string): string {
  return value.replace(EMAIL_RE, '[redacted-email]').replace(PHONE_RE, '[redacted-phone]')
}
