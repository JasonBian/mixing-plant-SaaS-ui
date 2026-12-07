<template>
  <main class="station-page station-home">
    <header class="home-intro">
      <div>
        <h1>{{ settings.title }}</h1>
        <p>沥青搅拌站生产、地磅与运营管理</p>
      </div>
      <div class="home-intro-meta">
        <time :datetime="today">{{ dateLabel }}</time>
        <el-button size="small" :loading="refreshing" @click="loadAll">刷新数据</el-button>
      </div>
    </header>

    <section v-if="statusLinks.length" class="home-status" aria-label="站场作业">
      <div class="home-status-head">
        <span class="home-status-icon"><svg-icon icon-class="dashboard" /></span>
        <h2>站场作业</h2>
      </div>
      <div class="home-status-grid">
        <router-link v-for="item in statusLinks" :key="item.key" :to="{ path: item.path, query: item.filter }"
          :class="['home-status-link', { 'is-alert': item.key === 'alerts' && (counts[item.key] || 0) > 0 }]">
          <span>{{ item.label }}</span>
          <strong>{{ counts[item.key] ?? '—' }}</strong>
          <el-icon aria-hidden="true"><ArrowRight /></el-icon>
        </router-link>
      </div>
    </section>

    <section v-if="canViewReports" class="home-chart-card" aria-label="近 7 日产销趋势">
      <div class="home-chart-head">
        <h2>近 7 日产量与出厂趋势（吨）</h2>
        <span class="home-chart-sub">{{ chartRangeLabel }}</span>
      </div>
      <div ref="chartEl" class="home-chart-box" />
    </section>

    <section v-if="entries.length" aria-labelledby="home-actions">
      <h2 id="home-actions" class="home-actions-title">快捷入口</h2>
      <div class="home-actions-grid">
        <router-link v-for="item in entries" :key="item.path" :to="item.path" class="home-action">
          <span class="home-action-icon"><svg-icon :icon-class="item.icon" /></span>
          <span class="home-action-text"><strong>{{ item.label }}</strong><span>{{ item.description }}</span></span>
          <el-icon class="home-action-arrow" aria-hidden="true"><ArrowRight /></el-icon>
        </router-link>
      </div>
    </section>
    <el-empty v-else description="请从侧边栏进入已授权的功能。" />
  </main>
</template>

<script setup name="Index" lang="ts">
import * as echarts from 'echarts';
import { ArrowRight } from '@element-plus/icons-vue';
import settings from '@/settings';
import auth from '@/plugins/auth';
import { mesGet, Page } from '@/api/stirstation/asphaltmes';
import { stationGet } from '@/api/stirstation/asphaltmes/station';

const router = useRouter();
const links = [
  { path: '/asphalt-station/execution', permission: 'asphaltmes:workbench:view', icon: 'dashboard',
    label: '生产工作台', description: '排产、盘次与质量检验' },
  { path: '/asphalt-station/weighbridge', permission: 'asphaltmes:weigh:view', icon: 'list',
    label: '地磅管理', description: '原料入厂、成品放行与磅单' },
  { path: '/asphalt-station/orders', permission: 'asphaltmes:order:view', icon: 'shopping',
    label: '订单、退货与转线', description: '预约、审核与生产调度' },
  { path: '/asphalt-station/directory', permission: 'asphaltmes:directory:view', icon: 'peoples',
    label: '站场档案', description: '供应商、司机、车辆与运价' },
  { path: '/asphalt-station/reports', permission: 'asphaltmes:report:view', icon: 'chart',
    label: '盘库与经营报表', description: '库存盘点、产量与运费' }
];
const entries = computed(() => links.filter(item => auth.hasPermi(item.permission)
  && router.resolve(item.path).matched.some(route => route.path === item.path)));
