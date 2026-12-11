<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { formatRupiah, formatDate } from '../lib/format'
import type { MappedTransaction } from '../types/transaction'

const props = defineProps<{
  transactions: MappedTransaction[]
  isLoading: boolean
  canEdit: boolean
}>()

const emit = defineEmits<{
  (e: 'edit', row: MappedTransaction): void
}>()

const currentPage = ref(1)
const pageSize = ref(15)
const showPageSizeMenu = ref(false)
const pageSizeOptions = [15, 30, 50, 100]

// Reset ke halaman 1 otomatis saat daftar transaksi berubah (misal karena filter)
watch(
  () => props.transactions.length,
  () => {
    currentPage.value = 1
  }
)

const totalPages = computed(() =>
  Math.max(1, Math.ceil(props.transactions.length / pageSize.value))
)

const paginatedTransactions = computed(() => {
  const safePage = Math.min(currentPage.value, totalPages.value)
  const start = (safePage - 1) * pageSize.value
  return props.transactions.slice(start, start + pageSize.value)
})

function selectPageSize(size: number) {
  pageSize.value = size
  currentPage.value = 1
  showPageSizeMenu.value = false
}
</script>

<template>
  <div class="w-full min-w-0 bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
    <!-- 1. TAMPILAN MOBILE (< 768px) -->
    <div class="md:hidden divide-y divide-slate-200">
      <div v-if="isLoading" class="p-8 text-center text-sm text-slate-400">
        Memuat data rekapan kas...
      </div>

      <div
        v-else-if="paginatedTransactions.length === 0"
        class="p-8 text-center text-sm text-slate-400"
      >
        Belum ada data transaksi kas.
      </div>

      <div
        v-else
        v-for="row in paginatedTransactions"
        :key="'m-' + row.id"
        class="p-4 space-y-2.5 hover:bg-slate-50 transition"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-xs text-slate-500">
            <span class="font-semibold text-slate-700">#{{ row.row_no }}</span>
            <span>•</span>
            <span>{{ formatDate(row.transaction_date) }}</span>
          </div>

          <div class="flex items-center gap-2">
            <span
              class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium"
              :class="
                row.type === 'IN'
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                  : 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20'
              "
            >
              {{ row.type === 'IN' ? 'Pemasukan' : 'Pengeluaran' }}
            </span>

            <button
              v-if="canEdit"
              type="button"
              class="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition cursor-pointer"
              title="Edit Transaksi"
              @click="emit('edit', row)"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
              </svg>
            </button>
          </div>
        </div>

        <div>
          <p class="font-semibold text-slate-800 text-sm leading-snug">
            {{ row.nama_barang }}
          </p>
          <p class="text-xs text-slate-500 mt-0.5">
            {{ formatRupiah(row.harga_satuan) }} × {{ row.jml }} unit
          </p>
        </div>

        <div class="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
          <div>
            <span class="text-slate-400 block">Total Harga</span>
            <span
              class="font-bold text-sm"
              :class="row.type === 'IN' ? 'text-emerald-600' : 'text-rose-600'"
            >
              {{ row.type === 'IN' ? '+' : '-' }} {{ formatRupiah(row.amount) }}
            </span>
          </div>

          <div class="text-right">
            <span class="text-slate-400 block">Saldo</span>
            <span class="font-bold text-slate-800 text-sm">
              {{ formatRupiah(row.saldo) }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- 2. TAMPILAN DESKTOP / LAPTOP (>= 768px) -->
    <div class="hidden md:block w-full overflow-x-auto">
      <table class="w-full text-left border-collapse text-sm">
        <thead>
          <tr class="bg-slate-800 text-white text-xs uppercase tracking-wider">
            <th class="px-4 py-3.5 font-semibold w-14">No</th>
            <th class="px-4 py-3.5 font-semibold whitespace-nowrap">Tanggal</th>
            <th class="px-4 py-3.5 font-semibold min-w-52">Nama Barang</th>
            <th class="px-4 py-3.5 font-semibold text-right whitespace-nowrap">Harga Satuan</th>
            <th class="px-4 py-3.5 font-semibold text-center w-16">Jml</th>
            <th class="px-4 py-3.5 font-semibold text-right whitespace-nowrap">Total Harga</th>
            <th class="px-4 py-3.5 font-semibold text-center w-28">Jenis</th>
            <th class="px-4 py-3.5 font-semibold text-right whitespace-nowrap">Saldo</th>
            <th v-if="canEdit" class="px-4 py-3.5 font-semibold text-center w-20">Aksi</th>
          </tr>
        </thead>

        <tbody class="divide-y divide-slate-200">
          <tr v-if="isLoading">
            <td :colspan="canEdit ? 9 : 8" class="px-4 py-12 text-center text-slate-500">
              Memuat data rekapan kas...
            </td>
          </tr>

          <tr v-else-if="paginatedTransactions.length === 0">
            <td :colspan="canEdit ? 9 : 8" class="px-4 py-12 text-center text-slate-500">
              Belum ada catatan transaksi kas jurusan TKJ.
            </td>
          </tr>

          <tr
            v-else
            v-for="row in paginatedTransactions"
            :key="row.id"
            class="hover:bg-slate-50/90 transition-colors"
          >
            <td class="px-4 py-3 text-slate-500 font-medium">{{ row.row_no }}</td>
            <td class="px-4 py-3 text-slate-700 whitespace-nowrap">
              {{ formatDate(row.transaction_date) }}
            </td>
            <td class="px-4 py-3">
              <div class="font-medium text-slate-800">{{ row.nama_barang }}</div>
              <div v-if="row.notes" class="text-xs text-slate-400 mt-0.5">
                Catatan: {{ row.notes }}
              </div>
            </td>
            <td class="px-4 py-3 text-slate-600 text-right whitespace-nowrap">
              {{ formatRupiah(row.harga_satuan) }}
            </td>
            <td class="px-4 py-3 text-slate-700 text-center font-medium">
              {{ row.jml }}
            </td>
            <td
              class="px-4 py-3 font-semibold text-right whitespace-nowrap"
              :class="row.type === 'IN' ? 'text-emerald-600' : 'text-rose-600'"
            >
              {{ formatRupiah(row.amount) }}
            </td>
            <td class="px-4 py-3 text-center">
              <span
                class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold"
                :class="
                  row.type === 'IN'
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                    : 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20'
                "
              >
                {{ row.type === 'IN' ? 'Pemasukan' : 'Pengeluaran' }}
              </span>
            </td>
            <td class="px-4 py-3 font-bold text-slate-900 text-right whitespace-nowrap">
              {{ formatRupiah(row.saldo) }}
            </td>
            <td v-if="canEdit" class="px-4 py-3 text-center">
              <button
                type="button"
                title="Edit Transaksi"
                class="p-1.5 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition cursor-pointer"
                @click="emit('edit', row)"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Paginator Footer -->
    <div
      v-if="transactions.length > 0"
      class="px-5 py-3.5 border-t border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-slate-600"
    >
      <div class="flex items-center gap-2">
        <span>Menampilkan</span>

        <div class="relative inline-block">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition cursor-pointer"
            @click="showPageSizeMenu = !showPageSizeMenu"
          >
            <span>{{ pageSize }}</span>
            <svg class="w-3.5 h-3.5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          <div
            v-if="showPageSizeMenu"
            class="absolute left-0 bottom-full mb-1.5 w-20 rounded-xl bg-white shadow-lg border border-slate-200 py-1 z-30"
          >
            <button
              v-for="size in pageSizeOptions"
              :key="size"
              type="button"
              class="w-full text-left px-3 py-1.5 text-xs transition cursor-pointer"
              :class="
                pageSize === size
                  ? 'bg-emerald-600 text-white font-semibold'
                  : 'text-slate-700 hover:bg-slate-100'
              "
              @click="selectPageSize(size)"
            >
              {{ size }}
            </button>
          </div>
        </div>

        <span>dari <strong>{{ transactions.length }}</strong> transaksi</span>
      </div>

      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="currentPage <= 1"
          class="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          @click="currentPage = 1"
        >
          «
        </button>
        <button
          type="button"
          :disabled="currentPage <= 1"
          class="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          @click="currentPage--"
        >
          ‹
        </button>
        <span class="px-3 py-1 text-xs font-semibold text-slate-700">
          Halaman {{ currentPage }} / {{ totalPages }}
        </span>
        <button
          type="button"
          :disabled="currentPage >= totalPages"
          class="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          @click="currentPage++"
        >
          ›
        </button>
        <button
          type="button"
          :disabled="currentPage >= totalPages"
          class="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          @click="currentPage = totalPages"
        >
          »
        </button>
      </div>
    </div>
  </div>
</template>