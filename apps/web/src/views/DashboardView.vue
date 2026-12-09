<script setup lang="ts">
import { ref, computed } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Button from 'primevue/button'
import Tag from 'primevue/tag'
import InputText from 'primevue/inputtext'
import { api } from '../lib/api'
import { isAdminOrAbove } from '../lib/auth'
import { formatRupiah, formatDate } from '../lib/format'
import TransactionModal from '../components/TransactionModal.vue'
import ExcelUploadModal from '../components/ExcelUploadModal.vue'

const queryClient = useQueryClient()
const startDate = ref('')
const endDate = ref('')
const searchQuery = ref('')

const showTxModal = ref(false)
const showExcelModal = ref(false)
const selectedEditTx = ref<any | null>(null)

const { data: transactions, isLoading } = useQuery({
  queryKey: ['transactions', startDate, endDate],
  queryFn: async () => {
    const res = await api.api.transactions.$get({
      query: {
        start_date: startDate.value || undefined,
        end_date: endDate.value || undefined,
      },
    })
    if (!res.ok) throw new Error('Gagal memuat data transaksi')
    const json = await res.json() as {data: any []}
    return json.data as any[]
  },
})

const filteredTransactions = computed(() => {
  const list = transactions.value || []
  if (!searchQuery.value.trim()) return list
  const q = searchQuery.value.toLowerCase()
  return list.filter(
    (t) =>
      t.actor_name?.toLowerCase().includes(q) ||
      t.source_or_destination?.toLowerCase().includes(q) ||
      t.recorder?.full_name?.toLowerCase().includes(q)
  )
})

const summary = computed(() => {
  const list = transactions.value || []
  const totalIn = list.filter((t) => t.type === 'IN').reduce((acc, t) => acc + Number(t.amount), 0)
  const totalOut = list.filter((t) => t.type === 'OUT').reduce((acc, t) => acc + Number(t.amount), 0)
  // Karena order DESC, baris pertama adalah transaksi terbaru (saldo akhir terkini)
  const latestBalance = list.length > 0 ? Number(list[0].closing_balance) : 0
  return { totalIn, totalOut, latestBalance }
})

function openAddModal() {
  selectedEditTx.value = null
  showTxModal.value = true
}

function openEditModal(row: any) {
  selectedEditTx.value = row
  showTxModal.value = true
}

function refreshData() {
  queryClient.invalidateQueries({ queryKey: ['transactions'] })
}
</script>

