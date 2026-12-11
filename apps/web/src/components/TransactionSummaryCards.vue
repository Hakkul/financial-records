<script setup lang="ts">
import { formatRupiah } from '../lib/format'

defineProps<{
  balanceTitle: string
  periodSubtitle?: string
  latestBalance: number
  totalIncome: number
  totalExpense: number
}>()
</script>

<template>
  <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
    <div class="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-2xs">
      <div class="flex items-center justify-between gap-2">
        <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">
          {{ balanceTitle }}
        </p>
        <span class="p-2 rounded-lg bg-slate-100 text-slate-600 shrink-0">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
          </svg>
        </span>
      </div>
      <p
        class="text-2xl sm:text-3xl font-bold mt-3"
        :class="latestBalance < 0 ? 'text-rose-600' : 'text-slate-900'"
      >
        {{ formatRupiah(latestBalance) }}
      </p>
      <p v-if="periodSubtitle" class="text-xs text-slate-400 mt-1.5">
        {{ periodSubtitle }}
      </p>
    </div>

    <div class="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-2xs">
      <div class="flex items-center justify-between">
        <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">
          Total Pemasukan (Periode Tampil)
        </p>
        <span class="p-2 rounded-lg bg-emerald-50 text-emerald-600">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 11l5-5m0 0l5 5m-5-5v12" />
          </svg>
        </span>
      </div>
      <p class="text-2xl sm:text-3xl font-bold text-emerald-600 mt-3">
        + {{ formatRupiah(totalIncome) }}
      </p>
    </div>

    <div class="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-2xs">
      <div class="flex items-center justify-between">
        <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">
          Total Pengeluaran (Periode Tampil)
        </p>
        <span class="p-2 rounded-lg bg-rose-50 text-rose-600">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 13l-5 5m0 0l-5-5m5 5V6" />
          </svg>
        </span>
      </div>
      <p class="text-2xl sm:text-3xl font-bold text-rose-600 mt-3">
        - {{ formatRupiah(totalExpense) }}
      </p>
    </div>
  </div>
</template>