const metrics = [
  { key: 'running', label: '生产中的任务', path: links[0].path, filter: { status: 'RUNNING' }, query: async () => Number((await mesGet<Page<unknown>>('/tasks', { status: 'RUNNING' })).total) },
  { key: 'alerts', label: '待处置异常告警', path: links[0].path, filter: { tab: 'alerts' }, query: async () => Number((await mesGet<{ count: number }>('/alerts/open-count')).count) },
  { key: 'inbound', label: '待结案进厂单', path: links[1].path, filter: { direction: 'IN', status: 'ACTIVE' }, query: async () => Number((await stationGet<Page<unknown>>('/tickets', { direction: 'IN', status: 'ACTIVE' })).total) },
  { key: 'outbound', label: '待结案出厂单', path: links[1].path, filter: { direction: 'OUT', status: 'ACTIVE' }, query: async () => Number((await stationGet<Page<unknown>>('/tickets', { direction: 'OUT', status: 'ACTIVE' })).total) }
];
const statusLinks = computed(() => metrics.filter(item => entries.value.some(entry => entry.path === item.path)));
const canViewReports = computed(() => auth.hasPermi('asphaltmes:report:view'));
const counts = reactive<Record<string, number>>({});
const refreshing = ref(false);
const nowDate = ref(new Date());
const stationDay = (offsetDays: number, base = nowDate.value) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date(base.getTime() + offsetDays * 86400000));
const today = computed(() => stationDay(0));
const dateLabel = computed(() =>
  new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric', weekday: 'long' }).format(nowDate.value)
);
const chartRangeLabel = computed(() => `${stationDay(-6)} 至 ${stationDay(0)}`);
const chartEl = ref<HTMLElement>();
let chartInstance: echarts.ECharts | null = null;

async function loadTrend() {
  if (!canViewReports.value || !chartEl.value) return;
  const from = stationDay(-6), to = stationDay(0);
  const days = Array.from({ length: 7 }, (_, i) => stationDay(i - 6));
  const [outRes, shipRes] = await Promise.allSettled([
    stationGet<Page<{ day: string; produced_kg: number | string }>>('/reports/SHIFT_OUTPUT', { from, to, page: 1 }),
    stationGet<Page<{ day: string; shipped_kg: number | string }>>('/reports/SHIFT_SHIPMENT', { from, to, page: 1 })
  ]);
  const prodMap = new Map<string, number>(), shipMap = new Map<string, number>();
  if (outRes.status === 'fulfilled') {
    for (const r of outRes.value.rows) prodMap.set(String(r.day).slice(0, 10), (prodMap.get(String(r.day).slice(0, 10)) || 0) + Number(r.produced_kg || 0) / 1000);
  }
  if (shipRes.status === 'fulfilled') {
    for (const r of shipRes.value.rows) shipMap.set(String(r.day).slice(0, 10), (shipMap.get(String(r.day).slice(0, 10)) || 0) + Number(r.shipped_kg || 0) / 1000);
  }
  if (!chartInstance) chartInstance = echarts.init(chartEl.value);
  chartInstance.setOption({
    tooltip: { trigger: 'axis' },
    legend: { data: ['实产（吨）', '出厂（吨）'], bottom: 0 },
    grid: { left: 48, right: 18, top: 18, bottom: 34 },
    xAxis: { type: 'category', data: days.map(d => d.slice(5)) },
    yAxis: { type: 'value', name: '吨' },
    series: [
      { name: '实产（吨）', type: 'bar', barMaxWidth: 28, itemStyle: { color: '#1b6d5b', borderRadius: [4, 4, 0, 0] }, data: days.map(d => Number((prodMap.get(d) || 0).toFixed(2))) },
      { name: '出厂（吨）', type: 'line', smooth: true, itemStyle: { color: '#e67e22' }, data: days.map(d => Number((shipMap.get(d) || 0).toFixed(2))) }
    ]
  });
}

async function loadAll() {
  if (refreshing.value) return;
  nowDate.value = new Date();
  refreshing.value = true;
  try {
    await Promise.allSettled([
      ...statusLinks.value.map(async item => { counts[item.key] = await item.query(); }),
      loadTrend()
    ]);
  } finally {
    refreshing.value = false;
  }
}

