<template>
  <section class="station-page">
    <TaskDetail v-if="taskId" :key="taskId" :task-id="taskId" @back="taskId = ''; load()" />
    <el-card v-else shadow="never" class="station-panel">
      <template #header><h1 class="station-page-title">盘库与经营报表</h1></template>
      <el-form inline @submit.prevent="search">
        <el-form-item label="报表">
          <el-select v-model="kind" style="width: 185px" @change="changeKind">
            <el-option v-for="(report,key) in reports" :key="key" :value="key" :label="report.label" />
          </el-select>
        </el-form-item>
        <el-form-item :label="kind === 'BALANCE' ? '截止日期' : '北京时间'">
          <el-date-picker v-model="days" type="daterange" popper-class="station-date-range" value-format="YYYY-MM-DD" range-separator="至"
            start-placeholder="起始日期" end-placeholder="结束日期" :clearable="false" @change="search" />
        </el-form-item>
        <el-form-item><el-button native-type="submit">查询</el-button></el-form-item>
        <el-form-item v-if="chartable"><el-button @click="showChart = !showChart">{{ showChart ? '隐藏图表' : '显示图表' }}</el-button></el-form-item>
        <el-form-item><el-button :loading="exporting" @click="exportReport">导出 CSV</el-button></el-form-item>
        <el-form-item v-if="kind === 'STOCKTAKE' || kind === 'BALANCE'">
          <el-button v-hasPermi="['asphaltmes:report:stocktake']" type="primary" @click="openStocktake">新增实盘</el-button>
        </el-form-item>
      </el-form>
      <p v-if="active.hint" class="hint">{{ active.hint }}</p>
      <div v-if="chartable && showChart && result.rows.length" ref="chartEl" class="report-chart" />
      <el-table :key="kind" v-loading="loading" :data="result.rows">
        <el-table-column v-for="column in active.columns" :key="column.key" :prop="column.key" :label="column.label" :min-width="column.width || 115" show-overflow-tooltip>
          <template #default="{ row }">{{ display(row,column) }}</template>
        </el-table-column>
        <el-table-column v-if="kind === 'PROGRESS'" label="生产达成" min-width="135">
          <template #default="{ row }"><el-progress :percentage="progress(row)" /></template>
        </el-table-column>
        <el-table-column v-if="kind === 'PROGRESS' || kind === 'SHIPMENTS'" label="操作" width="100">
          <template #default="{ row }">
            <el-button v-hasPermi="['asphaltmes:workbench:view']" type="primary" link @click="taskId = String(row.task_id || row.id)">生产任务</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination v-if="result.total > 50" v-model:current-page="page" :page-size="50" :total="Number(result.total)" layout="prev,pager,next,total" @current-change="load" />
    </el-card>

    <el-dialog class="station-dialog" v-model="visible" title="登记原料实盘" width="min(570px, 95vw)" append-to-body>
      <el-form label-position="top" @submit.prevent="saveStocktake">
        <el-form-item label="盘库单号"><el-input v-model.trim="form.referenceNo" maxlength="100" /></el-form-item>
        <el-form-item label="原料"><el-select v-model="form.materialId" filterable>
          <el-option v-for="item in materials" :key="item.id" :label="item.name" :value="item.id" />
        </el-select></el-form-item>
        <el-form-item label="实盘重量（kg）"><el-input-number v-model="form.countedKg" :min="0" :step="0.001" :precision="3" /></el-form-item>
        <el-form-item label="盘点依据和差异说明"><el-input v-model.trim="form.note" maxlength="500" type="textarea" /></el-form-item>
        <el-button @click="visible = false">返回</el-button><el-button :loading="saving" type="primary" native-type="submit">确认实盘并记账</el-button>
      </el-form>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import * as echarts from 'echarts';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Catalog, Choice, dateTime, mesGet, Page, quantity, statusLabel } from '@/api/stirstation/asphaltmes';
import { allPages, downloadCsv, stationGet } from '@/api/stirstation/asphaltmes/station';
import { stationSave } from '@/api/stirstation/asphaltmes/station';
import TaskDetail from './TaskDetail.vue';

