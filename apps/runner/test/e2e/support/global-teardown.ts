export default async function teardown(): Promise<void> {
  await globalThis.postgres?.stop()
  await globalThis.redis?.stop()
}
