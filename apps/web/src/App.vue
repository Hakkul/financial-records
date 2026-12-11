<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { currentUser, isSuperAdmin, logoutUser } from './lib/auth'

const route = useRoute()
const router = useRouter()

const isLoginPage = computed(() => route.path === '/login')

const displayName = computed(() => {
  if (!currentUser.value) return ''
  return currentUser.value.full_name || currentUser.value.email?.split('@')[0] || 'User'
})

const roleLabel = computed(() => {
  const role = currentUser.value?.role || 'client'
  return role.replace('_', ' ').toUpperCase()
})

function handleLogout() {
  logoutUser()
  router.push('/login')
}
</script>

<template>
  <div class="min-h-screen w-full overflow-x-hidden flex flex-col bg-slate-50 text-slate-800">
    <!-- Top Navbar (sembunyikan di halaman login) -->
    <header
      v-if="!isLoginPage && currentUser"
      class="bg-white border-b border-slate-200 sticky top-0 z-30 w-full"
    >
      <div class="w-full px-3 sm:px-6 lg:px-10 min-h-16 py-2 flex flex-wrap items-center justify-between gap-2">
        <!-- Logo & Menu Navigasi -->
        <div class="flex items-center gap-3 sm:gap-6 min-w-0">
          <router-link to="/" class="flex items-center gap-2 text-slate-900 font-bold text-base sm:text-lg shrink-0">
            <span class="p-1.5 sm:p-2 rounded-xl bg-emerald-600 text-white shadow-2xs">
              <svg class="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
              </svg>
            </span>
            <span class="truncate">Kas TKJ</span>
          </router-link>

          <nav class="flex items-center gap-1 sm:gap-1.5">
            <router-link
              to="/"
              class="px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition"
              :class="
                route.path === '/'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              "
            >
              Rekapan Kas
            </router-link>

            <router-link
              v-if="isSuperAdmin"
              to="/users"
              class="px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition"
              :class="
                route.path === '/users'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              "
            >
              Kelola User
            </router-link>
          </nav>
        </div>

        <!-- Info Akun & Tombol Keluar -->
        <div class="flex items-center gap-2 sm:gap-4 shrink-0">
          <div class="text-right hidden sm:block">
            <div class="text-sm font-semibold text-slate-800 leading-tight">{{ displayName }}</div>
            <span
              class="inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-bold tracking-wider"
              :class="
                currentUser.role === 'super_admin'
                  ? 'bg-amber-100 text-amber-800'
                  : currentUser.role === 'admin'
                    ? 'bg-sky-100 text-sky-800'
                    : 'bg-slate-100 text-slate-700'
              "
            >
              {{ roleLabel }}
            </span>
          </div>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-medium text-slate-600 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
            @click="handleLogout"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
            <span>Keluar</span>
          </button>
        </div>
      </div>
    </header>

    <!-- Konten Halaman -->
    <main class="flex-1 w-full min-w-0">
      <router-view />
    </main>
  </div>
</template>