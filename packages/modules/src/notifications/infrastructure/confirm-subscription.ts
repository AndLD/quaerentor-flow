/** Confirms a subscription of SNS by the address it gave (the events decided it is SNS's own); a refusal throws, and SNS asks again. */
export async function confirmSubscription(url: string): Promise<void> {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: 'error' })
  if (!response.ok) throw new Error(`The subscription was not confirmed: ${String(response.status)}`)
}