<template>
  <div class="max-w-7xl mx-auto px-4 py-6 flex flex-col gap-6">
    <!-- Kartu Ringkasan Saldo -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <p class="text-sm text-slate-500">Saldo Kas Akhir Saat Ini</p>
        <p class="text-2xl font-bold text-slate-800 mt-1">{{ formatRupiah(summary.latestBalance) }}</p>
      </div>
      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <p class="text-sm text-slate-500">Total Pemasukan (Periode Tampil)</p>
        <p class="text-2xl font-bold text-emerald-600 mt-1">+ {{ formatRupiah(summary.totalIn) }}</p>
      </div>
      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <p class="text-sm text-slate-500">Total Pengeluaran (Periode Tampil)</p>
        <p class="text-2xl font-bold text-rose-600 mt-1">- {{ formatRupiah(summary.totalOut) }}</p>
      </div>
    </div>

    <!-- Baris Filter & Tombol Aksi Admin -->
    <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-end justify-between gap-4">
      <div class="flex flex-wrap items-end gap-3">
        <div>
          <label class="block text-xs font-medium text-slate-500 mb-1">Dari Tanggal</label>
          <InputText v-model="startDate" type="date" size="small" />
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-500 mb-1">Sampai Tanggal</label>
          <InputText v-model="endDate" type="date" size="small" />
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-500 mb-1">Cari Nama / Keperluan</label>
          <InputText v-model="searchQuery" placeholder="Ketik kata kunci..." size="small" />
        </div>
        <Button
          v-if="startDate || endDate || searchQuery"
          label="Reset"
          icon="pi pi-times"
          size="small"
          severity="secondary"
          text
          @click="startDate = ''; endDate = ''; searchQuery = ''"
        />
      </div>

      <!-- Tombol Hanya Muncul untuk Admin & Super Admin -->
      <div v-if="isAdminOrAbove" class="flex flex-wrap gap-2">
        <Button label="Upload Excel" icon="pi pi-file-excel" severity="secondary" outlined size="small" @click="showExcelModal = true" />
        <Button label="Catat Transaksi" icon="pi pi-plus" size="small" @click="openAddModal" />
      </div>
    </div>

    <!-- Tabel Rekapan Mutasi -->
    <div class="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
      <DataTable
        :value="filteredTransactions"
        :loading="isLoading"
        paginator
        :rows="15"
        stripedRows
        responsiveLayout="scroll"
        class="text-sm"
      >
        <template #empty>
          <div class="text-center py-8 text-slate-500">Belum ada catatan transaksi kas jurusan TKJ.</div>
        </template>

        <Column field="transaction_date" header="Tanggal" style="min-width: 120px">
          <template #body="{ data }">{{ formatDate(data.transaction_date) }}</template>
        </Column>

        <Column field="actor_name" header="Penyetor / Pengambil" style="min-width: 150px">
          <template #body="{ data }">
            <span class="font-medium text-slate-800">{{ data.actor_name }}</span>
          </template>
        </Column>

        <Column field="type" header="Jenis" style="min-width: 100px">
          <template #body="{ data }">
            <Tag :value="data.type === 'IN' ? 'MASUK' : 'KELUAR'" :severity="data.type === 'IN' ? 'success' : 'danger'" />
          </template>
        </Column>

        <Column field="source_or_destination" header="Sumber / Keperluan" style="min-width: 200px">
          <template #body="{ data }">
            <div>{{ data.source_or_destination }}</div>
            <div v-if="data.notes" class="text-xs text-slate-400 mt-0.5">{{ data.notes }}</div>
          </template>
        </Column>

        <Column field="opening_balance" header="Saldo Awal" style="min-width: 130px">
          <template #body="{ data }">{{ formatRupiah(data.opening_balance) }}</template>
        </Column>

        <Column field="amount" header="Nominal" style="min-width: 130px">
          <template #body="{ data }">
            <span :class="data.type === 'IN' ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'">
              {{ data.type === 'IN' ? '+' : '-' }} {{ formatRupiah(data.amount) }}
            </span>
          </template>
        </Column>

        <Column field="closing_balance" header="Saldo Akhir" style="min-width: 140px">
          <template #body="{ data }">
            <span class="font-bold text-slate-800">{{ formatRupiah(data.closing_balance) }}</span>
          </template>
        </Column>

        <!-- Kolom Audit Log (Tampil penuh untuk Admin & Super Admin) -->
        <Column v-if="isAdminOrAbove" header="Diinput Oleh" style="min-width: 150px">
          <template #body="{ data }">
            <div class="text-xs text-slate-600">
              <i class="pi pi-user text-[10px] mr-1"></i>{{ data.recorder?.full_name || '-' }}
            </div>
            <div v-if="data.updater" class="text-[11px] text-amber-600 mt-0.5">
              Diedit: {{ data.updater.full_name }}
            </div>
          </template>
        </Column>

        <!-- Kolom Edit (Khusus Admin & Super Admin) -->
        <Column v-if="isAdminOrAbove" header="Aksi" style="width: 80px">
          <template #body="{ data }">
            <Button icon="pi pi-pencil" text rounded size="small" severity="secondary" @click="openEditModal(data)" />
          </template>
        </Column>
      </DataTable>
    </div>

    <TransactionModal v-model:visible="showTxModal" :editData="selectedEditTx" @saved="refreshData" />
    <ExcelUploadModal v-model:visible="showExcelModal" @saved="refreshData" />
  </div>
</template>