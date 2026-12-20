import '@testing-library/jest-dom'

// jsdom has no layout: the checkbox of Radix watches its size, which nothing changes here
class ResizeObserverStub implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

globalThis.ResizeObserver = ResizeObserverStub

// The live connection of the notifications has no server here
jest.mock('socket.io-client', () => jest.requireActual<object>('./support/live-stub'))
