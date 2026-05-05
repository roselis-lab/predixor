// Test setup file
import '@testing-library/jest-dom'

// Mock fetch for API calls
const originalFetch = globalThis.fetch

interface MockResponse {
  ok: boolean
  status: number
  json: () => Promise<unknown>
  text: () => Promise<string>
}

export function mockFetch(responses: Record<string, MockResponse | (() => MockResponse)>) {
  globalThis.fetch = vi.fn((input: RequestInfo | URL) => {
    const urlStr = input.toString()
    for (const [pattern, response] of Object.entries(responses)) {
      if (urlStr.includes(pattern)) {
        const res = typeof response === 'function' ? response() : response
        return Promise.resolve(res)
      }
    }
    return Promise.resolve({
      ok: false,
      status: 404,
      json: () => Promise.resolve({ detail: 'Not found' }),
      text: () => Promise.resolve('Not found'),
    })
  }) as unknown as typeof fetch
}

export function restoreFetch() {
  globalThis.fetch = originalFetch
}

// Reset all mocks after each test
afterEach(() => {
  vi.clearAllMocks()
})
