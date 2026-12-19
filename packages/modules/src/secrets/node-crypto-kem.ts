// The key encapsulation of Node.js 24.7's `crypto` (ML-KEM-768, record 0008), which the shared @types/node of Node.js 22 lacks while
// packages/bot stays on Node.js 22. Remove once the types are of Node.js 24.
import type { KeyObject, KeyPairKeyObjectResult } from 'node:crypto'

declare module 'node:crypto' {
  function generateKeyPairSync(type: 'ml-kem-768'): KeyPairKeyObjectResult
  function encapsulate(key: KeyObject): { sharedKey: Buffer; ciphertext: Buffer }
  function decapsulate(key: KeyObject, ciphertext: Uint8Array): Buffer
}
