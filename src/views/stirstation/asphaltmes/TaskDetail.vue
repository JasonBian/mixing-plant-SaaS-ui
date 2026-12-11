<template>
  <section v-if="detail" v-loading="loading" class="task station-panel">
    <header class="task-header">
      <div>
        <el-button link type="primary" @click="emit('back')">返回任务列表</el-button>
        <h2>{{ detail.task.order_no }} · {{ detail.task.project }}</h2>
        <p>{{ detail.task.customer }} · {{ detail.task.destination }}</p>
        <p>{{ detail.task.facility_name }} · {{ detail.task.mix_name }} · {{ detail.task.recipe_code }} 第 {{ detail.task.recipe_revision }} 版</p>
      </div>
      <div class="actions">
        <el-tag>{{ statusLabel[detail.task.status] }}</el-tag>
        <el-button v-if="detail.task.status === 'PLANNED'" v-hasPermi="['asphaltmes:task:write']" type="primary" :loading="saving" @click="start">确认开工</el-button>
        <el-button v-if="detail.task.status === 'PLANNED'" v-hasPermi="['asphaltmes:task:write']" @click="open('cancelTask')">取消任务</el-button>
        <el-button v-if="running" v-hasPermi="['asphaltmes:task:write']" @click="open('finish')">完工结算</el-button>
        <el-button @click="refresh">刷新</el-button>
      </div>
    </header>

    <dl class="metrics">
      <div><dt>计划 kg</dt><dd>{{ quantity(detail.task.planned_kg) }}</dd></div>
      <div><dt>实产 kg</dt><dd>{{ quantity(detail.totals.produced_kg) }}</dd></div>
      <div><dt>已放行 kg</dt><dd>{{ quantity(detail.totals.shipped_kg) }}</dd></div>
      <div><dt>合格待发 kg</dt><dd>{{ quantity(detail.totals.unshipped_kg) }}</dd></div>
      <div><dt>不合格 kg</dt><dd>{{ quantity(detail.totals.rejected_kg) }}</dd></div>
      <div><dt>待质检盘次</dt><dd>{{ detail.totals.pending_count }}</dd></div>
    </dl>
    <el-alert v-if="detail.task.end_note" :title="detail.task.end_note" type="info" :closable="false" class="mb-3" />

    <el-tabs v-model="workTab">
      <el-tab-pane name="batches" label="生产盘次与质检">
        <div class="actions row-tools">
          <el-select v-model="quality" style="width: 140px" aria-label="质检状态" @change="batchPage = 1; loadBatches()">
            <el-option label="全部盘次" value="" /><el-option label="待质检" value="PENDING" />
            <el-option label="质检合格" value="PASS" /><el-option label="质检不合格" value="FAIL" />
          </el-select>
          <el-button v-if="running" v-hasPermi="['asphaltmes:batch:write']" type="primary" @click="open('batch')">人工录入盘次</el-button>
          <el-button v-if="running" v-hasPermi="['asphaltmes:quality:write']" type="success" plain :disabled="!pickedBatches.length" @click="open('inspectBatch')">
            批量抽检质检（{{ pickedBatches.length }}）
          </el-button>
        </div>
        <el-table :data="batches.rows" row-key="id" empty-text="暂无盘次" @selection-change="pickedBatches = $event">
          <el-table-column v-if="running" type="selection" width="46" :selectable="(row: Batch) => !row.result" />
          <el-table-column prop="batch_no" label="盘号" min-width="116" />
          <el-table-column label="出料时间" min-width="156"><template #default="{ row }">{{ dateTime(row.produced_at) }}</template></el-table-column>
          <el-table-column label="出料 kg" min-width="100"><template #default="{ row }">{{ quantity(row.output_kg) }}</template></el-table-column>
          <el-table-column prop="temperature" label="温度 ℃" width="95" />
          <el-table-column label="过程判定" width="105">
            <template #default="{ row }"><el-tag :type="row.process_pass ? 'success' : 'danger'">{{ row.process_pass ? '在限值内' : '超限' }}</el-tag></template>
          </el-table-column>
          <el-table-column label="质检结论" width="105">
            <template #default="{ row }">
              <el-tag :type="row.result === 'PASS' ? 'success' : row.result === 'FAIL' ? 'danger' : 'info'">{{ statusLabel[row.result || 'PENDING'] }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="未分配 kg" min-width="108"><template #default="{ row }">{{ quantity(row.remaining_kg) }}</template></el-table-column>
          <el-table-column label="操作" :width="compact ? 84 : 134" :fixed="compact ? 'right' : false">
            <template #default="{ row }">
              <StationRowActions :compact="compact">
                <el-button link type="primary" @click="showBatch(row)">详情</el-button>
                <el-button v-if="running && !row.result" v-hasPermi="['asphaltmes:quality:write']" link type="primary" @click="open('inspect', row)">质检</el-button>
              </StationRowActions>
            </template>
          </el-table-column>
        </el-table>
        <el-pagination v-if="batches.total > 50" v-model:current-page="batchPage" :page-size="50" :total="Number(batches.total)" layout="prev, pager, next, total" @current-change="loadBatches" />
      </el-tab-pane>
      <el-tab-pane name="tickets" label="车辆调度与出厂">
        <div class="actions row-tools">
          <el-button v-if="running" v-hasPermi="['asphaltmes:ticket:write']" type="primary" @click="open('queue')">派车排队</el-button>
        </div>
        <el-table :data="tickets.rows" row-key="id" empty-text="暂无磅单">
          <el-table-column prop="ticket_no" label="磅单号" min-width="112" /><el-table-column prop="vehicle" label="车牌" min-width="108" />
          <el-table-column prop="driver" label="司机" min-width="88" />
          <el-table-column label="皮重 kg" min-width="95"><template #default="{ row }">{{ quantity(row.tare_kg) }}</template></el-table-column>
          <el-table-column label="毛重 kg" min-width="95"><template #default="{ row }">{{ quantity(row.gross_kg) }}</template></el-table-column>
          <el-table-column label="净重 kg" min-width="95"><template #default="{ row }">{{ quantity(row.net_kg) }}</template></el-table-column>
          <el-table-column label="状态" width="96"><template #default="{ row }"><el-tag>{{ statusLabel[row.status] }}</el-tag></template></el-table-column>
          <el-table-column label="操作" :width="compact ? 84 : undefined" :min-width="compact ? undefined : 190" :fixed="compact ? 'right' : false">
            <template #default="{ row }">
              <StationRowActions :compact="compact">
                <el-button link type="primary" @click="showTicket(row)">{{ row.status === 'RELEASED' ? '出厂单' : '详情' }}</el-button>
                <el-button v-if="running && row.status === 'QUEUED'" v-hasPermi="['asphaltmes:ticket:write']" link type="primary" @click="open('tare', row)">录皮重</el-button>
                <el-button v-if="running && row.status === 'TARED'" v-hasPermi="['asphaltmes:ticket:write']" link type="primary" @click="open('gross', row)">录毛重</el-button>
                <el-button v-if="running && row.status === 'WEIGHED'" v-hasPermi="['asphaltmes:ticket:release']" link type="success" @click="openRelease(row)">放行</el-button>
                <el-button v-if="running && ['QUEUED','TARED','WEIGHED'].includes(row.status)" v-hasPermi="['asphaltmes:ticket:write']" link type="danger" @click="open('cancelTicket', row)">作废</el-button>
              </StationRowActions>
            </template>
          </el-table-column>
        </el-table>
        <el-pagination v-if="tickets.total > 50" v-model:current-page="ticketPage" :page-size="50" :total="Number(tickets.total)" layout="prev, pager, next, total" @current-change="loadTickets" />
      </el-tab-pane>
    </el-tabs>

    <el-dialog class="station-dialog" v-model="action.visible" :title="titles[action.kind]" width="min(690px, 95vw)" append-to-body>
      <el-form label-position="top" @submit.prevent="submit">
        <template v-if="action.kind === 'batch'">
          <div class="form-grid">
            <el-form-item label="设备盘号"><el-input v-model.trim="form.batchNo" maxlength="80" /></el-form-item>
            <el-form-item label="出料时间（北京时间）">
              <el-date-picker v-model="form.producedAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" />
            </el-form-item>
            <el-form-item label="出料重量（kg）"><el-input-number v-model="form.outputKg" :min="0.001" :step="0.001" :precision="3" /></el-form-item>
            <el-form-item :label="'出料温度（℃），限值 ' + detail.recipe.temp_min + '–' + detail.recipe.temp_max">
              <el-input-number v-model="form.temperature" :min="-50" :max="500" :step="0.01" :precision="2" />
            </el-form-item>
          </div>
          <div class="form-grid">
            <el-form-item v-for="reading in form.readings" :key="reading.bin" :label="reading.bin + ' · ' + reading.name + '（kg）'">
              <el-input-number v-model="reading.actualKg" :min="0" :step="0.001" :precision="3" />
            </el-form-item>
          </div>
        </template>
        <template v-else-if="action.kind === 'inspect' || action.kind === 'inspectBatch'">
          <el-alert v-if="action.kind === 'inspect' && !action.batch?.process_pass" title="本盘次过程实测超限，仅可登记不合格。" type="warning" :closable="false" />
          <el-alert v-else-if="action.kind === 'inspectBatch'"
            :title="`已选 ${pickedBatches.length} 个待检盘次，将统一登记同一份抽检样品与报告结论。` + (pickedHasFail ? '（含过程超限盘次，仅可判不合格）' : '')"
            :type="pickedHasFail ? 'warning' : 'info'" :closable="false" />
          <div class="form-grid">
            <el-form-item label="样品编号"><el-input v-model.trim="form.sampleNo" maxlength="80" /></el-form-item>
            <el-form-item label="质检报告编号"><el-input v-model.trim="form.reportNo" maxlength="120" /></el-form-item>
          </div>
          <el-form-item label="质检结论">
            <el-radio-group v-model="form.result">
              <el-radio value="PASS" :disabled="action.kind === 'inspect' ? !action.batch?.process_pass : pickedHasFail">合格</el-radio>
              <el-radio value="FAIL">不合格</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="质检报告附件（选填，支持上传 PDF/图片或粘贴链接）">
            <div style="display: flex; gap: 8px; width: 100%; align-items: center;">
              <el-input v-model.trim="form.attachmentUrl" maxlength="500" placeholder="https://... 或点击右侧上传" />
              <el-upload
                :action="ossUploadUrl"
                :headers="ossHeaders"
                :show-file-list="false"
                accept=".pdf,.jpg,.jpeg,.png"
                :before-upload="beforeUploadAttachment"
                :on-success="onAttachmentUploaded"
                :on-error="onAttachmentError"
              >
                <el-button :loading="uploadingAttachment">上传附件</el-button>
              </el-upload>
            </div>
          </el-form-item>
          <el-form-item label="检验依据或不合格处置"><el-input v-model.trim="form.note" type="textarea" maxlength="500" show-word-limit /></el-form-item>
        </template>
        <div v-else-if="action.kind === 'queue'" class="form-grid">
          <el-form-item label="磅单号"><el-input v-model.trim="form.ticketNo" maxlength="80" /></el-form-item>
          <el-form-item label="车牌"><el-input v-model.trim="form.vehicle" maxlength="32" /></el-form-item>
          <el-form-item label="司机"><el-input v-model.trim="form.driver" maxlength="80" /></el-form-item>
        </div>
        <el-form-item v-else-if="action.kind === 'tare' || action.kind === 'gross'" :label="titles[action.kind] + '（kg）'">
          <el-input-number v-model="form.kg" :min="0.001" :step="0.001" :precision="3" />
        </el-form-item>
        <el-form-item v-else :label="action.kind === 'finish' ? '计划差异、余料及不合格处置' : '原因'">
          <el-input v-model.trim="form.note" type="textarea" maxlength="500" show-word-limit />
        </el-form-item>
        <div class="actions dialog-actions">
          <el-button @click="action.visible = false">返回</el-button>
          <el-button :type="action.kind.startsWith('cancel') ? 'danger' : 'primary'" native-type="submit" :loading="saving">确认</el-button>
        </div>
      </el-form>
    </el-dialog>

    <el-dialog class="station-dialog" v-model="releaseVisible" title="出厂放行" width="min(760px, 95vw)" append-to-body>
      <p>{{ releaseTicket?.vehicle }} · 净重 {{ quantity(releaseTicket?.net_kg) }} kg · 已选余量 {{ quantity(selectedKg) }} kg</p>
      <el-table class="release-batches" :data="releaseBatches.rows" row-key="id" empty-text="暂无合格盘次">
        <el-table-column label="选择" :width="compact ? 68 : 65">
          <template #default="{ row }">
            <el-checkbox :aria-label="'选择盘次 ' + row.batch_no" :model-value="selected.has(row.id)" :disabled="Number(row.remaining_kg) <= 0" @change="select(row)" />
          </template>
        </el-table-column>
        <el-table-column prop="batch_no" label="盘号" min-width="100">
          <template #default="{ row }">
            {{ row.batch_no }}
            <div v-if="compact" class="release-batch-meta">
              <span>报告 {{ row.report_no }}</span>
              <span>{{ dateTime(row.produced_at) }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column v-if="!compact" label="出料时间" min-width="155"><template #default="{ row }">{{ dateTime(row.produced_at) }}</template></el-table-column>
        <el-table-column v-if="!compact" prop="report_no" label="质检报告" min-width="105" />
        <el-table-column label="可用 kg" :min-width="compact ? 76 : 95"><template #default="{ row }">{{ quantity(row.remaining_kg) }}</template></el-table-column>
      </el-table>
      <el-pagination v-if="releaseBatches.total > 50" v-model:current-page="releasePage" :page-size="50" :total="Number(releaseBatches.total)" layout="prev, pager, next, total" @current-change="loadRelease" />
      <div class="actions dialog-actions">
        <el-button @click="releaseVisible = false">返回</el-button>
        <el-button type="success" :loading="saving" :disabled="selected.size === 0 || selectedKg + 0.0000001 < Number(releaseTicket?.net_kg)" @click="release">确认放行</el-button>
      </div>
    </el-dialog>

    <el-dialog class="station-dialog" v-model="batchVisible" title="盘次溯源" width="min(900px, 95vw)" append-to-body>
      <template v-if="batchDetail">
        <p>{{ batchDetail.batch_no }} · {{ statusLabel[batchDetail.source] }} · {{ dateTime(batchDetail.produced_at) }}</p>
        <p>事件编号 {{ batchDetail.event_id }}</p>
        <p>出料 {{ quantity(batchDetail.output_kg) }} kg · 温度 {{ batchDetail.temperature }} ℃ · 限值 {{ detail.recipe.temp_min }}–{{ detail.recipe.temp_max }} ℃</p>
        <p v-if="batchDetail.result">质检 {{ statusLabel[batchDetail.result] }} · 样品 {{ batchDetail.sample_no }} · 报告 {{ batchDetail.report_no }} · {{ dateTime(batchDetail.inspected_at) }}</p>
        <p v-if="batchDetail.attachment_url">报告附件：<a :href="batchDetail.attachment_url" target="_blank" rel="noopener noreferrer">{{ batchDetail.attachment_url }}</a></p>
        <p v-if="batchDetail.inspection_note">{{ batchDetail.inspection_note }}</p>
        <el-table :data="batchDetail.readings" size="small">
          <el-table-column prop="bin" label="仓号" min-width="72" /><el-table-column prop="materialName" label="原料" min-width="100" />
          <el-table-column prop="actualKg" label="实称 kg" min-width="95" /><el-table-column prop="targetPct" label="目标 %" min-width="95" />
          <el-table-column prop="actualPct" label="实测 %" min-width="95" /><el-table-column prop="deviationPct" label="偏差百分点" min-width="95" />
          <el-table-column prop="tolerancePct" label="容许百分点" min-width="95" />
          <el-table-column label="判定" min-width="72"><template #default="{ row }">{{ row.pass ? '正常' : '超限' }}</template></el-table-column>
        </el-table>
      </template>
    </el-dialog>

    <el-dialog class="station-dialog" v-model="ticketVisible" :title="printed?.ticket.status === 'RELEASED' ? '出厂单' : '磅单详情'" width="min(770px, 95vw)" append-to-body>
      <article v-if="printed" ref="printSheet" class="ticket-sheet">
        <h2>{{ printed.ticket.status === 'RELEASED' ? '沥青混合料出厂单' : '沥青混合料磅单' }}</h2>
        <dl>
          <dt>磅单号</dt><dd>{{ printed.ticket.ticket_no }}</dd><dt>状态</dt><dd>{{ statusLabel[printed.ticket.status] }}</dd>
          <dt>生产单号</dt><dd>{{ detail.task.order_no }}</dd><dt>工程</dt><dd>{{ detail.task.project }}</dd>
          <dt>客户</dt><dd>{{ detail.task.customer }}</dd><dt>施工部位</dt><dd>{{ detail.task.destination }}</dd>
          <dt>生产设备</dt><dd>{{ detail.task.facility_name }}</dd><dt>混合料</dt><dd>{{ detail.task.mix_name }}</dd>
          <dt>车牌</dt><dd>{{ printed.ticket.vehicle }}</dd><dt>司机</dt><dd>{{ printed.ticket.driver }}</dd>
          <dt>皮重 kg</dt><dd>{{ quantity(printed.ticket.tare_kg) }}</dd><dt>毛重 kg</dt><dd>{{ quantity(printed.ticket.gross_kg) }}</dd>
          <dt>净重 kg</dt><dd>{{ quantity(printed.ticket.net_kg) }}</dd><dt>结案时间</dt><dd>{{ dateTime(printed.ticket.ended_at) }}</dd>
        </dl>
        <p v-if="printed.ticket.cancel_note">作废原因 {{ printed.ticket.cancel_note }}</p>
        <table v-if="printed.allocations.length" class="ticket-allocations" role="table" aria-label="装载盘次">
          <thead><tr><th scope="col">盘号</th><th scope="col">出料时间</th><th scope="col">样品号</th><th scope="col">质检报告</th><th scope="col">装载 kg</th></tr></thead>
          <tbody role="rowgroup"><tr v-for="item in printed.allocations" :key="item.batch_id" role="row">
            <td role="cell" data-label="盘号">{{ item.batch_no }}</td>
            <td role="cell" data-label="出料时间">{{ dateTime(item.produced_at) }}</td>
            <td role="cell" data-label="样品号">{{ item.sample_no }}</td>
            <td role="cell" data-label="质检报告">{{ item.report_no }}</td>
            <td role="cell" data-label="装载 kg">{{ quantity(item.allocated_kg) }}</td>
          </tr></tbody>
        </table>
      </article>
      <div v-if="printed?.ticket.status === 'RELEASED'" class="actions dialog-actions">
        <el-input v-if="printed.printIssueCount" v-model.trim="reprintReason" placeholder="填写补打原因" maxlength="500" style="width: 240px" />
        <el-button v-if="printed.printIssueCount == null" v-hasPermi="['asphaltmes:weigh:print']" type="primary" @click="print">打印出厂单</el-button>
        <el-button v-else v-hasPermi="['asphaltmes:weigh:print']" type="primary" :loading="saving" @click="print">
          {{ printed.printIssueCount ? '补打出厂单' : '打印出厂单' }}
        </el-button>
      </div>
    </el-dialog>
  </section>
  <el-skeleton v-else-if="loading" :rows="6" animated />
  <el-empty v-else description="无法加载生产任务"><el-button @click="emit('back')">返回</el-button><el-button @click="refresh">重新加载</el-button></el-empty>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus';
import StationRowActions from './StationRowActions.vue';
import { Batch, dateTime, mesGet, mesSave, Page, quantity, statusLabel, TaskDetail, Ticket, TicketDetail } from '@/api/stirstation/asphaltmes';

import { printSheet as renderPrintSheet, stationSave } from '@/api/stirstation/asphaltmes/station';
import { globalHeaders } from '@/utils/request';

const ossUploadUrl = (import.meta.env.VITE_APP_BASE_API || '') + '/resource/oss/upload';
const ossHeaders = computed(() => globalHeaders());
const uploadingAttachment = ref(false);

function beforeUploadAttachment(file: File) {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!['pdf', 'jpg', 'jpeg', 'png'].includes(ext)) {
    ElMessage.error('仅支持上传 PDF、JPG、PNG 格式的质检报告');
    return false;
  }
  if (file.size > 10 * 1024 * 1024) {
    ElMessage.error('附件大小不能超过 10 MB');
    return false;
  }
  uploadingAttachment.value = true;
  return true;
}

function onAttachmentUploaded(res: { code?: number; data?: { url?: string }; msg?: string }) {
  uploadingAttachment.value = false;
  if (res?.code === 200 && res.data?.url) {
    form.value.attachmentUrl = res.data.url;
    ElMessage.success('附件已上传');
  } else {
    ElMessage.error(res?.msg || '附件上传失败，请检查 OSS 配置');
  }
}

function onAttachmentError() {
  uploadingAttachment.value = false;
  ElMessage.error('附件上传失败，请确认已配置 OSS 存储');
}

const { width } = useWindowSize();
const compact = computed(() => width.value <= 650);

const props = defineProps<{ taskId: string; initialTab?: 'tickets' | 'batches' }>();
const workTab = ref(props.initialTab ?? 'batches');
const emit = defineEmits<{ back: [] }>();
const detail = ref<TaskDetail>();
const running = computed(() => detail.value?.task.status === 'RUNNING');
const path = '/tasks/' + props.taskId;
const loading = ref(false);
const saving = ref(false);
const batchPage = ref(1), ticketPage = ref(1), releasePage = ref(1);
const batches = ref<Page<Batch>>({ rows: [], total: 0 }), tickets = ref<Page<Ticket>>({ rows: [], total: 0 });
const quality = ref('');
const titles = {
  batch: '人工录入盘次', inspect: '登记质检结论', inspectBatch: '批量抽检质检', queue: '派车排队', tare: '登记皮重', gross: '登记毛重',
  cancelTicket: '作废磅单', cancelTask: '取消任务', finish: '完成生产任务'
};
type Action = keyof typeof titles;
const action = reactive<{ visible: boolean; kind: Action; batch?: Batch; ticket?: Ticket }>({ visible: false, kind: 'batch' });
const pickedBatches = ref<Batch[]>([]);
const pickedHasFail = computed(() => pickedBatches.value.some((row) => !row.process_pass));
interface WorkForm {
  batchNo?: string; producedAt?: string; outputKg?: number; temperature?: number; note: string;
  sampleNo?: string; reportNo?: string; attachmentUrl?: string; result?: 'PASS' | 'FAIL'; ticketNo?: string; vehicle?: string; driver?: string; kg?: number;
  eventId?: string; readings: { bin: string; name?: string; actualKg?: number }[];
}
const form = ref<WorkForm>({ note: '', readings: [] });
const batchVisible = ref(false), ticketVisible = ref(false), releaseVisible = ref(false);
const batchDetail = ref<Batch>(), printed = ref<TicketDetail>(), releaseTicket = ref<Ticket>();
const releaseBatches = ref<Page<Batch>>({ rows: [], total: 0 });
const selected = reactive(new Map<string, number>());
const selectedKg = computed(() => [...selected.values()].reduce((sum, item) => sum + item, 0));
const printSheet = ref<HTMLElement>();

async function loadBatches() { batches.value = await mesGet(path + '/batches', { quality: quality.value, page: batchPage.value }); }
async function loadTickets() { tickets.value = await mesGet(path + '/tickets', { page: ticketPage.value }); }
async function refresh() {
  loading.value = true;
  try {
    const [result] = await Promise.all([mesGet<TaskDetail>(path), loadBatches(), loadTickets()]);
    detail.value = result;
  } finally { loading.value = false; }
}
onMounted(refresh);

async function start() {
  try { await ElMessageBox.confirm('开工后设备将使用当前任务绑定的配合比版本。', '确认开工', { type: 'warning' }); }
  catch { return; }
  await update(path + '/start');
}
function open(kind: Action, row?: Batch | Ticket) {
  Object.assign(action, { kind, visible: true, batch: kind === 'inspect' ? row : undefined, ticket: kind !== 'inspect' ? row : undefined });
  form.value = { note: '', readings: [] };
  if (kind === 'batch') {
    const token = crypto.getRandomValues(new Uint32Array(4)).join('-');
    form.value.eventId = 'manual:' + token;
    form.value.readings = (detail.value?.recipe.components || []).map((item) => ({ bin: item.bin, name: item.materialName }));
  }
}
async function update(url: string, payload?: object) {
  if (saving.value) return;
  saving.value = true;
  try {
    await mesSave(url, payload);
    action.visible = false;
    releaseVisible.value = false;
    ElMessage.success('已保存');
    await refresh();
  } finally { saving.value = false; }
}
function submit() {
  const f = form.value;
  const ticket = path + '/tickets/' + action.ticket?.id;
  const missing = () => ElMessage.warning('请填写必需字段');
  switch (action.kind) {
    case 'batch':
      if (!f.batchNo || !f.producedAt || !f.outputKg || f.temperature == null || f.readings.some((row) => row.actualKg == null)) return missing();
      return update(path + '/batches', { eventId: f.eventId, batchNo: f.batchNo, producedAt: f.producedAt + '+08:00',
        outputKg: f.outputKg, temperature: f.temperature, readings: f.readings.map(({ bin, actualKg }) => ({ bin, actualKg })) });
    case 'inspect':
      if (!f.sampleNo || !f.reportNo || !f.result || !f.note) return missing();
      return update(path + '/batches/' + action.batch?.id + '/inspect', {
        sampleNo: f.sampleNo, reportNo: f.reportNo, result: f.result, note: f.note, attachmentUrl: f.attachmentUrl || undefined
      });
    case 'inspectBatch':
      if (!pickedBatches.value.length || !f.sampleNo || !f.reportNo || !f.result || !f.note) return missing();
      return update(path + '/batches/inspect-batch', {
        batchIds: pickedBatches.value.map((row) => row.id),
        sampleNo: f.sampleNo, reportNo: f.reportNo, result: f.result, note: f.note, attachmentUrl: f.attachmentUrl || undefined
      }).then(() => { pickedBatches.value = []; });
    case 'queue':
      if (!f.ticketNo || !f.vehicle || !f.driver) return missing();
      return update(path + '/tickets', { ticketNo: f.ticketNo, vehicle: f.vehicle, driver: f.driver });
    case 'tare':
    case 'gross':
      if (!f.kg) return missing();
      return update(ticket + '/' + action.kind, { kg: f.kg });
    case 'cancelTicket':
    case 'cancelTask':
      if (!f.note) return missing();
      return update((action.kind === 'cancelTicket' ? ticket : path) + '/cancel', { note: f.note });
    case 'finish':
      return update(path + '/finish', { note: f.note });
  }
}
function showBatch(row: Batch) { batchDetail.value = row; batchVisible.value = true; }
const reprintReason = ref('');
async function showTicket(row: Ticket) {
  reprintReason.value = '';
  printed.value = await mesGet(path + '/tickets/' + row.id);
  ticketVisible.value = true;
}
async function loadRelease() { releaseBatches.value = await mesGet(path + '/batches', { quality: 'PASS', page: releasePage.value }); }
async function openRelease(row: Ticket) {
  releaseTicket.value = row;
  releasePage.value = 1;
  selected.clear();
  await loadRelease();
  releaseVisible.value = true;
}
function select(row: Batch) {
  if (selected.has(row.id)) selected.delete(row.id);
  else if (selected.size < 100) selected.set(row.id, Number(row.remaining_kg));
  else ElMessage.warning('单张磅单最多选择 100 个盘次');
}
function release() {
  return update(path + '/tickets/' + releaseTicket.value?.id + '/release', { batchIds: [...selected.keys()] });
}
async function print() {
  if (!printSheet.value || !printed.value || saving.value) return;
  const audit = printed.value.printIssueCount != null;
  const note = printed.value.printIssueCount ? reprintReason.value.trim() : '';
  if (printed.value.printIssueCount && !note) {
    ElMessage.warning('补打出厂单请先填写补打原因');
    return;
  }
  const popup = window.open('', '_blank', 'popup,width=850,height=720');
  if (!popup) { ElMessage.warning('请允许浏览器打开打印窗口'); return; }
  saving.value = true;
  try {
    let issueNo: number | undefined;
    if (audit) {
      const result = await stationSave<{issueNo:number}>('/tickets/OUT/' + printed.value.ticket.id + '/print',{note});
      issueNo = result.issueNo;
      printed.value.printIssueCount = issueNo;
      reprintReason.value = '';
    }
    renderPrintSheet(popup, printSheet.value, '沥青混合料出厂单', issueNo);
  } catch {
    popup.close();
  } finally { saving.value = false; }
}
</script>

<style scoped>
.task { padding: clamp(12px, 2.2vw, 24px); border: 1px solid var(--station-border); }
.task-header, .actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.task-header { justify-content: space-between; align-items: flex-start; }
.task-header h2 { margin: 8px 0; font-size: clamp(1.15rem, 2.5vw, 1.5rem); font-weight: 650; }
.task-header p { margin: 4px 0; color: var(--el-text-color-regular); }
.metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(122px, 1fr)); gap: 10px; margin: 18px 0; }
.metrics div { border: 1px solid var(--el-border-color-light); border-radius: 11px; padding: 12px; background: var(--station-quiet); }
.metrics dt { color: var(--el-text-color-regular); }
.metrics dd { margin: 4px 0 0; font-size: 1.2rem; font-weight: 650; font-variant-numeric: tabular-nums; }
.row-tools { margin-bottom: 12px; }
.form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.form-grid :deep(.el-date-editor), .form-grid :deep(.el-input-number) { width: 100%; }
.dialog-actions { justify-content: end; margin-top: 16px; }
.ticket-sheet dl { display: grid; grid-template-columns: auto 1fr auto 1fr; gap: 8px 12px; margin: 12px 0; }
.ticket-sheet dd { margin: 0; color: var(--el-text-color-primary); }
.ticket-sheet table { border-collapse: collapse; width: 100%; }
.ticket-sheet th, .ticket-sheet td { border: 1px solid var(--el-border-color); padding: 6px; text-align: left; }
@media (max-width: 600px) {
  .ticket-sheet dl, .form-grid { grid-template-columns: 1fr 1fr; }
}
</style>
