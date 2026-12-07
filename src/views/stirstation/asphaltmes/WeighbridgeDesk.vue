<template>
  <section class="station-page">
    <TaskDetail v-if="taskId" :key="taskId" :task-id="taskId" initial-tab="tickets" @back="taskId = ''; load()" />
    <el-card v-else shadow="never" class="station-panel">
      <template #header><h1 class="station-page-title">地磅总调</h1></template>
      <el-tabs v-model="tab" @tab-change="reset">
        <el-tab-pane name="OUT" label="成品出厂" /><el-tab-pane name="IN" label="原料进厂" /><el-tab-pane name="PRINT" label="打印历史" />
      </el-tabs>
      <el-form inline @submit.prevent="search">
        <el-form-item label="查询">
          <el-input v-model.trim="q" :placeholder="tab === 'IN' ? '磅单、车牌、供应商、批号' : '磅单号、车牌等'" clearable />
        </el-form-item>
        <el-form-item v-if="tab !== 'PRINT'" label="状态">
          <el-select v-model="filter" style="width: 125px" @change="search">
            <el-option label="全部" value="" /><el-option label="未结案" value="ACTIVE" />
            <el-option label="已排队" value="QUEUED" />
            <el-option v-if="tab === 'IN'" label="待回皮" value="GROSSED" /><el-option v-else label="已录皮重" value="TARED" />
            <el-option :label="tab === 'IN' ? '待入库' : '待放行'" value="WEIGHED" />
            <el-option v-if="tab === 'IN'" label="已入库" value="RECEIVED" /><el-option v-else label="已放行" value="RELEASED" />
            <el-option label="已作废" value="CANCELLED" />
          </el-select>
        </el-form-item>
        <el-form-item label="登记日期">
          <el-date-picker v-model="days" type="daterange" popper-class="station-date-range" value-format="YYYY-MM-DD" start-placeholder="开始日期"
            end-placeholder="结束日期" @change="search" />
        </el-form-item>
        <el-form-item><el-button native-type="submit">查询</el-button></el-form-item>
        <el-form-item v-if="tab === 'IN'"><el-button v-hasPermi="['asphaltmes:weigh:inbound']" type="primary" @click="openInbound">新建进厂单</el-button></el-form-item>
        <el-form-item v-if="tab === 'OUT'"><el-button v-hasPermi="['asphaltmes:ticket:write']" type="primary" @click="openDispatch">档案派车</el-button></el-form-item>
        <el-form-item v-if="tab !== 'PRINT'">
          <el-button :disabled="!selected.length" @click="exportTickets(true)">导出选中</el-button>
          <el-button :loading="exporting" @click="exportTickets(false)">导出筛选结果</el-button>
        </el-form-item>
      </el-form>

      <el-table v-if="tab !== 'PRINT'" :key="tab" v-loading="loading" :data="tickets.rows" row-key="id" @selection-change="selected = $event">
        <el-table-column type="selection" width="48" />
        <el-table-column prop="ticket_no" label="磅单号" min-width="105" /><el-table-column prop="vehicle" label="车牌" min-width="100" />
        <el-table-column v-if="tab === 'IN'" prop="supplier" label="供应商" min-width="120" show-overflow-tooltip />
        <el-table-column v-if="tab === 'IN'" prop="lot_no" label="来料批号" min-width="100" />
        <el-table-column v-if="tab === 'OUT'" prop="order_no" label="生产单" min-width="120" />
        <el-table-column v-if="tab === 'OUT'" prop="fleet_name" label="车队" min-width="90" />
        <el-table-column :prop="tab === 'IN' ? 'material_name' : 'mix_name'" label="物料" min-width="100" />
        <el-table-column prop="gross_kg" label="毛重 kg" min-width="90" /><el-table-column prop="tare_kg" label="皮重 kg" min-width="90" />
        <el-table-column prop="net_kg" label="净重 kg" min-width="90" />
        <el-table-column label="采集来源" width="100"><template #default="{ row }">
          {{ row.tare_event_id || row.gross_event_id ? '设备' : row.tare_kg != null || row.gross_kg != null ? '人工' : '—' }}
        </template></el-table-column>
        <el-table-column label="状态" min-width="94"><template #default="{ row }">
          <el-tag>{{ tab === 'IN' && row.status === 'WEIGHED' ? '待入库' : label(row.status) }}</el-tag>
        </template></el-table-column>
        <el-table-column label="登记时间" min-width="148"><template #default="{ row }">{{ dateTime(row.created_at) }}</template></el-table-column>
        <el-table-column label="操作" :width="compact ? 84 : undefined" :min-width="compact ? undefined : 235" :fixed="compact ? 'right' : false">
          <template #default="{ row }">
            <StationRowActions :compact="compact">
              <el-button type="primary" link @click="showTicket(tab === 'IN' ? 'IN' : 'OUT', row.id)">磅单详情</el-button>
              <el-button v-if="row.status === 'QUEUED' && tab === 'IN'" v-hasPermi="['asphaltmes:weigh:inbound']" link type="primary" @click="openPlate(row,'IN')">更正车牌</el-button>
              <el-button v-if="row.status === 'QUEUED' && tab === 'OUT'" v-hasPermi="['asphaltmes:ticket:write']" link type="primary" @click="openPlate(row,'OUT')">更正车牌</el-button>
              <template v-if="tab === 'OUT'">
                <el-button v-if="row.status === 'QUEUED'" v-hasPermi="['asphaltmes:ticket:write']" type="primary" link @click="changeTicket(row,'OUT','OUT_TARE')">录皮重</el-button>
                <el-button v-if="row.status === 'TARED'" v-hasPermi="['asphaltmes:ticket:write']" type="primary" link @click="changeTicket(row,'OUT','OUT_GROSS')">录毛重</el-button>
                <el-button v-if="row.status === 'WEIGHED'" v-hasPermi="['asphaltmes:ticket:release']" type="success" link @click="openRelease(row)">放行</el-button>
                <el-button v-if="['QUEUED','TARED','WEIGHED'].includes(row.status)" v-hasPermi="['asphaltmes:ticket:write']" type="danger" link @click="changeTicket(row,'OUT','OUT_CANCEL')">作废</el-button>
                <el-button v-hasPermi="['asphaltmes:workbench:view']" type="primary" link @click="taskId = row.task_id">生产任务</el-button>
              </template>
              <template v-if="tab === 'IN'">
                <el-button v-if="row.status === 'QUEUED'" v-hasPermi="['asphaltmes:weigh:inbound']" type="primary" link @click="changeTicket(row,'IN','GROSS')">录毛重</el-button>
                <el-button v-if="row.status === 'GROSSED'" v-hasPermi="['asphaltmes:weigh:inbound']" type="primary" link @click="changeTicket(row,'IN','TARE')">录回皮</el-button>
                <el-button v-if="row.status === 'WEIGHED'" v-hasPermi="['asphaltmes:weigh:inbound']" type="success" link @click="changeTicket(row,'IN','receive')">确认入库</el-button>
                <el-button v-if="['QUEUED','GROSSED','WEIGHED'].includes(row.status)" v-hasPermi="['asphaltmes:weigh:inbound']" type="danger" link @click="changeTicket(row,'IN','cancel')">作废</el-button>
              </template>
            </StationRowActions>
          </template>
        </el-table-column>
      </el-table>
      <el-table v-else v-loading="loading" :data="issues.rows" :row-key="(r: PrintIssue) => `${r.direction}-${r.ticket_id}-${r.issue_no}`">
        <el-table-column label="方向" min-width="95"><template #default="{ row }">{{ label(row.direction) }}</template></el-table-column>
        <el-table-column prop="ticket_no" label="磅单号" min-width="110" />
        <el-table-column prop="vehicle" label="车牌" min-width="100" />
        <el-table-column prop="issue_no" label="第几次" width="87" />
        <el-table-column label="打印发起时间" min-width="145"><template #default="{ row }">{{ dateTime(row.issued_at) }}</template></el-table-column>
        <el-table-column prop="issued_by" label="操作员 ID" min-width="110" />
        <el-table-column prop="reason" label="补打原因" min-width="140" />
        <el-table-column label="操作" min-width="100"><template #default="{ row }">
          <el-button type="primary" link @click="showTicket(row.direction,row.ticket_id)">查看原单</el-button>
        </template></el-table-column>
      </el-table>
      <el-pagination v-if="total > 50" v-model:current-page="page" :page-size="50" :total="total" layout="prev,pager,next,total" @current-change="load()" />
    </el-card>

    <el-dialog class="station-dialog" v-model="entryVisible" :title="entryKind === 'IN' ? '新建进厂磅单' : '档案派车'" width="min(670px, 95vw)" append-to-body>
      <el-form id="scale-ticket-entry" label-position="top" @submit.prevent="saveEntry">
        <div class="fields">
          <el-form-item label="磅单号"><el-input v-model.trim="entry.ticketNo" maxlength="80" /></el-form-item>
          <template v-if="entryKind === 'IN'">
            <el-form-item label="接收设备"><el-select v-model="entry.facilityId" filterable>
              <el-option v-for="row in catalog.facilities" :key="row.id" :label="row.name" :value="row.id" />
            </el-select></el-form-item>
            <el-form-item label="供应商"><el-select v-model="entry.supplierCode" filterable>
              <el-option v-for="row in choices.SUPPLIER" :key="row.code" :label="row.name" :value="row.code" />
            </el-select></el-form-item>
            <el-form-item label="原料"><el-select v-model="entry.materialId" filterable>
              <el-option v-for="row in catalog.materials" :key="row.id" :label="row.name" :value="row.id" />
            </el-select></el-form-item>
            <el-form-item label="来料批号"><el-input v-model.trim="entry.lotNo" maxlength="100" /></el-form-item>
            <el-form-item label="车牌"><el-input v-model.trim="entry.vehicle" maxlength="32" /></el-form-item>
            <el-form-item label="司机"><el-input v-model.trim="entry.driver" maxlength="80" /></el-form-item>
          </template>
          <template v-else>
            <el-form-item label="生产任务"><el-select v-model="entry.taskId" filterable>
              <el-option v-for="row in running" :key="row.id" :label="row.order_no + ' · ' + row.project" :value="row.id" />
            </el-select></el-form-item>
            <el-form-item label="车辆"><el-select v-model="entry.vehicleCode" filterable @change="onVehicleChange">
              <el-option v-for="row in choices.VEHICLE" :key="row.code" :label="row.name" :value="row.code" />
            </el-select></el-form-item>
            <el-form-item label="司机"><el-select v-model="entry.driverCode" filterable>
              <el-option v-for="row in choices.DRIVER" :key="row.code" :label="row.name" :value="row.code" />
            </el-select></el-form-item>
            <el-form-item label="车队"><el-select v-model="entry.fleetCode" filterable clearable>
              <el-option v-for="row in choices.FLEET" :key="row.code" :label="row.name" :value="row.code" />
            </el-select></el-form-item>
            <el-form-item label="运价"><el-select v-model="entry.rateCode" filterable clearable>
              <el-option v-for="row in choices.RATE" :key="row.code" :label="row.name + ' · ' + row.rate_per_tonne + ' 元/吨'" :value="row.code" />
            </el-select></el-form-item>
          </template>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="entryVisible = false">返回</el-button>
        <el-button type="primary" native-type="submit" form="scale-ticket-entry" :loading="saving">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog class="station-dialog" v-model="action.visible" :title="actions[action.kind]" width="min(510px, 95vw)" append-to-body>
      <el-form label-position="top" @submit.prevent="saveAction">
        <p>{{ action.row?.ticket_no }} · {{ action.row?.vehicle }}</p>
        <el-form-item v-if="['GROSS', 'TARE', 'OUT_TARE', 'OUT_GROSS'].includes(action.kind)" label="重量（kg）">
          <el-input-number v-model="action.kg" :min="0.001" :step="0.001" :precision="3" />
        </el-form-item>
        <el-form-item v-else :label="action.kind === 'cancel' || action.kind === 'OUT_CANCEL' ? '作废原因' : '收料备注'">
          <el-input v-model.trim="action.note" type="textarea" maxlength="500" />
        </el-form-item>
        <el-button @click="action.visible = false">返回</el-button><el-button type="primary" native-type="submit" :loading="saving">确认</el-button>
      </el-form>
    </el-dialog>

    <el-dialog class="station-dialog" v-model="plateVisible" title="更正未称重磅单车牌" width="min(510px, 95vw)" append-to-body>
      <el-form label-position="top" @submit.prevent="savePlate">
        <el-form-item label="正确车牌"><el-input v-model.trim="plate.vehicle" maxlength="32" /></el-form-item>
        <el-form-item label="更正原因"><el-input v-model.trim="plate.reason" type="textarea" maxlength="500" /></el-form-item>
        <el-button @click="plateVisible = false">返回</el-button><el-button :loading="saving" type="primary" native-type="submit">保存更正</el-button>
      </el-form>
    </el-dialog>

    <el-dialog class="station-dialog" v-model="releaseVisible" title="出厂放行" width="min(760px, 95vw)" append-to-body>
      <p>{{ releaseTicket?.ticket_no }} · {{ releaseTicket?.vehicle }} · 净重 {{ quantity(releaseTicket?.net_kg) }} kg · 已选余量 {{ quantity(releaseSelectedKg) }} kg</p>
      <el-table :data="releaseBatches.rows" row-key="id" empty-text="暂无已质检合格盘次">
        <el-table-column label="选择" width="65">
          <template #default="{ row }">
            <el-checkbox :model-value="releaseSelected.has(row.id)" :disabled="Number(row.remaining_kg) <= 0" @change="toggleReleaseBatch(row)" />
          </template>
        </el-table-column>
        <el-table-column prop="batch_no" label="盘号" min-width="100" />
        <el-table-column label="出料时间" min-width="150"><template #default="{ row }">{{ dateTime(row.produced_at) }}</template></el-table-column>
        <el-table-column prop="report_no" label="质检报告" min-width="110" />
        <el-table-column label="可用 kg" min-width="95"><template #default="{ row }">{{ quantity(row.remaining_kg) }}</template></el-table-column>
      </el-table>
      <el-pagination v-if="releaseBatches.total > 50" v-model:current-page="releasePage" :page-size="50" :total="Number(releaseBatches.total)" layout="prev,pager,next,total" @current-change="loadReleaseBatches" />
      <template #footer>
        <el-button @click="releaseVisible = false">返回</el-button>
        <el-button type="success" :loading="saving" :disabled="releaseSelected.size === 0 || releaseSelectedKg + 0.0000001 < Number(releaseTicket?.net_kg)" @click="confirmRelease">确认放行</el-button>
      </template>
    </el-dialog>

    <el-dialog class="station-dialog" v-model="detailVisible" title="磅单详情" width="min(790px, 95vw)" append-to-body>
      <article v-if="detail" ref="paper" class="ticket">
        <h2>{{ direction === 'IN' ? '原料进厂磅单' : '沥青混合料出厂磅单' }}</h2>
        <dl>
          <dt>磅单号</dt><dd>{{ detail.ticket.ticket_no }}</dd><dt>状态</dt><dd>{{ ticketStatusLabel(direction, detail.ticket.status) }}</dd>
          <dt>车牌</dt><dd>{{ detail.ticket.vehicle }}</dd><dt>司机</dt><dd>{{ detail.ticket.driver || '—' }}</dd>
          <dt>{{ direction === 'IN' ? '供应商' : '客户' }}</dt><dd>{{ detail.ticket.supplier || detail.task?.customer }}</dd>
          <dt>{{ direction === 'IN' ? '来料批号' : '生产单' }}</dt><dd>{{ detail.ticket.lot_no || detail.task?.order_no }}</dd>
          <dt>物料</dt><dd>{{ detail.ticket.material_name || detail.task?.mix_name }}</dd><dt>设备</dt><dd>{{ detail.ticket.facility_name || detail.task?.facility_name }}</dd>
          <dt>毛重 kg</dt><dd>{{ quantity(detail.ticket.gross_kg) }}</dd><dt>皮重 kg</dt><dd>{{ quantity(detail.ticket.tare_kg) }}</dd>
          <dt>净重 kg</dt><dd>{{ quantity(detail.ticket.net_kg) }}</dd><dt>结案时间</dt><dd>{{ dateTime(detail.ticket.ended_at) }}</dd>
        </dl>
        <p v-if="detail.ticket.end_note || detail.ticket.cancel_note">{{ detail.ticket.end_note || detail.ticket.cancel_note }}</p>
        <table v-if="detail.allocations.length" class="ticket-allocations" role="table" aria-label="装载盘次">
          <thead><tr><th scope="col">盘号</th><th scope="col">出料时间</th><th scope="col">样品号</th><th scope="col">质检报告</th><th scope="col">装载 kg</th></tr></thead>
          <tbody role="rowgroup"><tr v-for="row in detail.allocations" :key="row.batch_id" role="row">
            <td role="cell" data-label="盘号">{{ row.batch_no }}</td>
            <td role="cell" data-label="出料时间">{{ dateTime(row.produced_at) }}</td>
            <td role="cell" data-label="样品号">{{ row.sample_no }}</td>
            <td role="cell" data-label="质检报告">{{ row.report_no }}</td>
            <td role="cell" data-label="装载 kg">{{ quantity(row.allocated_kg) }}</td>
          </tr></tbody>
        </table>
      </article>
      <el-table v-if="detail?.corrections.length" :data="detail.corrections">
        <el-table-column prop="original_vehicle" label="原车牌" min-width="95" />
        <el-table-column prop="corrected_vehicle" label="更正车牌" min-width="95" />
        <el-table-column prop="reason" label="更正原因" min-width="115" />
        <el-table-column label="时间" min-width="140"><template #default="{ row }">{{ dateTime(row.changed_at) }}</template></el-table-column>
      </el-table>
      <template #footer>
        <div v-if="detail && ['RECEIVED','RELEASED'].includes(detail.ticket.status)" style="display:flex;gap:8px;justify-content:flex-end;align-items:center;flex-wrap:wrap">
          <el-input v-if="detail.printIssueCount" v-model.trim="reprintReason" placeholder="填写补打原因" maxlength="500" style="width:260px" />
          <el-button v-hasPermi="['asphaltmes:weigh:print']" type="primary" :loading="saving" @click="print">{{ detail.printIssueCount ? '补打磅单' : '打印磅单' }}</el-button>
        </div>
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { ElMessage } from 'element-plus';
import StationRowActions from './StationRowActions.vue';
import { Batch, Catalog, dateTime, mesGet, mesSave, Page, quantity, statusLabel, Task } from '@/api/stirstation/asphaltmes';
import { allPages, Direction, DirectoryRow, downloadCsv, Kind, PrintIssue, printSheet, ScaleDetail, ScaleTicket,
  stationGet, stationLabel, stationSave } from '@/api/stirstation/asphaltmes/station';
