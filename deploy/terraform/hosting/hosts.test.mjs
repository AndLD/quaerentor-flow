import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

// A mocked provider cannot see the order of two calls, and Oracle refuses a second address on a VM
test('the reserved address waits until the temporary one is gone', async () => {
  const hosts = await readFile(new URL('hosts.tf', import.meta.url), 'utf8')
  const [, edge] = hosts.split('resource "oci_core_public_ip" "edge" {')
  assert.match(edge.split('\n}\n')[0], /depends_on = \[oci_core_public_ip\.temporary\]/)
})
