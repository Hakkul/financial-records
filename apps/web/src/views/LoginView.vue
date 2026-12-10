<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../lib/api'
import { fetchCurrentUser, setSession } from '../lib/auth'

const router = useRouter()

const email = ref('')
const password = ref('')
const loading = ref(false)
const errorMsg = ref('')

async function handleLogin() {
  if (!email.value || !password.value) return
  loading.value = true
  errorMsg.value = ''

  try {
    const res = await api.api.auth.login.$post({
      json: {
        email: email.value.trim(),
        password: password.value,
      },
    })

   const data = (await res.json()) as any
    if (!res.ok) {
      throw new Error(data?.error || 'Email atau password salah')
    }

    const token =
      data?.access_token ||
      data?.token ||
      data?.session?.access_token ||
      data?.data?.access_token

    if (!token) {
      throw new Error('Token sesi tidak ditemukan pada respons login')
    }

    setSession(token)
    await fetchCurrentUser()
    router.push('/')
  } catch (err: any) {
    errorMsg.value = err.message || 'Gagal masuk ke sistem'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="min-h-screen flex items-center justify-center bg-slate-100 px-4 py-12">
    <div class="w-full max-w-md bg-white rounded-2xl shadow-lg border border-slate-200/80 p-8 space-y-6">
      <!-- Header Brand -->
      <div class="text-center space-y-2">
        <div class="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-emerald-600 text-white shadow-sm">
          <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
          </svg>
        </div>
        <h1 class="text-2xl font-bold text-slate-900">Kas Jurusan TKJ</h1>
        <p class="text-sm text-slate-500">
          Masuk untuk melihat atau mengelola rekapan keuangan kas
        </p>
      </div>

      <!-- Alert Error -->
      <div
        v-if="errorMsg"
        class="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm text-center"
      >
        {{ errorMsg }}
      </div>

      <!-- Form Login -->
      <form class="space-y-4" @submit.prevent="handleLogin">
        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-semibold text-slate-700">Email</label>
          <input
            v-model="email"
            type="email"
            required
            placeholder="nama@sekolah.sch.id"
            class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
          />
        </div>

        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-semibold text-slate-700">Password</label>
          <input
            v-model="password"
            type="password"
            required
            placeholder="••••••••"
            class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
          />
        </div>

        <button
          type="submit"
          :disabled="loading"
          class="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 shadow-sm transition cursor-pointer mt-2"
        >
          {{ loading ? 'Memproses...' : 'Masuk' }}
        </button>
      </form>
    </div>
  </div>
</template>