type Row = Record<string,string|number|undefined>;
type Column = {key:string; label:string; type?:'number'|'time'|'status'|'shift'; width?:number};
const number = (key:string,label:string): Column => ({key,label,type:'number'});
const text = (key:string,label:string): Column => ({key,label});
const time = (key:string,label:string): Column => ({key,label,type:'time',width:155});
const line = [text('facility_name','设备'), text('mix_name','混合料')];
const product = [text('customer','客户'),text('project','工程'),text('mix_name','混合料')];
const planned = number('planned_kg','计划 kg'), produced = number('produced_kg','实产 kg'), shipped = number('shipped_kg','发货 kg');
const batches = number('batch_count','盘数'), vehicles = number('ticket_count','车次');
const shift:Column = {key:'shift_no',label:'班次',type:'shift',width:115};
const reports = {
  PROGRESS:{label:'进度与订单运力', hint:'按计划开工日选取任务，实际产量和实发量为该任务累计。', columns:[
    text('order_no','生产单'),text('project','工程'),...line,time('planned_at','计划开工'),{key:'status',label:'状态',type:'status'} as Column,
    planned,produced,shipped,number('queued_count','排队车辆'),number('onsite_count','厂内待放行'),number('released_count','放行车次')]},
  PLAN:{label:'周计划 / 日期计划', hint:'默认查询从今日起的七天计划。', columns:[text('day','计划日'),...line,number('task_count','任务数'),planned]},
  SHIPMENTS:{label:'出货及磅单统计', hint:'按实际出厂时间统计，退货量为对应出厂单当前审核通过的合计。', columns:[
    text('ticket_no','磅单'),text('vehicle','车牌'),text('order_no','生产单'),...product,...line.slice(0,1),
    number('tare_kg','皮重 kg'),number('gross_kg','毛重 kg'),number('net_kg','净重 kg'),number('returned_kg','退货 kg'),time('ended_at','放行时间')]},
  RECEIPTS:{label:'进货及来料磅单', hint:'统计已登记的原料入库。直接入库流水可无车牌和来料批号。', columns:[
    text('reference_no','单号'),text('lot_no','来料批号'),text('supplier','供应商'),text('vehicle','车牌'),
    text('material_name','原料'),number('delta_kg','入库 kg'),time('created_at','入库时间')]},
  SALES:{label:'销售实发累计', hint:'按出厂日归属，实发净量扣除对应磅单已审核退货。', columns:[
    ...product,vehicles,shipped,number('returned_kg','已退 kg'),number('adjusted_kg','实发净量 kg')]},
  SHIFT_OUTPUT:{label:'班次产量统计', hint:'北京时间按 00–08 时、08–16 时、16–24 时分班。', columns:[text('day','出料日'),shift,...line,batches,produced]},
  SHIFT_SHIPMENT:{label:'班次发货统计', hint:'以放行时间归班。北京时间按 00–08 时、08–16 时、16–24 时分班。', columns:[text('day','放行日'),shift,...line,vehicles,shipped]},
  VEHICLE_MATERIAL:{label:'单车原料消耗', hint:'按该车从各盘分配的成品重量比例分摊实称原料。', columns:[
    text('ticket_no','磅单'),text('vehicle','车牌'),text('material_name','原料'),number('apportioned_kg','分摊 kg'),time('ended_at','放行时间')]},
  MATERIAL:{label:'材料消耗与盘亏', hint:'盘亏为期内负向调整，不将配合比与实称偏差推定为实际损耗。', columns:[
    text('material_name','原料'),number('received_kg','入库 kg'),number('consumed_kg','实称消耗 kg'),
    number('adjustment_kg','净调整 kg'),number('shortage_kg','盘亏及负调整 kg')]},
  BALANCE:{label:'库存余额汇总', hint:'按截止日期（含当日）的库存流水汇总账面余额。', columns:[text('material_name','原料'),number('balance_kg','账面余额 kg')]},
  STOCKTAKE:{label:'盘库明细', hint:'入账时保存原账面量与实盘量。有差额时同一事务写入调整流水。', columns:[
    text('reference_no','盘库单'),text('material_name','原料'),number('ledger_kg','盘前 kg'),number('counted_kg','实盘 kg'),
    number('delta_kg','差额 kg'),text('note','依据'),time('created_at','确认时间')]},
  FREIGHT:{label:'车队运费核算', hint:'按派车时的运价快照和已审核退货核算，金额为应计运费。', columns:[
    text('fleet_name','车队'),text('rate_name','运价'),number('rate_per_tonne','元/吨'),vehicles,shipped,
    number('returned_kg','已退 kg'),number('calculated_amount','应计元')]}
} satisfies Record<string,{label:string; hint:string; columns:Column[]}>;
type Report = keyof typeof reports;

const stationDay = (days:number) => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date(Date.now() + days * 86400000));
const kind = ref<Report>('PROGRESS'), page = ref(1), days = ref<[string,string]>([stationDay(-6),stationDay(0)]);
const active = computed(() => reports[kind.value]), result = ref<Page<Row>>({rows:[],total:0});
const taskId = ref(''), loading = ref(false), exporting = ref(false), saving = ref(false), visible = ref(false);
const materials = ref<Choice[]>([]);
const form = ref({referenceNo:'', materialId:'', countedKg:undefined as number|undefined, note:''});
const showChart = ref(true);
const chartEl = ref<HTMLElement>();
let chartInstance: echarts.ECharts | null = null;
const chartable = computed(() => ['PLAN', 'SHIFT_OUTPUT', 'SHIFT_SHIPMENT', 'SALES', 'FREIGHT', 'BALANCE', 'MATERIAL'].includes(kind.value));