import TaskDetail from './TaskDetail.vue';

const { width } = useWindowSize();
const compact = computed(() => width.value <= 650);

const route = useRoute();
const tab = ref<Direction | 'PRINT'>(route.query.direction === 'IN' ? 'IN' : 'OUT');
const direction = ref<Direction>('OUT'), filter = ref(route.query.status === 'ACTIVE' ? 'ACTIVE' : '');
const q = ref(''), page = ref(1), taskId = ref('');
const tickets = ref<Page<ScaleTicket>>({rows: [], total: 0}), issues = ref<Page<PrintIssue>>({rows: [], total: 0});
const total = computed(() => Number(tab.value === 'PRINT' ? issues.value.total : tickets.value.total));
const selected = ref<ScaleTicket[]>([]);
const days = ref<[string,string] | null>(null);
const plateVisible = ref(false);
const plate = reactive<{id:string; direction:Direction; vehicle:string; reason:string}>({id:'',direction:'IN',vehicle:'',reason:''});
const loading = ref(false), saving = ref(false), exporting = ref(false);
const detail = ref<ScaleDetail>(), detailVisible = ref(false), paper = ref<HTMLElement>(), reprintReason = ref('');
const releaseVisible = ref(false), releaseTicket = ref<ScaleTicket>(), releasePage = ref(1);
const releaseBatches = ref<Page<Batch>>({ rows: [], total: 0 });
const releaseSelected = reactive(new Map<string, number>());
const releaseSelectedKg = computed(() => [...releaseSelected.values()].reduce((sum, item) => sum + item, 0));
const entryVisible = ref(false), entryKind = ref<Direction>('IN');
const blankEntry = () => ({ticketNo: '', facilityId: '', supplierCode: '', materialId: '', lotNo: '', vehicle: '', driver: '',
  taskId: '', vehicleCode: '', driverCode: '', fleetCode: '', rateCode: ''});
