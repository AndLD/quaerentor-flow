import '@testing-library/jest-dom'

// jsdom has no layout: the checkbox of Radix watches its size, which nothing changes here
class ResizeObserverStub implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

globalThis.ResizeObserver = ResizeObserverStub
