<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../lib/api'
import { fetchCurrentUser } from '../lib/auth' // atau fungsi refresh user di lib/auth.ts Anda

const router = useRouter()

const email = ref('')
const password = ref('')
const errorMessage = ref('')
const isLoading = ref(false)

async function handleLogin() {
  errorMessage.value = ''
  isLoading.value = true

  try {
    const rawInput = email.value.trim().toLowerCase()
    const resolvedEmail = rawInput.includes('@')
    ? rawInput
    : `${rawInput}@gmail.com`

    const res = await api.api.auth.login.$post({
    json: {
      email: resolvedEmail,
      password: password.value,
    },
})
    const data = (await res.json()) as any
    if (!res.ok) {
      throw new Error(data?.error || 'Email atau password salah')
    }

    if (data?.token || data?.access_token) {
      localStorage.setItem('access_token', data.token || data.access_token)
    }

    await fetchCurrentUser()
    router.push('/')
  } catch (err: any) {
    errorMessage.value = err.message || 'Gagal masuk ke sistem'
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <div class="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-slate-50">
    <!-- SISI KIRI: Form Login (Tampil Pertama di Mobile & Berada di Kiri di Laptop) -->
    <div class="flex items-center justify-center p-6 sm:p-10 lg:p-16">
      <div class="w-full max-w-lg bg-white rounded-3xl shadow-sm border border-slate-200/90 p-8 sm:p-10 space-y-7">
        <!-- Header Form -->
        <div class="text-center lg:text-left space-y-2">
          <div class="inline-flex lg:hidden p-3 rounded-2xl bg-emerald-600 text-white shadow-sm mb-2">
            <svg class="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
            </svg>
          </div>
          <h1 class="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Selamat Datang
          </h1>
          <p class="text-sm sm:text-base text-slate-500">
            Masuk untuk melihat atau mengelola rekapan keuangan kas TKJ
          </p>
        </div>

        <!-- Pesan Error (sesuaikan nama variabel error Anda jika berbeda) -->
        <div
          v-if="errorMessage"
          class="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700 font-medium"
        >
          {{ errorMessage }}
        </div>

        <!-- Form Input (sesuaikan nama handler & v-model Anda jika berbeda) -->
        <form class="space-y-5" @submit.prevent="handleLogin">
        <div class="space-y-2">
        <label class="block text-sm font-semibold text-slate-700">Nama / Username</label>
        <input
          v-model="email"
          type="text"
          required
          autocomplete="username"
          placeholder="Contoh: admintkj"
          class="w-full px-4 py-3 rounded-xl border border-slate-300 text-base text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-600 transition"
        />
      </div>

          <div class="space-y-2">
            <label class="block text-sm font-semibold text-slate-700">Password</label>
            <input
              v-model="password"
              type="password"
              required
              placeholder="••••••••••••"
              class="w-full px-4 py-3 rounded-xl border border-slate-300 text-base text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-600 transition"
            />
          </div>

          <button
            type="submit"
            :disabled="isLoading"
            class="w-full py-3.5 px-5 rounded-xl text-base font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 shadow-sm transition cursor-pointer"
          >
            {{ isLoading ? 'Memproses...' : 'Masuk' }}
          </button>
        </form>
      </div>
    </div>

    <!-- SISI KANAN: Panel Branding & Info (Tampil di Laptop) -->
    <div class="hidden lg:flex flex-col justify-between bg-linear-to-br from-emerald-700 via-emerald-800 to-slate-900 text-white p-12 xl:p-16 relative overflow-hidden">
      <!-- Dekorasi Lingkaran Latar -->
      <div class="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-emerald-500/20 blur-3xl pointer-events-none"></div>
      <div class="absolute -bottom-32 -left-20 w-96 h-96 rounded-full bg-teal-400/10 blur-3xl pointer-events-none"></div>

      <!-- Logo & Nama Jurusan -->
      <div class="relative z-10 flex items-center gap-3.5">
        <div class="p-3 rounded-2xl bg-white/15 backdrop-blur-xs border border-white/20 shadow-lg">
          <svg class="w-7 h-7 text-emerald-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
          </svg>
        </div>
        <div>
          <span class="text-xl font-bold tracking-tight block">Kas TKJ SMK DARUT TAQWA</span>
          <span class="text-xs text-emerald-200/80 font-medium">Teknik Komputer dan Jaringan</span>
        </div>
      </div>

      <!-- Headline Utama -->
      <div class="relative z-10 space-y-6 max-w-lg">
        <h2 class="text-3xl xl:text-4xl font-bold leading-tight tracking-tight">
          Pencatatan Buku Kas Jurusan yang Transparan & Akurat
        </h2>
        <p class="text-emerald-100/85 text-base leading-relaxed">
          Kelola pemasukan, pengeluaran operasional praktikum, mutasi saldo berantai, serta rekapan bulanan maupun tahunan dalam satu sistem terpusat.
        </p>

        <!-- Poin Fitur Singkat -->
        <div class="grid grid-cols-1 gap-3.5 pt-2">
          <div class="flex items-center gap-3 text-sm text-emerald-50">
            <span class="w-6 h-6 rounded-full bg-emerald-500/30 border border-emerald-400/40 flex items-center justify-center text-xs font-bold">✓</span>
            <span>Perhitungan mutasi saldo berantai otomatis</span>
          </div>
          <div class="flex items-center gap-3 text-sm text-emerald-50">
            <span class="w-6 h-6 rounded-full bg-emerald-500/30 border border-emerald-400/40 flex items-center justify-center text-xs font-bold">✓</span>
            <span>Rekapan periode per bulan, rentang bulan, hingga tahunan</span>
          </div>
          <div class="flex items-center gap-3 text-sm text-emerald-50">
            <span class="w-6 h-6 rounded-full bg-emerald-500/30 border border-emerald-400/40 flex items-center justify-center text-xs font-bold">✓</span>
            <span>Import & Export laporan langsung ke format Excel</span>
          </div>
        </div>
      </div>

      <!-- Footer Kanan -->
      <div class="relative z-10 text-xs text-emerald-200/70">
        Sistem Informasi Keuangan Kas Jurusan TKJ
      </div>
    </div>
  </div>
</template>