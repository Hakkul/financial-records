<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import InputText from 'primevue/inputtext'
import Password from 'primevue/password'
import Button from 'primevue/button'
import { useToast } from 'primevue/usetoast'
import { api } from '../lib/api'
import { fetchCurrentUser } from '../lib/auth'

const router = useRouter()
const toast = useToast()

const email = ref('')
const password = ref('')
const loading = ref(false)

async function handleLogin() {
  loading.value = true
  try {
    const res = await api.api.auth.login.$post({
      json: { email: email.value, password: password.value },
    })
    const data = await res.json()
    if (!res.ok) {
      throw new Error((data as any).error || 'Email atau password salah')
    }

    localStorage.setItem('access_token', (data as any).access_token)
    await fetchCurrentUser()
    router.push({ name: 'dashboard' })
  } catch (err: any) {
    toast.add({ severity: 'error', summary: 'Login Gagal', detail: err.message, life: 3500 })
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="min-h-screen flex items-center justify-center bg-slate-100 p-4">
    <div class="w-full max-w-md bg-white rounded-xl shadow-sm border border-slate-200 p-8">
      <div class="text-center mb-6">
        <div class="inline-flex items-center justify-center w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 mb-3">
          <i class="pi pi-wallet text-xl"></i>
        </div>
        <h1 class="text-xl font-bold text-slate-800">Sistem Kas & Rekapan TKJ</h1>
        <p class="text-sm text-slate-500 mt-1">Masuk menggunakan akun guru atau akun jurusan</p>
      </div>

      <form @submit.prevent="handleLogin" class="flex flex-col gap-4">
        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">Email</label>
          <InputText v-model="email" type="email" placeholder="admintkj@gmail.com" class="w-full" required />
        </div>

        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">Password</label>
          <Password v-model="password" :feedback="false" toggleMask inputClass="w-full" class="w-full" required />
        </div>

        <Button type="submit" label="Masuk" icon="pi pi-sign-in" class="w-full mt-2" :loading="loading" />
      </form>
    </div>
  </div>
</template>