const entry = ref(blankEntry());
const catalog = ref<Catalog>({facilities: [], materials: [], mixes: []});
const choices = reactive<Record<Kind, DirectoryRow[]>>({SUPPLIER: [], VEHICLE: [], DRIVER: [], FLEET: [], RATE: []});
const running = ref<Task[]>([]);
const actions = {
  GROSS: '登记进厂毛重', TARE: '登记回皮', receive: '确认原料入库', cancel: '作废进厂磅单',
  OUT_TARE: '登记出厂皮重', OUT_GROSS: '登记出厂毛重', OUT_CANCEL: '作废出厂磅单'
};
const action = reactive<{ visible: boolean; direction: Direction; kind: keyof typeof actions; row?: ScaleTicket; kg?: number; note: string }>(
  { visible: false, direction: 'IN', kind: 'GROSS', note: '' });
const label = (key: string) => stationLabel[key] || statusLabel[key] || key;
const ticketStatusLabel = (dir: Direction, status: string) => (dir === 'IN' && status === 'WEIGHED' ? '待入库' : label(status));

const ticketPage = (direction: Direction, current: number, status: string, query: string, range = days.value) =>
  stationGet<Page<ScaleTicket>>('/tickets', {direction, status, q: query, from:range?.[0], to:range?.[1], page: current});
