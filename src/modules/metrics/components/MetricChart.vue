<script lang="ts" setup>
import {computed} from 'vue'
import {useTheme} from 'vuetify'
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
  type ChartData,
  type ChartOptions,
} from 'chart.js'
import {Bar, Doughnut, Line} from 'vue-chartjs'

ChartJS.register(ArcElement, BarElement, CategoryScale, Filler, Legend, LinearScale, LineElement, PointElement, Tooltip)

export interface ChartSeries {
  label: string
  data: number[]
  /** Theme colour for the series; the palette order is used when absent. */
  tone?: 'primary' | 'secondary' | 'success' | 'error' | 'warning' | 'info'
}

/** One Chart.js chart in the theme's colours, with the same numbers as a screen-reader table. */
const props = withDefaults(defineProps<{
  type: 'line' | 'bar' | 'doughnut'
  title: string
  labels: string[]
  series: ChartSeries[]
  horizontal?: boolean
  format?: (value: number) => string
  height?: number
}>(), {horizontal: false, height: 260, format: undefined})

const theme = useTheme()
/** Series colours from the active Vuetify theme, so the charts follow light / dark mode. */
const colors = computed(() => {
  const c = theme.current.value.colors
  return {
    tones: {primary: c.primary, secondary: c.secondary, success: c.success, error: c.error, warning: c.warning, info: c.info},
    series: [c.primary, c.secondary, c.success, c.warning, c.info, c.error],
    text: c['on-surface'],
    grid: `${c['on-surface']}22`,
  }
})
const fmt = (value: number) => (props.format ? props.format(value) : String(value))

const data = computed<ChartData<any>>(() => ({
  labels: props.labels,
  datasets: props.series.map((s, index) => {
    const color = s.tone ? colors.value.tones[s.tone] : colors.value.series[index % colors.value.series.length]
    if (props.type === 'doughnut') {
      return {label: s.label, data: s.data, backgroundColor: props.labels.map((_, i) => colors.value.series[i % colors.value.series.length])}
    }
    return {
      label: s.label,
      data: s.data,
      borderColor: color,
      backgroundColor: props.type === 'line' ? `${color}33` : color,
      tension: 0.3,
      pointRadius: 2,
    }
  }),
}))

const options = computed<ChartOptions<any>>(() => {
  const base: ChartOptions<any> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {display: props.series.length > 1 || props.type === 'doughnut', labels: {color: colors.value.text}},
      tooltip: {callbacks: {label: (ctx: any) => `${ctx.dataset.label}: ${fmt(ctx.parsed.y ?? ctx.parsed.x ?? ctx.parsed)}`}},
    },
  }
  if (props.type === 'doughnut') return base
  return {
    ...base,
    indexAxis: props.horizontal ? 'y' : 'x',
    scales: {
      x: {ticks: {color: colors.value.text}, grid: {color: colors.value.grid}, ...(props.horizontal ? {ticks: {color: colors.value.text, callback: (v: any) => fmt(Number(v))}} : {})},
      y: {beginAtZero: true, ticks: {color: colors.value.text, ...(props.horizontal ? {} : {callback: (v: any) => fmt(Number(v))})}, grid: {color: colors.value.grid}},
    },
  }
})

const component = computed(() => ({line: Line, bar: Bar, doughnut: Doughnut})[props.type])
</script>

<template>
  <figure class="m-0">
    <figcaption class="text-[14px] leading-5 font-bold mb-2">{{ title }}</figcaption>
    <div :style="{height: `${height}px`}">
      <component :is="component" :aria-label="title" :data="data" :options="options" role="img"/>
    </div>
    <table class="sr-only">
      <caption>{{ title }}</caption>
      <thead>
      <tr>
        <th scope="col"/>
        <th v-for="s in series" :key="s.label" scope="col">{{ s.label }}</th>
      </tr>
      </thead>
      <tbody>
      <tr v-for="(label, i) in labels" :key="label">
        <th scope="row">{{ label }}</th>
        <td v-for="s in series" :key="s.label">{{ fmt(s.data[i] ?? 0) }}</td>
      </tr>
      </tbody>
    </table>
  </figure>
</template>
