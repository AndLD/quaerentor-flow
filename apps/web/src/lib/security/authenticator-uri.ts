/** The address that an authenticator app reads from the QR code: whose codes they are, and the secret it makes them of (RFC 6238's defaults). */
export function authenticatorUriOf({
  service,
  email,
  secret
}: {
  readonly service: string
  readonly email: string
  readonly secret: string
}): string {
  const label = `${encodeURIComponent(service)}:${encodeURIComponent(email)}`
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(service)}`
}

/** The secret in groups of four, as a person copies it by hand. */
export const groupedSecret = (secret: string): string => secret.match(/.{1,4}/g)?.join(' ') ?? ''
