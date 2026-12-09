<script setup lang="ts">
import { ref } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Tag from 'primevue/tag'
import { useToast } from 'primevue/usetoast'
import { api } from '../lib/api'

const toast = useToast()
const queryClient = useQueryClient()
const showAddModal = ref(false)
const creating = ref(false)

const roleOptions = [
  { label: 'Admin (Guru TKJ - Bisa Input/Edit)', value: 'admin' },
  { label: 'Client (Siswa/Tamu - Hanya Lihat)', value: 'client' },
  { label: 'Super Admin (Akses Penuh)', value: 'super_admin' },
]

const newUser = ref({
  full_name: '',
  email: '',
  password: '',
  role: 'admin' as 'super_admin' | 'admin' | 'client',
})

const { data: users, isLoading } = useQuery({
  queryKey: ['users'],
  queryFn: async () => {
    const res = await api.api.users.$get()
    if (!res.ok) throw new Error('Gagal memuat daftar user')
    const json = await res.json()
    return json.data as any[]
  },
})

async function handleCreateUser() {
  creating.value = true
  try {
    const res = await api.api.users.$post({ json: newUser.value })
    const data = await res.json()
    if (!res.ok) throw new Error((data as any).error || 'Gagal membuat user')

    toast.add({ severity: 'success', summary: 'Berhasil', detail: 'Akun baru berhasil dibuat', life: 3000 })
    showAddModal.value = false
    newUser.value = { full_name: '', email: '', password: '', role: 'admin' }
    queryClient.invalidateQueries({ queryKey: ['users'] })
  } catch (err: any) {
    toast.add({ severity: 'error', summary: 'Gagal', detail: err.message, life: 3500 })
  } finally {
    creating.value = false
  }
}

async function handleRoleChange(userId: string, role: 'super_admin' | 'admin' | 'client') {
  try {
    const res = await api.api.users[':id'].role.$patch({
      param: { id: userId },
      json: { role },
    })
    if (!res.ok) throw new Error('Gagal mengubah role')
    toast.add({ severity: 'success', summary: 'Diperbarui', detail: 'Role pengguna berhasil diubah', life: 2500 })
    queryClient.invalidateQueries({ queryKey: ['users'] })
  } catch (err: any) {
    toast.add({ severity: 'error', summary: 'Gagal', detail: err.message, life: 3500 })
  }
}
</script>

<template>
  <div class="max-w-5xl mx-auto px-4 py-6 flex flex-col gap-5">
    <div class="flex items-center justify-between">
      <div>
        <h1 class="text-xl font-bold text-slate-800">Kelola Pengguna & Hak Akses</h1>
        <p class="text-sm text-slate-500">Tambah akun guru TKJ (Admin) atau akun pemantau (Client)</p>
      </div>
      <Button label="Tambah Akun Baru" icon="pi pi-user-plus" size="small" @click="showAddModal = true" />
    </div>

    <div class="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
      <DataTable :value="users" :loading="isLoading" stripedRows>
        <Column field="full_name" header="Nama Lengkap" />
        <Column field="email" header="Email" />
        <Column field="role" header="Hak Akses (Role)">
          <template #body="{ data }">
            <Select
              :modelValue="data.role"
              @update:modelValue="handleRoleChange(data.id, $event)"
              :options="roleOptions"
              optionLabel="label"
              optionValue="value"
              class="w-full max-w-xs text-sm"
            />
          </template>
        </Column>
      </DataTable>
    </div>

    <Dialog v-model:visible="showAddModal" header="Buat Akun Pengguna Baru" modal class="w-full max-w-md">
      <form @submit.prevent="handleCreateUser" class="flex flex-col gap-4 pt-2">
        <div>
          <label class="block text-sm font-medium mb-1">Nama Lengkap *</label>
          <InputText v-model="newUser.full_name" placeholder="Contoh: Guru TKJ 2" class="w-full" required />
        </div>
        <div>
          <label class="block text-sm font-medium mb-1">Email *</label>
          <InputText v-model="newUser.email" type="email" placeholder="gurutkj2@gmail.com" class="w-full" required />
        </div>
        <div>
          <label class="block text-sm font-medium mb-1">Password Awal *</label>
          <InputText v-model="newUser.password" type="password" placeholder="Minimal 6 karakter" class="w-full" required />
        </div>
        <div>
          <label class="block text-sm font-medium mb-1">Role *</label>
          <Select v-model="newUser.role" :options="roleOptions" optionLabel="label" optionValue="value" class="w-full" />
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <Button type="button" label="Batal" severity="secondary" text @click="showAddModal = false" />
          <Button type="submit" label="Buat Akun" icon="pi pi-check" :loading="creating" />
        </div>
      </form>
    </Dialog>
  </div>
</template>