function renderChart() {
  if (!chartable.value || !showChart.value || !result.value.rows.length) {
    chartInstance?.dispose();
    chartInstance = null;
    return;
  }
  nextTick(() => {
    if (!chartEl.value) return;
    if (!chartInstance) chartInstance = echarts.init(chartEl.value);
    const rows = result.value.rows.slice(0, 20);
    const xData = rows.map(r => {
      if (kind.value === 'BALANCE' || kind.value === 'MATERIAL') return String(r.material_name || '');
      if (kind.value === 'FREIGHT') return `${r.fleet_name || ''} ${r.rate_name || ''}`.trim();
      if (kind.value === 'SALES') return `${r.customer || ''} · ${r.mix_name || ''}`;
      return `${String(r.day || '').slice(5)} ${r.facility_name || ''}`.trim();
    });
    const series = kind.value === 'MATERIAL'
      ? [
          { name: '入库 kg', type: 'bar', data: rows.map(r => Number(r.received_kg || 0)) },
          { name: '消耗 kg', type: 'bar', data: rows.map(r => Number(r.consumed_kg || 0)) }
        ]
      : kind.value === 'SALES'
        ? [
            { name: '出厂 kg', type: 'bar', data: rows.map(r => Number(r.shipped_kg || 0)) },
            { name: '实发净量 kg', type: 'bar', data: rows.map(r => Number(r.adjusted_kg || 0)) }
          ]
        : kind.value === 'FREIGHT'
          ? [{ name: '应计运费（元）', type: 'bar', barMaxWidth: 36, data: rows.map(r => Number(r.calculated_amount || 0)) }]
          : [{
              name: kind.value === 'PLAN' ? '计划 kg' : kind.value === 'SHIFT_OUTPUT' ? '实产 kg' : kind.value === 'SHIFT_SHIPMENT' ? '发货 kg' : '账面余额 kg',
              type: 'bar', barMaxWidth: 36, itemStyle: { color: '#1b6d5b' },
              data: rows.map(r => Number(r.planned_kg ?? r.produced_kg ?? r.shipped_kg ?? r.balance_kg ?? 0))
            }];
    chartInstance.setOption({
      tooltip: { trigger: 'axis' },
      legend: { bottom: 0 },
      grid: { left: 60, right: 20, top: 18, bottom: 48 },
      xAxis: { type: 'category', data: xData, axisLabel: { interval: 0, rotate: xData.length > 8 ? 20 : 0 } },
      yAxis: { type: 'value' },
      series
    }, true);
  });
}

function display(row:Row,column:Column, csv = false) {
  const value = row[column.key];
  if (column.type === 'number') return csv ? value : quantity(value);
  if (column.type === 'time') return dateTime(value as string);
  if (column.type === 'status') return statusLabel[String(value)] || value;
  if (column.type === 'shift') {
    const map: Record<number, string> = { 1: '00:00–08:00', 2: '08:00–16:00', 3: '16:00–24:00', 11: '白班 08:00–20:00', 12: '夜班 20:00–08:00' };
    return map[Number(value)] || String(value ?? '—');
  }
  return value ?? '—';
}
function progress(row:Row) { return Math.min(100,Math.round(100 * (Number(row.produced_kg) || 0) / (Number(row.planned_kg) || 1))); }
function fetchRows(key:Report,day:[string,string],page:number) {
  return stationGet<Page<Row>>('/reports/' + key,{from:day[0],to:day[1],page});
}
let loadVersion = 0;
async function load() {
  const version = ++loadVersion;
  loading.value = true;
  try {
    const res = await fetchRows(kind.value, days.value, page.value);
    if (version === loadVersion) {
      result.value = res;
      renderChart();
    }
  } finally {
    if (version === loadVersion) loading.value = false;
  }
}
watch(showChart, renderChart);
const onResize = () => chartInstance?.resize();
onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize);
  chartInstance?.dispose();
  chartInstance = null;
});
function search() { page.value = 1; return load(); }
function changeKind() {
  if (kind.value === 'PLAN') days.value = [stationDay(0),stationDay(6)];
  else if (days.value[1] > stationDay(0)) days.value = [stationDay(-6),stationDay(0)];
  return search();
}
onMounted(() => {
  void load();
  window.addEventListener('resize', onResize);
});

async function exportReport() {
  const key = kind.value, day = [...days.value] as [string,string], current = active.value;
  exporting.value = true;
  try {
    const rows = await allPages(page => fetchRows(key,day,page));
    downloadCsv(current.label, rows, current.columns.map(column => ({label:column.label,read:row=>display(row,column,true)})));
  } finally { exporting.value = false; }
}
async function openStocktake() {
  materials.value = (await mesGet<Catalog>('/catalog')).materials;
  form.value = {referenceNo:'',materialId:'',countedKg:undefined,note:''};
  visible.value = true;
}
async function saveStocktake() {
  if (saving.value) return;
  const value = form.value;
  if (!value.referenceNo || !value.materialId || value.countedKg == null || !value.note) { ElMessage.warning('请填齐盘库信息'); return; }
  try { await ElMessageBox.confirm('保存实盘结果并按差额追加库存调整流水。','确认盘库',{type:'warning'}); } catch { return; }
  saving.value = true;
  try {
    await stationSave('/stocktake',value);
    ElMessage.success('实盘已确认并入账');
    visible.value = false;
    await load();
  } finally { saving.value = false; }
}
</script>

<style scoped>
.hint{margin:4px 0 12px;color:var(--el-text-color-secondary)}
.report-chart{width:100%;height:260px;margin:8px 0 16px}
</style>
