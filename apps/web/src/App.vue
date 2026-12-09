<script setup lang="ts">
import { useRouter } from 'vue-router'
import Toast from 'primevue/toast'
import Button from 'primevue/button'
import Tag from 'primevue/tag'
import { currentUser, isSuperAdmin, logoutUser } from './lib/auth'

const router = useRouter()

function handleLogout() {
  logoutUser()
  router.push({ name: 'login' })
}
</script>

<template>
  <Toast />
  <div class="min-h-screen bg-slate-50 text-slate-800">
    <!-- Navbar tampil hanya jika sudah login -->
    <header v-if="currentUser" class="bg-white border-b border-slate-200 sticky top-0 z-10">
      <div class="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
        <div class="flex items-center gap-6">
          <router-link to="/" class="flex items-center gap-2 font-bold text-slate-800 text-lg">
            <i class="pi pi-wallet text-emerald-600"></i>
            <span>Kas Jurusan TKJ</span>
          </router-link>

          <nav class="flex items-center gap-2">
            <router-link
              to="/"
              class="px-3 py-1.5 rounded-md text-sm font-medium hover:bg-slate-100"
              active-class="bg-emerald-50 text-emerald-700"
            >
              Rekapan Kas
            </router-link>
            <router-link
              v-if="isSuperAdmin"
              to="/users"
              class="px-3 py-1.5 rounded-md text-sm font-medium hover:bg-slate-100"
              active-class="bg-emerald-50 text-emerald-700"
            >
              Kelola User
            </router-link>
          </nav>
        </div>

        <div class="flex items-center gap-3">
          <div class="hidden sm:flex flex-col items-end">
            <span class="text-sm font-medium">{{ currentUser.full_name }}</span>
            <Tag
              :value="currentUser.role.toUpperCase()"
              :severity="currentUser.role === 'super_admin' ? 'warn' : currentUser.role === 'admin' ? 'info' : 'secondary'"
              class="text-[10px] py-0 px-1.5"
            />
          </div>
          <Button icon="pi pi-sign-out" label="Keluar" severity="secondary" text size="small" @click="handleLogout" />
        </div>
      </div>
    </header>

    <main>
      <router-view />
    </main>
  </div>
</template>