let loadVersion = 0;
async function load(showLoading = true) {
  const version = ++loadVersion;
  loading.value = showLoading;
  try {
    if (tab.value === 'PRINT') {
      const rows = await stationGet<Page<PrintIssue>>('/prints', {q: q.value, from:days.value?.[0], to:days.value?.[1], page: page.value});
      if (version === loadVersion) issues.value = rows;
    } else {
      const rows = await ticketPage(tab.value, page.value, filter.value, q.value);
      if (version === loadVersion) tickets.value = rows;
    }
  } finally {
    if (version === loadVersion) loading.value = false;
  }
}
function search() { page.value = 1; return load(); }
function reset() { selected.value = []; filter.value = ''; q.value = ''; days.value = null; return search(); }
function syncQueryFromRoute() {
  let changed = false;
  if (route.query.direction === 'IN' || route.query.direction === 'OUT') {
    if (tab.value !== route.query.direction) {
      tab.value = route.query.direction;
      changed = true;
    }
  }
  if (typeof route.query.status === 'string') {
    const nextFilter = route.query.status === 'ACTIVE' ? 'ACTIVE' : '';
    if (filter.value !== nextFilter) {
      filter.value = nextFilter;
      changed = true;
    }
  }
  if (changed) {
    selected.value = [];
    page.value = 1;
    void load();
  }
}
watch(() => route.query, syncQueryFromRoute);
onMounted(load);
let refreshing = false;
const { pause: pausePolling, resume: resumePolling } = useIntervalFn(() => {
  if (tab.value !== 'PRINT' && document.visibilityState === 'visible' && navigator.onLine && !refreshing && !loading.value && !saving.value
    && !taskId.value && !entryVisible.value && !detailVisible.value && !action.visible && !plateVisible.value && !releaseVisible.value && !selected.value.length) {
    refreshing = true;
    void load(false).catch(() => { /* request interceptor reports errors */ }).finally(() => { refreshing = false; });
  }
}, 5000);
onActivated(() => {
  syncQueryFromRoute();
  resumePolling();
});
onDeactivated(() => {
  pausePolling();
});

