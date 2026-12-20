import { hc } from 'hono/client'
import type { AppType } from 'api/src/index'

const API_URL = import.meta.env.VITE_API_URL || '/'

export const api = hc<AppType>(API_URL, {
  fetch: (input: RequestInfo | URL, init?: RequestInit) => {
    const token = localStorage.getItem('access_token')
    const headers = new Headers(
      input instanceof Request ? input.headers : init?.headers
    )

    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => {
        headers.set(key, value)
      })
    }

    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }

    return fetch(input, {
      ...init,
      headers,
    })
  },
})