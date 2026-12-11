<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { api } from '../lib/api'
import { currentUser } from '../lib/auth'
import { formatRupiah } from '../lib/format'
import type { MappedTransaction } from '../types/transaction'

const props = defineProps<{
  visible: boolean
  editingRow: MappedTransaction | null
}>()

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void
  (e: 'success', message: string): void
  (e: 'error', message: string): void
}>()

const queryClient = useQueryClient()

const formDate = ref<string>(new Date().toISOString().split('T')[0])
const formType = ref<'IN' | 'OUT'>('IN')
const formNamaBarang = ref('')
const formHargaSatuan = ref<number | null>(null)
const formJml = ref<number>(1)
const formNotes = ref('')

// Isi form otomatis setiap kali modal dibuka (mode Tambah vs Edit)
watch(
  () => props.visible,
  (isOpen) => {
    if (!isOpen) return
    if (props.editingRow) {
      formDate.value = props.editingRow.transaction_date
      formType.value = props.editingRow.type
      formNamaBarang.value = props.editingRow.nama_barang
      formHargaSatuan.value = Number(props.editingRow.harga_satuan)
      formJml.value = Number(props.editingRow.jml) || 1
      formNotes.value = props.editingRow.notes || ''
    } else {
      formDate.value = new Date().toISOString().split('T')[0]
      formType.value = 'IN'
      formNamaBarang.value = ''
      formHargaSatuan.value = null
      formJml.value = 1
      formNotes.value = ''
    }
  }
)

const formTotalHarga = computed(() => {
  const harga = Number(formHargaSatuan.value) || 0
  const jml = Number(formJml.value) || 1
  return harga * jml
})

const saveMutation = useMutation({
  mutationFn: async () => {
    if (!formDate.value) throw new Error('Tanggal transaksi wajib diisi')
    if (!formNamaBarang.value.trim()) throw new Error('Nama barang / keperluan wajib diisi')
    if (!formHargaSatuan.value || formHargaSatuan.value <= 0) {
      throw new Error('Harga satuan harus lebih dari 0')
    }
    if (!formJml.value || formJml.value <= 0) {
      throw new Error('Jumlah (Jml) minimal 1')
    }

    const nama = formNamaBarang.value.trim()
    const formattedSource =
      formJml.value > 1 || formHargaSatuan.value > 0
        ? `${nama} (${formJml.value} x ${formatRupiah(formHargaSatuan.value)})`
        : nama

const payload = {
      transaction_date: formDate.value,
      actor_name: currentUser.value?.full_name || currentUser.value?.email || 'Admin Kas TKJ',
      type: formType.value,
      source_or_destination: formattedSource,
      amount: formTotalHarga.value,
      notes: formNotes.value.trim() || null,
    }

    if (props.editingRow) {
      const res = await api.api.transactions[':id'].$put({
        param: { id: String(props.editingRow.id) },
        json: payload,
      })
      const resData = (await res.json()) as any
      if (!res.ok) throw new Error(resData?.error || 'Gagal memperbarui transaksi')
      return resData
    } else {
      const res = await api.api.transactions.$post({
        json: payload,
      })
      const resData = (await res.json()) as any
      if (!res.ok) throw new Error(resData?.error || 'Gagal mencatat transaksi')
      return resData
    }
  },
  onSuccess: (resData) => {
    emit('update:visible', false)
    emit('success', resData?.message || 'Data kas berhasil disimpan')
    queryClient.invalidateQueries({ queryKey: ['transactions'] })
  },
  onError: (err: any) => {
    emit('error', err.message || 'Terjadi kesalahan pada server')
  },
})

function closeModal() {
  if (saveMutation.isPending.value) return
  emit('update:visible', false)
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      @click.self="closeModal"
    >
      <div class="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="text-lg font-bold text-slate-800">
            {{ editingRow ? 'Edit Transaksi Kas' : 'Tambah Transaksi Baru' }}
          </h3>
          <button
            type="button"
            class="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
            @click="closeModal"
          >
            ✕
          </button>
        </div>

        <form class="p-6 space-y-4" @submit.prevent="saveMutation.mutate()">
          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-semibold text-slate-700">Jenis Transaksi</label>
            <div class="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                class="py-2 rounded-lg text-sm font-semibold transition cursor-pointer"
                :class="
                  formType === 'IN'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                "
                @click="formType = 'IN'"
              >
                Pemasukan (Masuk)
              </button>
              <button
                type="button"
                class="py-2 rounded-lg text-sm font-semibold transition cursor-pointer"
                :class="
                  formType === 'OUT'
                    ? 'bg-rose-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                "
                @click="formType = 'OUT'"
              >
                Pengeluaran (Keluar)
              </button>
            </div>
          </div>

          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-semibold text-slate-700">Tanggal</label>
            <input
              v-model="formDate"
              type="date"
              required
              class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>

          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-semibold text-slate-700">Nama Barang</label>
            <input
              v-model="formNamaBarang"
              type="text"
              placeholder="Misal: Voucher Android / Belanja DVD / Print Modul"
              required
              class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-slate-700">Harga Satuan (Rp)</label>
              <input
                v-model.number="formHargaSatuan"
                type="number"
                min="1"
                placeholder="0"
                required
                class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>

            <div class="flex flex-col gap-1.5">
              <label class="text-sm font-semibold text-slate-700">Jml (Jumlah)</label>
              <input
                v-model.number="formJml"
                type="number"
                min="1"
                required
                class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>

          <div class="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
            <span class="text-sm font-medium text-slate-600">Total Harga Otomatis:</span>
            <span
              class="text-base font-bold"
              :class="formType === 'IN' ? 'text-emerald-600' : 'text-rose-600'"
            >
              {{ formatRupiah(formTotalHarga) }}
            </span>
          </div>

          <div class="flex flex-col gap-1.5">
            <label class="text-sm font-semibold text-slate-700">Catatan Tambahan (Opsional)</label>
            <textarea
              v-model="formNotes"
              rows="2"
              placeholder="Keterangan detail jika diperlukan..."
              class="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            ></textarea>
          </div>

          <div class="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
            <button
              type="button"
              class="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              @click="closeModal"
            >
              Batal
            </button>
            <button
              type="submit"
              :disabled="saveMutation.isPending.value"
              class="px-5 py-2 rounded-lg text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 shadow-xs transition cursor-pointer"
            >
              {{ saveMutation.isPending.value ? 'Menyimpan...' : editingRow ? 'Simpan Perubahan' : 'Simpan Transaksi' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>