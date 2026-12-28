/** An address with most of it hidden, to tell a person which account to use without telling the address to whoever holds a link: `a***@e***.com`. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@')
  if (at < 1) return '***'
  const domain = email.slice(at + 1)
  const dot = domain.lastIndexOf('.')
  const host = dot > 0 ? domain.slice(0, dot) : domain
  const end = dot > 0 ? domain.slice(dot) : ''
  return `${email.slice(0, 1)}***@${host.slice(0, 1)}***${end}`
}
