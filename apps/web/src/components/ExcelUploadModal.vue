<script setup lang="ts">
import { ref } from 'vue'
import * as XLSX from 'xlsx'
import Dialog from 'primevue/dialog'
import Button from 'primevue/button'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Tag from 'primevue/tag'
import { useToast } from 'primevue/usetoast'
import { api } from '../lib/api'
import { formatRupiah } from '../lib/format'

defineProps<{ visible: boolean }>()
const emit = defineEmits(['update:visible', 'saved'])
const toast = useToast()

type ParsedRow = {
  transaction_date: string
  actor_name: string
  type: 'IN' | 'OUT'
  source_or_destination: string
  amount: number
  notes: string
}

const previewRows = ref<ParsedRow[]>([])
const uploading = ref(false)

function downloadTemplate() {
  const sample = [
    {
      Tanggal: '2026-12-07',
      Nama_Pengambil_Penyetor: 'Pak Budi',
      Jenis: 'IN',
      Sumber_Atau_Tujuan: 'Jasa Servis PC Lab 1',
      Nominal: 250000,
      Keterangan: 'Lunas tunai',
    },
    {
      Tanggal: '2026-12-07',
      Nama_Pengambil_Penyetor: 'Bu Sari',
      Jenis: 'OUT',
      Sumber_Atau_Tujuan: 'Beli Tang Crimping & RJ45',
      Nominal: 85000,
      Keterangan: 'Nota terlampir',
    },
  ]
  const ws = XLSX.utils.json_to_sheet(sample)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Rekap_Kas_TKJ')
  XLSX.writeFile(wb, 'Template_Rekap_Kas_TKJ.xlsx')
}

function handleFileChange(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  const reader = new FileReader()
  reader.onload = (e) => {
    try {
      const data = new Uint8Array(e.target?.result as ArrayBuffer)
      const workbook = XLSX.read(data, { type: 'array' })
      const sheetName = workbook.SheetNames[0]
      const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(workbook.Sheets[sheetName])

      previewRows.value = rawRows
        .map((row) => {
          const rawType = String(row.Jenis || row.type || '').trim().toUpperCase()
          const normalizedType: 'IN' | 'OUT' =
            rawType === 'OUT' || rawType === 'KELUAR' ? 'OUT' : 'IN'

          return {
            transaction_date: String(row.Tanggal || row.transaction_date || '').trim(),
            actor_name: String(row.Nama_Pengambil_Penyetor || row.actor_name || '').trim(),
            type: normalizedType,
            source_or_destination: String(row.Sumber_Atau_Tujuan || row.source_or_destination || '').trim(),
            amount: Number(row.Nominal || row.amount || 0),
            notes: String(row.Keterangan || row.notes || '').trim(),
          }
        })
        .filter((r) => r.transaction_date && r.actor_name && r.source_or_destination && r.amount > 0)

      if (previewRows.value.length === 0) {
        toast.add({ severity: 'warn', summary: 'File Kosong / Format Salah', detail: 'Pastikan menggunakan kolom sesuai template.', life: 4000 })
      }
    } catch {
      toast.add({ severity: 'error', summary: 'Gagal Membaca File', detail: 'File Excel rusak atau format tidak didukung.', life: 3000 })
    }
  }
  reader.readAsArrayBuffer(file)
}

async function handleBulkSave() {
  if (previewRows.value.length === 0) return
  uploading.value = true
  try {
    const res = await api.api.transactions.bulk.$post({
      json: { items: previewRows.value },
    })
    const data = await res.json()
    if (!res.ok) throw new Error((data as any).error || 'Gagal mengunggah data Excel')

    toast.add({ severity: 'success', summary: 'Upload Sukses', detail: (data as any).message, life: 3500 })
    previewRows.value = []
    emit('update:visible', false)
    emit('saved')
  } catch (err: any) {
    toast.add({ severity: 'error', summary: 'Gagal Upload', detail: err.message, life: 4000 })
  } finally {
    uploading.value = false
  }
}
</script>

<template>
  <Dialog
    :visible="visible"
    @update:visible="emit('update:visible', $event)"
    header="Upload Rekapan dari Excel (.xlsx / .csv)"
    modal
    class="w-full max-w-4xl"
  >
    <div class="flex flex-col gap-4 pt-2">
      <div class="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
        <div class="text-sm text-slate-600">
          Gunakan format kolom standar agar saldo awal & saldo akhir terhitung otomatis secara berurutan.
        </div>
        <Button label="Download Template Excel" icon="pi pi-download" size="small" outlined @click="downloadTemplate" />
      </div>

      <div>
        <label class="block text-sm font-medium mb-1">Pilih File Excel (.xlsx / .xls / .csv)</label>
        <input
          type="file"
          accept=".xlsx,.xls,.csv"
          @change="handleFileChange"
          class="block w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100"
        />
      </div>

      <div v-if="previewRows.length > 0">
        <p class="text-sm font-semibold mb-2 text-slate-700">Preview Data ({{ previewRows.length }} baris siap direkap):</p>
        <DataTable :value="previewRows" size="small" scrollable scrollHeight="260px" class="border border-slate-200 rounded">
          <Column field="transaction_date" header="Tanggal" />
          <Column field="actor_name" header="Pengambil / Penyetor" />
          <Column field="type" header="Jenis">
            <template #body="{ data }">
              <Tag :value="data.type === 'IN' ? 'MASUK' : 'KELUAR'" :severity="data.type === 'IN' ? 'success' : 'danger'" />
            </template>
          </Column>
          <Column field="source_or_destination" header="Sumber / Tujuan" />
          <Column field="amount" header="Nominal">
            <template #body="{ data }">{{ formatRupiah(data.amount) }}</template>
          </Column>
        </DataTable>
      </div>

      <div class="flex justify-end gap-2 pt-2">
        <Button type="button" label="Tutup" severity="secondary" text @click="emit('update:visible', false)" />
        <Button
          label="Simpan Semua ke Rekapan"
          icon="pi pi-cloud-upload"
          :disabled="previewRows.length === 0"
          :loading="uploading"
          @click="handleBulkSave"
        />
      </div>
    </div>
  </Dialog>
</template>