function onVehicleChange(code: string) {
  const row = choices.VEHICLE.find(item => item.code === code);
  if (row?.fleet_code) {
    entry.value.fleetCode = row.fleet_code;
  }
}

async function directories(kinds: Kind[]) {
  await Promise.all(kinds.map(async kind => {
    choices[kind] = await allPages<DirectoryRow>(page => stationGet('/directory/' + kind, {active: true, page}));
  }));
}
async function openInbound() {
  const [result] = await Promise.all([mesGet<Catalog>('/catalog'), directories(['SUPPLIER'])]);
  catalog.value = result;
  entry.value = blankEntry();
  entryKind.value = 'IN';
  entryVisible.value = true;
}
async function openDispatch() {
  const [result] = await Promise.all([allPages<Task>(page => mesGet('/tasks', {status: 'RUNNING', page})),
    directories(['VEHICLE','DRIVER','FLEET','RATE'])]);
  running.value = result;
  entry.value = blankEntry();
  entryKind.value = 'OUT';
  entryVisible.value = true;
}
async function saveEntry() {
  if (saving.value) return;
  const x = entry.value;
  const inbound = entryKind.value === 'IN';
  const fields = inbound ? {ticketNo:x.ticketNo, facilityId:x.facilityId, supplierCode:x.supplierCode, materialId:x.materialId,
    lotNo:x.lotNo, vehicle:x.vehicle, driver:x.driver || undefined}
    : {ticketNo:x.ticketNo, taskId:x.taskId, vehicleCode:x.vehicleCode, driverCode:x.driverCode,
      fleetCode:x.fleetCode || undefined, rateCode:x.rateCode || undefined};
  if (Object.values(fields).some(value => value === '')) { ElMessage.warning('请填写磅单所需字段'); return; }
  if (!inbound && x.rateCode && !x.fleetCode) { ElMessage.warning('选择运价时必须绑定车队'); return; }
  saving.value = true;
  try {
    await stationSave(inbound ? '/inbound' : '/dispatch', fields);
    ElMessage.success(inbound ? '进厂磅单已登记' : '派车单已登记');
    entryVisible.value = false;
    await load();
  } finally { saving.value = false; }
}
function changeTicket(row: ScaleTicket, dir: Direction, kind: keyof typeof actions) {
  Object.assign(action, { visible: true, direction: dir, kind, row, kg: undefined, note: '' });
}
async function saveAction() {
  if (!action.row || saving.value) return;
  const weighed = ['GROSS', 'TARE', 'OUT_TARE', 'OUT_GROSS'].includes(action.kind);
  const needNote = action.kind === 'cancel' || action.kind === 'OUT_CANCEL';
  if ((weighed && !action.kg) || (needNote && !action.note)) { ElMessage.warning('请补齐称量值或作废原因'); return; }
  saving.value = true;
  try {
    if (action.direction === 'IN') {
      await stationSave('/inbound/' + action.row.id + (weighed ? '/weight/' : '/') + action.kind,
        weighed ? {kg: action.kg} : {note: action.note});
    } else {
      const pathMap = { OUT_TARE: '/tare', OUT_GROSS: '/gross', OUT_CANCEL: '/cancel' } as Record<string, string>;
      await mesSave('/tasks/' + action.row.task_id + '/tickets/' + action.row.id + pathMap[action.kind],
        weighed ? {kg: action.kg} : {note: action.note});
    }
    ElMessage.success('操作成功');
    action.visible = false;
    await load();
  } finally { saving.value = false; }
}
function openPlate(row:ScaleTicket, kind:Direction) {
  Object.assign(plate, {id:row.id, direction:kind, vehicle:row.vehicle, reason:''});
  plateVisible.value = true;
}
async function savePlate() {
  if (saving.value) return;
  if (!plate.vehicle || !plate.reason) { ElMessage.warning('请填写更正车牌及原因'); return; }
  saving.value = true;
  try {
    await stationSave('/tickets/' + plate.direction + '/' + plate.id + '/plate',{vehicle:plate.vehicle,reason:plate.reason});
    ElMessage.success('车牌已更正');
    plateVisible.value = false;
    await load();
  } finally { saving.value = false; }
}
async function loadReleaseBatches() {
  if (!releaseTicket.value?.task_id) return;
  releaseBatches.value = await mesGet<Page<Batch>>('/tasks/' + releaseTicket.value.task_id + '/batches', { quality: 'PASS', page: releasePage.value });
}
async function openRelease(row: ScaleTicket) {
  releaseTicket.value = row;
  releasePage.value = 1;
  releaseSelected.clear();
  await loadReleaseBatches();
  releaseVisible.value = true;
}
function toggleReleaseBatch(row: Batch) {
  if (releaseSelected.has(row.id)) releaseSelected.delete(row.id);
  else if (releaseSelected.size < 100) releaseSelected.set(row.id, Number(row.remaining_kg));
  else ElMessage.warning('单张磅单最多选择 100 个盘次');
}
async function confirmRelease() {
  if (!releaseTicket.value?.task_id || saving.value) return;
  saving.value = true;
  try {
    await mesSave('/tasks/' + releaseTicket.value.task_id + '/tickets/' + releaseTicket.value.id + '/release', { batchIds: [...releaseSelected.keys()] });
    ElMessage.success('出厂已放行');
    releaseVisible.value = false;
    await load();
  } finally { saving.value = false; }
}
async function showTicket(kind: Direction, id: string) {
  direction.value = kind;
  reprintReason.value = '';
  detail.value = await stationGet('/tickets/' + kind + '/' + id);
  detailVisible.value = true;
}
async function print() {
  if (!paper.value || !detail.value || saving.value) return;
  const note = detail.value.printIssueCount ? reprintReason.value.trim() : '';
  if (detail.value.printIssueCount && !note) {
    ElMessage.warning('补打磅单请先填写补打原因');
    return;
  }
  const popup = window.open('', '_blank', 'popup,width=850,height=720');
  if (!popup) { ElMessage.warning('请允许打开打印窗口'); return; }
  saving.value = true;
  try {
    const response = await stationSave<{issueNo: number}>('/tickets/' + direction.value + '/' + detail.value.ticket.id + '/print', {note});
    detail.value.printIssueCount = response.issueNo;
    reprintReason.value = '';
    printSheet(popup, paper.value, direction.value === 'IN' ? '原料进厂磅单' : '沥青混合料出厂磅单', response.issueNo);
    if (tab.value === 'PRINT') await load();
  } catch {
    popup.close();
  } finally { saving.value = false; }
}
async function exportTickets(onlySelected: boolean) {
  if (tab.value === 'PRINT') return;
  const kind = tab.value, status = filter.value, query = q.value, range = days.value;
  exporting.value = true;
  try {
    const rows = onlySelected ? selected.value : await allPages(n => ticketPage(kind, n, status, query, range));
    downloadCsv(kind === 'IN' ? '原料进厂磅单' : '成品出厂磅单', rows, [
      {label:'磅单号',read:r=>r.ticket_no}, {label:'车牌',read:r=>r.vehicle}, {label:'司机',read:r=>r.driver},
      {label:'物料',read:r=>r.material_name || r.mix_name}, {label:'来料批号',read:r=>r.lot_no},
      {label:'供应商',read:r=>r.supplier}, {label:'生产单号',read:r=>r.order_no}, {label:'车队',read:r=>r.fleet_name},
      {label:'毛重 kg',read:r=>r.gross_kg}, {label:'皮重 kg',read:r=>r.tare_kg}, {label:'净重 kg',read:r=>r.net_kg},
      {label:'状态',read:r=>ticketStatusLabel(kind, r.status)}, {label:'结案时间',read:r=>r.ended_at}
    ]);
  } finally { exporting.value = false; }
}
</script>

<style scoped>
.fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:0 14px; }
.fields :deep(.el-select) {width:100%}
.ticket dl {display:grid;grid-template-columns:auto 1fr auto 1fr;gap:8px 12px;margin:12px 0}
.ticket dd {margin:0}
.ticket table {border-collapse:collapse;width:100%}
.ticket th,.ticket td {border:1px solid var(--el-border-color);padding:6px;text-align:left}
@media(max-width:600px){.fields{grid-template-columns:1fr}.ticket dl{grid-template-columns:auto 1fr}}
</style>
