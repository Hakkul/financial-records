import { hc } from 'hono/client'
import type { AppType } from 'api/src/index'

export const api = hc<AppType>('/', {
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