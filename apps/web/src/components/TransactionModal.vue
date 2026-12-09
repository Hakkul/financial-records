<script setup lang="ts">
import { ref, watch } from 'vue'
import Dialog from 'primevue/dialog'
import InputText from 'primevue/inputtext'
import InputNumber from 'primevue/inputnumber'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import Button from 'primevue/button'
import { useToast } from 'primevue/usetoast'
import { api } from '../lib/api'

const props = defineProps<{
  visible: boolean
  editData?: any | null
}>()

const emit = defineEmits(['update:visible', 'saved'])
const toast = useToast()
const loading = ref(false)

const typeOptions = [
  { label: 'Uang Masuk (IN)', value: 'IN' },
  { label: 'Uang Keluar (OUT)', value: 'OUT' },
]

const form = ref({
  transaction_date: new Date().toISOString().slice(0, 10),
  actor_name: '',
  type: 'IN' as 'IN' | 'OUT',
  source_or_destination: '',
  amount: 0,
  notes: '',
})

watch(
  () => props.visible,
  (isOpen) => {
    if (!isOpen) return
    if (props.editData) {
      form.value = {
        transaction_date: props.editData.transaction_date,
        actor_name: props.editData.actor_name,
        type: props.editData.type,
        source_or_destination: props.editData.source_or_destination,
        amount: Number(props.editData.amount),
        notes: props.editData.notes || '',
      }
    } else {
      form.value = {
        transaction_date: new Date().toISOString().slice(0, 10),
        actor_name: '',
        type: 'IN',
        source_or_destination: '',
        amount: 0,
        notes: '',
      }
    }
  }
)

async function handleSubmit() {
  if (!form.value.actor_name || !form.value.source_or_destination || form.value.amount <= 0) {
    toast.add({ severity: 'warn', summary: 'Data Belum Lengkap', detail: 'Lengkapi semua kolom wajib dan nominal > 0', life: 3000 })
    return
  }

  loading.value = true
  try {
    const res = props.editData
      ? await api.api.transactions[':id'].$put({
          param: { id: String(props.editData.id) },
          json: form.value,
        })
      : await api.api.transactions.$post({
          json: form.value,
        })

    const data = await res.json()
    if (!res.ok) {
      throw new Error((data as any).error || 'Gagal menyimpan transaksi')
    }

    toast.add({
      severity: 'success',
      summary: 'Berhasil',
      detail: props.editData ? 'Transaksi diperbarui & saldo otomatis dihitung ulang' : 'Transaksi berhasil dicatat',
      life: 3000,
    })
    emit('update:visible', false)
    emit('saved')
  } catch (err: any) {
    toast.add({ severity: 'error', summary: 'Gagal', detail: err.message, life: 4000 })
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <Dialog
    :visible="visible"
    @update:visible="emit('update:visible', $event)"
    :header="editData ? 'Edit Transaksi (Auto Rekalkulasi Saldo)' : 'Catat Transaksi Baru'"
    modal
    class="w-full max-w-lg"
  >
    <form @submit.prevent="handleSubmit" class="flex flex-col gap-4 pt-2">
      <div>
        <label class="block text-sm font-medium mb-1">Jenis Transaksi</label>
        <SelectButton v-model="form.type" :options="typeOptions" optionLabel="label" optionValue="value" class="w-full" />
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label class="block text-sm font-medium mb-1">Tanggal *</label>
          <InputText v-model="form.transaction_date" type="date" class="w-full" required />
        </div>
        <div>
          <label class="block text-sm font-medium mb-1">Nominal (Rp) *</label>
          <InputNumber v-model="form.amount" mode="currency" currency="IDR" locale="id-ID" :min="1" class="w-full" />
        </div>
      </div>

      <div>
        <label class="block text-sm font-medium mb-1">
          {{ form.type === 'IN' ? 'Nama Penyetor Uang *' : 'Nama Pengambil Uang *' }}
        </label>
        <InputText v-model="form.actor_name" placeholder="Contoh: Pak Budi / Siswa XII TKJ 1" class="w-full" required />
      </div>

      <div>
        <label class="block text-sm font-medium mb-1">
          {{ form.type === 'IN' ? 'Sumber Dana (Dari Mana) *' : 'Keperluan / Tujuan Dana *' }}
        </label>
        <InputText
          v-model="form.source_or_destination"
          :placeholder="form.type === 'IN' ? 'Contoh: Jasa Servis Laptop / Kas Kelas' : 'Contoh: Beli Kabel UTP & Konektor RJ45'"
          class="w-full"
          required
        />
      </div>

      <div>
        <label class="block text-sm font-medium mb-1">Keterangan Tambahan (Opsional)</label>
        <Textarea v-model="form.notes" rows="2" class="w-full" placeholder="Catatan tambahan jika ada..." />
      </div>

      <div class="flex justify-end gap-2 pt-2">
        <Button type="button" label="Batal" severity="secondary" text @click="emit('update:visible', false)" />
        <Button type="submit" :label="editData ? 'Simpan Perubahan' : 'Simpan Transaksi'" icon="pi pi-check" :loading="loading" />
      </div>
    </form>
  </Dialog>
</template>