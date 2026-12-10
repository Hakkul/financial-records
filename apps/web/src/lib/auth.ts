import { ref, computed } from 'vue'
import { api } from './api'

export type UserProfile = {
  id: string
  email: string
  full_name: string
  role: 'super_admin' | 'admin' | 'client'
}

export const currentUser = ref<UserProfile | null>(null)
export const isAuthReady = ref(false)

export const isSuperAdmin = computed(() => currentUser.value?.role === 'super_admin')
export const isAdminOrAbove = computed(
  () => currentUser.value?.role === 'admin' || currentUser.value?.role === 'super_admin'

)

export function setSession(token: string) {
  localStorage.setItem('access_token', token)
}

export async function fetchCurrentUser() {
  const token = localStorage.getItem('access_token')
  if (!token) {
    currentUser.value = null
    isAuthReady.value = true
    return
  }

  try {
    const res = await api.api.auth.me.$get({})
    if (res.ok) {
      const data = (await res.json()) as { user: UserProfile }
      currentUser.value = data.user
    } else {
      localStorage.removeItem('access_token')
      currentUser.value = null
    }
  } catch {
    currentUser.value = null
  } finally {
    isAuthReady.value = true
  }
}

export function logoutUser() {
  localStorage.removeItem('access_token')
  currentUser.value = null
}