const onResize = () => chartInstance?.resize();
onMounted(() => {
  void loadAll();
  window.addEventListener('resize', onResize);
});
onActivated(() => {
  void loadAll();
  chartInstance?.resize();
});
onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize);
  chartInstance?.dispose();
  chartInstance = null;
});
</script>

<style scoped>
.station-home { max-width: 1360px; margin-inline: auto; }
.home-intro { display: flex; justify-content: space-between; align-items: end; flex-wrap: wrap; gap: 12px; margin-bottom: 24px; }
.home-intro h1 { margin: 0; font-size: clamp(2rem, 3.5vw, 2.75rem); line-height: 1.16; letter-spacing: -0.04em; }
.home-intro p { margin: 9px 0 0; color: var(--station-text-secondary); }
.home-intro-meta { display: flex; align-items: center; gap: 12px; }
.home-intro time { color: var(--station-text-secondary); font-size: 0.875rem; }
.home-status-link.is-alert { background: #6b2323; border-color: #b84b4b; }
.home-status-link.is-alert:hover { background: #7f2b2b; }
.home-chart-card { margin-top: 20px; padding: 18px 20px; border: 1px solid var(--station-border); border-radius: 16px; background: var(--station-surface); }
.home-chart-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px; }
.home-chart-head h2 { margin: 0; font-size: 1.05rem; }
.home-chart-sub { font-size: 0.85rem; color: var(--station-text-secondary); }
.home-chart-box { width: 100%; height: 240px; }
.home-status { padding: clamp(18px, 3vw, 28px); color: #eff9f6; background: #123f36; border-radius: 20px; }
.home-status-head { display: flex; gap: 11px; align-items: center; margin-bottom: 18px; }
.home-status-head h2 { margin: 0; font-size: 1.0625rem; }
.home-status-icon { display: grid; place-items: center; width: 33px; height: 33px; border-radius: 9px; color: #b4ebdb; background: #265347; }
.home-status-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(158px, 100%), 1fr)); gap: 10px; }
.home-status-link {
  position: relative; min-height: 84px; display: grid; align-content: center; gap: 4px; padding: 11px 36px 11px 14px;
  color: inherit; background: #205046; border: 1px solid #386257; border-radius: 12px;
}
.home-status-link:hover { color: white; background: #2a5b50; }
.station-home .home-status-link:focus-visible { outline: 2px solid #a9e9d6; outline-offset: 2px; }
.home-status-link span { color: #cde6de; font-size: 0.875rem; }
.home-status-link strong { font-size: 1.75rem; line-height: 1; font-variant-numeric: tabular-nums; }
.home-status-link .el-icon { position: absolute; inset-inline-end: 13px; top: 50%; transform: translateY(-50%); color: #cde6de; }
.home-actions-title { font-size: 1.125rem; margin: 24px 0 12px; }
.home-actions-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(218px, 100%), 1fr)); gap: 12px; }
.home-action {
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 13px; min-height: 84px;
  padding: 14px; border: 1px solid var(--station-border); background: var(--station-surface);
  border-radius: 14px; color: var(--station-text);
}
.home-action:hover { color: var(--station-text); background: var(--station-quiet); border-color: var(--station-accent); }
.home-action-icon { width: 38px; height: 38px; display: grid; place-items: center; background: var(--station-accent-soft); color: var(--station-accent); border-radius: 10px; }
.home-action-text { display: grid; gap: 4px; }
.home-action-text span { font-size: 0.875rem; color: var(--station-text-secondary); line-height: 1.45; }
.home-action-arrow { color: var(--station-text-secondary); }
@media (max-width: 570px) {
  .home-intro { margin-bottom: 16px; }
  .home-status-grid { grid-template-columns: 1fr; gap: 7px; }
  .home-status-link { min-height: 54px; grid-template-columns: 1fr auto; align-items: center; padding-block: 8px; }
  .home-status-link strong { font-size: 1.35rem; }
  .home-actions-title { margin-top: 18px; }
}
</style>
