<script setup lang="ts">
import { ref, computed } from 'vue'

export type PeriodSelection = {
  mode: 'all' | 'single' | 'range'
  startYm: string // format 'YYYY-MM', kosong jika mode 'all'
  endYm: string   // format 'YYYY-MM', kosong jika mode 'all'
}

const props = defineProps<{
  modelValue: PeriodSelection
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: PeriodSelection): void
}>()

const isOpen = ref(false)
const activeTab = ref<'single' | 'range'>('single')
const viewYear = ref<number>(new Date().getFullYear())
const rangeStart = ref<string>('')

const monthNamesShort = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
]

const monthNamesFull = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

function formatYmFull(ym: string) {
  if (!ym) return ''
  const [y, m] = ym.split('-')
  const idx = Number(m) - 1
  return `${monthNamesFull[idx] || m} ${y}`
}

function formatYmShort(ym: string) {
  if (!ym) return ''
  const [y, m] = ym.split('-')
  const idx = Number(m) - 1
  return `${monthNamesShort[idx] || m} ${y}`
}

const displayText = computed(() => {
  const { mode, startYm, endYm } = props.modelValue
  if (mode === 'all' || !startYm) {
    return 'Semua Waktu (Seluruh Tahun)'
  }
  if (mode === 'single' || startYm === endYm) {
    return formatYmFull(startYm)
  }
  return `${formatYmShort(startYm)} – ${formatYmShort(endYm)}`
})

function openPicker() {
  isOpen.value = !isOpen.value
  if (isOpen.value) {
    if (props.modelValue.mode === 'range') {
      activeTab.value = 'range'
      rangeStart.value = props.modelValue.startYm
    } else {
      activeTab.value = 'single'
      rangeStart.value = ''
    }

    if (props.modelValue.startYm) {
      viewYear.value = Number(props.modelValue.startYm.split('-')[0])
    } else {
      viewYear.value = 2018 // Default awal buku kas atau tahun berjalan
    }
  }
}

function getYm(monthIndex: number) {
  const m = String(monthIndex + 1).padStart(2, '0')
  return `${viewYear.value}-${m}`
}

function handleMonthClick(monthIndex: number) {
  const clickedYm = getYm(monthIndex)

  if (activeTab.value === 'single') {
    emit('update:modelValue', {
      mode: 'single',
      startYm: clickedYm,
      endYm: clickedYm,
    })
    isOpen.value = false
    return
  }

  // Mode Rentang Bulan
  if (!rangeStart.value || (props.modelValue.startYm && props.modelValue.endYm && rangeStart.value === props.modelValue.startYm && props.modelValue.startYm !== props.modelValue.endYm)) {
    rangeStart.value = clickedYm
    emit('update:modelValue', {
      mode: 'range',
      startYm: clickedYm,
      endYm: clickedYm,
    })
  } else {
    const [first, second] = clickedYm >= rangeStart.value
      ? [rangeStart.value, clickedYm]
      : [clickedYm, rangeStart.value]

    emit('update:modelValue', {
      mode: 'range',
      startYm: first,
      endYm: second,
    })
    rangeStart.value = ''
    isOpen.value = false
  }
}

function selectFullYear() {
  emit('update:modelValue', {
    mode: 'range',
    startYm: `${viewYear.value}-01`,
    endYm: `${viewYear.value}-12`,
  })
  rangeStart.value = ''
  isOpen.value = false
}

function selectAllTime() {
  emit('update:modelValue', {
    mode: 'all',
    startYm: '',
    endYm: '',
  })
  rangeStart.value = ''
  isOpen.value = false
}

function isMonthSelected(monthIndex: number) {
  const ym = getYm(monthIndex)
  const { mode, startYm, endYm } = props.modelValue
  if (mode === 'all' || !startYm) return false
  return ym === startYm || ym === endYm
}

function isMonthInRange(monthIndex: number) {
  const ym = getYm(monthIndex)
  const { mode, startYm, endYm } = props.modelValue
  if (mode !== 'range' || !startYm || !endYm) return false
  return ym > startYm && ym < endYm
}
</script>

<template>
  <div class="relative w-full">
    <!-- Tombol Trigger Kalender -->
    <button
      type="button"
      class="w-full px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm text-left flex items-center justify-between gap-2 hover:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition cursor-pointer"
      @click="openPicker"
    >
      <div class="flex items-center gap-2.5 min-w-0">
        <svg class="w-4 h-4 text-emerald-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
        <span class="font-medium text-slate-800 truncate">{{ displayText }}</span>
      </div>
      <svg class="w-4 h-4 text-slate-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
      </svg>
    </button>

    <!-- Backdrop Klik Luar untuk Menutup -->
    <div
      v-if="isOpen"
      class="fixed inset-0 z-30"
      @click="isOpen = false"
    ></div>

    <!-- Popup Kalender Bulan & Tahun -->
    <div
      v-if="isOpen"
      class="absolute left-0 top-full mt-2 w-80 sm:w-88 bg-white rounded-2xl shadow-xl border border-slate-200 p-4 z-40 space-y-3.5"
    >
      <!-- Tab Mode Pilihan -->
      <div class="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl text-xs font-semibold">
        <button
          type="button"
          class="py-1.5 rounded-lg transition cursor-pointer"
          :class="activeTab === 'single' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
          @click="activeTab = 'single'; rangeStart = ''"
        >
          1 Bulan (Single)
        </button>
        <button
          type="button"
          class="py-1.5 rounded-lg transition cursor-pointer"
          :class="activeTab === 'range' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
          @click="activeTab = 'range'; rangeStart = ''"
        >
          Rentang Bulan / Tahun
        </button>
      </div>

      <!-- Petunjuk Singkat Mode Rentang -->
      <p v-if="activeTab === 'range'" class="text-[11px] text-slate-500 text-center">
        {{ rangeStart ? `Pilih bulan akhir (Mulai: ${formatYmShort(rangeStart)})` : 'Klik bulan awal lalu bulan akhir, atau klik 1 Tahun Penuh' }}
      </p>

      <!-- Navigasi Tahun -->
      <div class="flex items-center justify-between px-1">
        <button
          type="button"
          class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
          @click="viewYear--"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
          </svg>
        </button>

        <span class="text-base font-bold text-slate-800">{{ viewYear }}</span>

        <button
          type="button"
          class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
          @click="viewYear++"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>

      <!-- Grid 12 Bulan -->
      <div class="grid grid-cols-3 gap-2">
        <button
          v-for="(mName, idx) in monthNamesShort"
          :key="mName"
          type="button"
          class="py-2 rounded-xl text-xs font-semibold transition cursor-pointer"
          :class="
            isMonthSelected(idx)
              ? 'bg-emerald-600 text-white shadow-2xs'
              : isMonthInRange(idx)
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
          "
          @click="handleMonthClick(idx)"
        >
          {{ mName }}
        </button>
      </div>

      <!-- Tombol Pintas Bawah -->
      <div class="pt-2.5 border-t border-slate-200 flex items-center justify-between gap-2 text-xs">
        <button
          type="button"
          class="px-3 py-1.5 rounded-lg font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition cursor-pointer"
          @click="selectFullYear"
        >
          1 Tahun Penuh ({{ viewYear }})
        </button>

        <button
          type="button"
          class="px-3 py-1.5 rounded-lg font-medium text-slate-600 hover:bg-slate-100 transition cursor-pointer"
          @click="selectAllTime"
        >
          Semua Waktu
        </button>
      </div>
    </div>
  </div>
</template>