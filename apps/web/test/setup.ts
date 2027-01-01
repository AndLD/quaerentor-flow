import '@testing-library/jest-dom'
import { configure } from '@testing-library/react'

// The ceilings of a machine that is busy with other runs (I-250): a query that waits for a page (`findBy`, `waitFor`) gives up after 1 s by default, and jsdom
// renders a page of the admin area in as much time when the machine has little to give. A ceiling is no wait: a query that can be answered is answered at once.
configure({ asyncUtilTimeout: 10_000 })

// jsdom has no layout: the checkbox of Radix watches its size, which nothing changes here
class ResizeObserverStub implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

globalThis.ResizeObserver = ResizeObserverStub

// The live connection of the notifications has no server here
jest.mock('socket.io-client', () => jest.requireActual<object>('./support/live-stub'))
