// Test setup file
import '@testing-library/jest-dom'

// Mock fetch for API calls
const originalFetch = global.fetch

interface MockResponse {
  ok: boolean
  status: number
  json: () => Promise<unknown>
  text: () => Promise<string>
}

export function mockFetch(responses: Record<string, MockResponse | (() => MockResponse)>) {
  global.fetch = vi.fn((url: string) => {
    const urlStr = url.toString()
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
  })
}

export function restoreFetch() {
  global.fetch = originalFetch
}

// Reset all mocks after each test
afterEach(() => {
  vi.clearAllMocks()
})
