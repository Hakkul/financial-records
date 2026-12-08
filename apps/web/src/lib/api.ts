import { hc } from 'hono/client'
import type { AppType } from 'api/src/index'

export const api = hc<AppType>('/', {
  headers: () => {
    const token = localStorage.getItem('access_token')
    return token ? { Authorization: `Bearer ${token}` } : {}
  },
})