<template>
  <section class="station-page">
    <TaskDetail v-if="taskId" :key="taskId" :task-id="taskId" @back="taskId = ''; load()" />
    <el-card v-else shadow="never" class="station-panel">
      <template #header><h1 class="station-page-title">订单、退货与转线</h1></template>
      <el-tabs v-model="tab" @tab-change="reset">
        <el-tab-pane label="预约与订单" name="orders" /><el-tab-pane label="退货审核" name="returns" /><el-tab-pane label="转线审核" name="transfers" />
      </el-tabs>
      <el-form inline @submit.prevent="search">
        <el-form-item v-if="tab === 'orders'" label="订单查询"><el-input v-model.trim="q" clearable placeholder="编号、合同、客户、工程" /></el-form-item>
        <el-form-item label="状态"><el-select v-model="filter" style="width: 125px" @change="search">
          <el-option label="全部" value="" />
          <el-option v-for="state in statuses" :key="state" :label="label(state)" :value="state" />
        </el-select></el-form-item>
        <el-form-item><el-button native-type="submit">查询</el-button></el-form-item>
        <el-form-item><el-button v-hasPermi="['asphaltmes:order:write']" type="primary"
          @click="tab === 'orders' ? openOrder() : tab === 'returns' ? openReturn() : openTransfer()">
          {{ tab === 'orders' ? '新增预约' : tab === 'returns' ? '申请退货' : '申请转线' }}
        </el-button></el-form-item>
      </el-form>
      <el-table v-if="tab === 'orders'" v-loading="loading" :data="orders.rows" row-key="id">
        <el-table-column prop="order_no" label="订单号" min-width="114" />
        <el-table-column prop="contract_no" label="合同编号" min-width="110" />
        <el-table-column prop="customer" label="客户" min-width="110" show-overflow-tooltip />
        <el-table-column prop="project" label="工程" min-width="110" show-overflow-tooltip />
        <el-table-column prop="mix_name" label="混合料" min-width="100" />
        <el-table-column label="预约时间" min-width="150"><template #default="{ row }">{{ dateTime(row.requested_at) }}</template></el-table-column>
        <el-table-column prop="ordered_kg" label="订单 kg" min-width="90" />
        <el-table-column prop="scheduled_kg" label="已排 kg" min-width="90" />
        <el-table-column prop="shipped_kg" label="出厂 kg" min-width="90" />
        <el-table-column label="状态" width="90"><template #default="{ row }"><el-tag>{{ label(row.status) }}</el-tag></template></el-table-column>
        <el-table-column label="操作" min-width="210"><template #default="{ row }">
          <el-button type="primary" link @click="showOrder(row)">详情</el-button>
          <el-button v-if="['BOOKED','REJECTED'].includes(row.status)" v-hasPermi="['asphaltmes:order:write']" link type="primary" @click="openOrder(row)">编辑</el-button>
          <el-button v-if="row.status === 'BOOKED'" v-hasPermi="['asphaltmes:order:write']" link type="primary" @click="submitOrder(row)">送审</el-button>
          <el-button v-if="row.status === 'SUBMITTED'" v-hasPermi="['asphaltmes:order:review']" link type="primary" @click="openReview('orders',row.id)">审核</el-button>
          <el-button v-if="row.status === 'APPROVED'" v-hasPermi="['asphaltmes:order:write']" link type="primary" @click="openSchedule(row)">排产</el-button>
          <el-button v-if="row.status === 'APPROVED'" v-hasPermi="['asphaltmes:order:review']" link type="success" @click="openNote(row,'complete')">结案</el-button>
          <el-button v-if="!['COMPLETED','CANCELLED'].includes(row.status)" v-hasPermi="['asphaltmes:order:review']" link type="danger" @click="openNote(row,'cancel')">取消</el-button>
        </template></el-table-column>
      </el-table>
      <el-table v-else-if="tab === 'returns'" v-loading="loading" :data="returns.rows" row-key="id">
        <el-table-column prop="reference_no" label="退货单号" min-width="108" /><el-table-column prop="ticket_no" label="出厂磅单" min-width="108" />
        <el-table-column prop="vehicle" label="车牌" min-width="100" /><el-table-column prop="customer" label="客户" min-width="110" />
        <el-table-column prop="returned_kg" label="退货 kg" min-width="95" />
        <el-table-column prop="evidence_no" label="凭证编号" min-width="110" show-overflow-tooltip />
        <el-table-column prop="reason" label="申请原因" min-width="140" show-overflow-tooltip />
        <el-table-column prop="review_note" label="审核与处置" min-width="145" show-overflow-tooltip />
        <el-table-column label="状态" width="95"><template #default="{ row }"><el-tag>{{ label(row.status) }}</el-tag></template></el-table-column>
        <el-table-column label="操作" width="80"><template #default="{ row }">
          <el-button v-if="row.status === 'PENDING'" v-hasPermi="['asphaltmes:order:review']" link type="primary" @click="openReview('returns',row.id)">审核</el-button>
        </template></el-table-column>
      </el-table>
      <el-table v-else v-loading="loading" :data="transfers.rows" row-key="id">
        <el-table-column prop="order_no" label="原生产单" min-width="113" />
        <el-table-column prop="original_line" label="原设备" min-width="108" /><el-table-column prop="destination_line" label="目标设备" min-width="108" />
        <el-table-column prop="recipe_code" label="目标配合比" min-width="108" />
        <el-table-column prop="reason" label="转线原因" min-width="145" show-overflow-tooltip />
        <el-table-column prop="review_note" label="审核意见" min-width="145" show-overflow-tooltip />
        <el-table-column label="状态" width="95"><template #default="{ row }"><el-tag>{{ label(row.status) }}</el-tag></template></el-table-column>
        <el-table-column label="操作" min-width="112"><template #default="{ row }">
          <el-button v-if="row.status === 'PENDING'" v-hasPermi="['asphaltmes:order:review']" link type="primary" @click="openReview('transfers',row.id)">审核</el-button>
          <el-button v-if="row.replacement_task_id" v-hasPermi="['asphaltmes:workbench:view']" link type="primary" @click="taskId = row.replacement_task_id">新任务</el-button>
        </template></el-table-column>
      </el-table>
      <el-pagination v-if="total > 50" v-model:current-page="page" :page-size="50" :total="total" layout="prev,pager,next,total" @current-change="load" />
    </el-card>

    <el-dialog class="station-dialog" v-model="orderVisible" title="订单详情" width="min(760px, 95vw)" append-to-body>
      <template v-if="detail">
        <p>{{ detail.order.order_no }} · {{ detail.order.customer }} · {{ detail.order.project }} · {{ detail.order.destination }}</p>
        <p v-if="detail.order.decision_note">{{ detail.order.decision_note }}</p>
        <el-table :data="detail.tasks" row-key="id">
          <el-table-column prop="order_no" label="生产单号" min-width="105" />
          <el-table-column prop="facility_name" label="设备" min-width="105" />
          <el-table-column prop="planned_kg" label="计划 kg" min-width="90" />
          <el-table-column label="状态" width="95"><template #default="{ row }">{{ label(row.status) }}</template></el-table-column>
          <el-table-column label="操作" width="108"><template #default="{ row }">
            <el-button v-hasPermi="['asphaltmes:workbench:view']" link type="primary" @click="orderVisible = false; taskId = row.id">生产任务</el-button>
          </template></el-table-column>
        </el-table>
      </template>
    </el-dialog>

    <el-dialog class="station-dialog" v-model="action.visible" :title="titles[action.mode]" width="min(670px, 95vw)" append-to-body>
      <el-form label-position="top" @submit.prevent="save">
        <div v-if="action.mode === 'order'" class="fields">
          <el-form-item label="订单编号"><el-input v-model.trim="form.orderNo" maxlength="64" /></el-form-item>
          <el-form-item label="合同编号"><el-input v-model.trim="form.contractNo" maxlength="100" /></el-form-item>
          <el-form-item label="客户 / 收货单位"><el-input v-model.trim="form.customer" maxlength="160" /></el-form-item>
          <el-form-item label="工程"><el-input v-model.trim="form.project" maxlength="160" /></el-form-item>
          <el-form-item label="施工部位 / 交货地点"><el-input v-model.trim="form.destination" maxlength="160" /></el-form-item>
          <el-form-item label="混合料"><el-select v-model="form.mixId" filterable>
            <el-option v-for="row in catalog.mixes" :key="row.id" :label="row.name" :value="row.id" />
          </el-select></el-form-item>
          <el-form-item label="预约时间（北京时间）"><el-date-picker v-model="form.requestedAt" type="datetime" value-format="YYYY-MM-DD HH:mm:ss" /></el-form-item>
          <el-form-item label="订单数量（kg）"><el-input-number v-model="form.orderedKg" :min="0.001" :step="0.001" :precision="3" /></el-form-item>
        </div>
        <template v-if="action.mode === 'schedule'">
          <el-form-item label="生产单号"><el-input v-model.trim="form.taskNo" maxlength="64" /></el-form-item>
          <el-form-item label="排产时间（北京时间）"><el-date-picker v-model="form.plannedAt" type="datetime" value-format="YYYY-MM-DD HH:mm:ss" /></el-form-item>
          <el-form-item label="计划量（kg）"><el-input-number v-model="form.plannedKg" :min="0.001" :step="0.001" :precision="3" /></el-form-item>
        </template>
        <template v-if="action.mode === 'transfer'">
          <el-form-item label="未开工生产任务"><el-select v-model="form.taskId" filterable @change="form.recipeId = ''">
            <el-option v-for="row in planned" :key="row.id" :label="row.order_no + ' · ' + row.facility_name + ' · ' + row.mix_name" :value="row.id" />
          </el-select></el-form-item>
          <el-form-item label="原因"><el-input v-model.trim="form.reason" type="textarea" maxlength="500" /></el-form-item>
        </template>
        <el-form-item v-if="action.mode === 'schedule' || action.mode === 'transfer'" :label="action.mode === 'transfer' ? '目标生产线的已发布配合比' : '已发布配合比'">
          <el-select v-model="form.recipeId" filterable>
            <el-option v-for="row in (action.mode === 'transfer' ? transferRecipes : choices)" :key="row.id" :label="row.facility_name + ' · ' + row.mix_name + ' · ' + row.code + ' v' + row.revision" :value="row.id" />
          </el-select>
        </el-form-item>
        <template v-if="action.mode === 'return'">
          <el-form-item label="已放行磅单"><el-select v-model="form.ticketId" filterable remote :remote-method="loadReleased">
            <el-option v-for="row in released" :key="row.id" :label="row.ticket_no + ' · ' + row.vehicle + ' · ' + quantity(row.net_kg) + ' kg'" :value="row.id" />
          </el-select></el-form-item>
          <el-form-item label="退货单号"><el-input v-model.trim="form.referenceNo" maxlength="80" /></el-form-item>
          <el-form-item label="实退重量（kg）"><el-input-number v-model="form.returnedKg" :min="0.001" :step="0.001" :precision="3" /></el-form-item>
          <el-form-item label="退货磅单或签收凭证编号"><el-input v-model.trim="form.evidenceNo" maxlength="160" /></el-form-item>
          <el-form-item label="退货原因"><el-input v-model.trim="form.reason" type="textarea" maxlength="500" /></el-form-item>
        </template>
        <el-form-item v-if="action.mode === 'review'" label="审核决定">
          <el-radio-group v-model="form.result"><el-radio value="APPROVE">通过</el-radio><el-radio value="REJECT">驳回</el-radio></el-radio-group>
        </el-form-item>
        <el-form-item v-if="action.mode === 'review' || action.mode === 'note'" :label="action.mode === 'review' ? '审核意见或处置说明' : '结案 / 取消原因'">
          <el-input v-model.trim="form.note" type="textarea" maxlength="500" />
        </el-form-item>
        <el-button @click="action.visible = false">返回</el-button><el-button :loading="saving" native-type="submit" type="primary">保存</el-button>
      </el-form>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus';
import { Catalog, dateTime, mesGet, Page, quantity, Recipe, statusLabel, Task } from '@/api/stirstation/asphaltmes';
import { allPages, CustomerOrder, ReturnRow, ScaleTicket, stationGet, stationLabel, stationSave, TransferRow } from '@/api/stirstation/asphaltmes/station';
import TaskDetail from './TaskDetail.vue';

type Tab = 'orders' | 'returns' | 'transfers';
const tab = ref<Tab>('orders'), page = ref(1), q = ref(''), filter = ref(''), taskId = ref('');
const loading = ref(false), saving = ref(false);
const orders = ref<Page<CustomerOrder>>({rows:[], total:0}), returns = ref<Page<ReturnRow>>({rows:[], total:0}), transfers = ref<Page<TransferRow>>({rows:[], total:0});
const total = computed(() => Number({orders, returns, transfers}[tab.value].value.total));
const statuses = computed(() => tab.value === 'orders' ? ['BOOKED','SUBMITTED','APPROVED','REJECTED','COMPLETED','CANCELLED'] : ['PENDING','APPROVED','REJECTED']);
const label = (key: string) => stationLabel[key] || statusLabel[key] || key;
const catalog = ref<Catalog>({facilities:[], materials:[], mixes:[]});
const choices = ref<Recipe[]>([]), released = ref<ScaleTicket[]>([]), planned = ref<Task[]>([]);
const detail = ref<{order: CustomerOrder; tasks: Task[]}>(), orderVisible = ref(false);
const titles = {order:'预约订单', schedule:'订单排产', transfer:'申请转线', return:'登记退货', review:'审核', note:'订单结案'};
type Mode = keyof typeof titles;
const action = reactive<{visible:boolean; mode:Mode; url:string; edit?:boolean}>({visible:false, mode:'order', url:''});
const blank = () => ({orderNo:'', contractNo:'', customer:'', project:'', destination:'', mixId:'', requestedAt:'',
  orderedKg:undefined as number|undefined, plannedAt:'', taskNo:'', plannedKg:undefined as number|undefined, recipeId:'',
  taskId:'', reason:'', ticketId:'', referenceNo:'', returnedKg:undefined as number|undefined, evidenceNo:'', result:'', note:''});
const form = ref(blank());

const transferRecipes = computed(() => {
  const selectedTask = planned.value.find(item => item.id === form.value.taskId);
  if (!selectedTask) return choices.value;
  return choices.value.filter(item => item.facility_name !== selectedTask.facility_name && item.mix_name === selectedTask.mix_name);
});

let loadVersion = 0;
async function load() {
  const version = ++loadVersion;
  loading.value = true;
  const params = {page:page.value, status:filter.value, q:q.value};
  try {
    if (tab.value === 'orders') {
      const res = await stationGet<Page<CustomerOrder>>('/orders', params);
      if (version === loadVersion) orders.value = res;
    } else if (tab.value === 'returns') {
      const res = await stationGet<Page<ReturnRow>>('/returns', params);
      if (version === loadVersion) returns.value = res;
    } else {
      const res = await stationGet<Page<TransferRow>>('/transfers', params);
      if (version === loadVersion) transfers.value = res;
    }
  } finally {
    if (version === loadVersion) loading.value = false;
  }
}
function search() { page.value = 1; return load(); }
function reset() { filter.value = ''; q.value = ''; return search(); }
onMounted(load);

function open(mode:Mode, url:string, edit = false) {
  form.value = blank();
  Object.assign(action,{visible:true,mode,url,edit});
}
async function openOrder(row?: CustomerOrder) {
  catalog.value = await mesGet('/catalog');
  open('order', '/orders' + (row ? '/' + row.id : ''), Boolean(row));
  if (row) form.value = {...blank(), orderNo:row.order_no, contractNo:row.contract_no || '', customer:row.customer, project:row.project,
    destination:row.destination, mixId:row.mix_id_text, orderedKg:Number(row.ordered_kg), requestedAt:dateTime(row.requested_at)};
}
async function openSchedule(row: CustomerOrder) {
  const remaining = Number((Number(row.ordered_kg) - Number(row.scheduled_kg)).toFixed(3));
  if (remaining <= 0) {
    ElMessage.warning('该订单已全额排产，无剩余可排量');
    return;
  }
  choices.value = (await allPages<Recipe>(page => mesGet('/recipes',{status:'ACTIVE',page}))).filter(item => item.mix_id_text === row.mix_id_text);
  open('schedule','/orders/' + row.id + '/schedule');
  form.value.plannedAt = dateTime(row.requested_at);
  form.value.plannedKg = remaining;
}
async function openTransfer() {
  [choices.value,planned.value] = await Promise.all([
    allPages<Recipe>(page => mesGet('/recipes',{status:'ACTIVE',page})),
    allPages<Task>(page => mesGet('/tasks',{status:'PLANNED',page}))
  ]);
  open('transfer','/transfers');
}
async function loadReleased(query:string) {
  released.value = (await stationGet<Page<ScaleTicket>>('/tickets',{direction:'OUT',status:'RELEASED',q:query})).rows;
}
async function openReturn() { await loadReleased(''); open('return','/returns'); }
function openReview(kind:Tab,id:string) { open('review','/' + kind + '/' + id + '/review'); }
function openNote(row:CustomerOrder, mode:'complete'|'cancel') { open('note','/orders/' + row.id + '/' + mode); }
async function showOrder(row:CustomerOrder) { detail.value = await stationGet('/orders/' + row.id); orderVisible.value = true; }
async function submitOrder(row:CustomerOrder) {
  if (saving.value) return;
  try { await ElMessageBox.confirm('提交后由另一位具备审核权限的人员处理。','订单送审'); } catch { return; }
  saving.value = true;
  try {
    await stationSave('/orders/' + row.id + '/submit');
    ElMessage.success('订单已送审');
    await load();
  } finally { saving.value = false; }
}
async function save() {
  if (saving.value) return;
  const f = form.value;
  const fields = {
    order:{orderNo:f.orderNo,contractNo:f.contractNo || null,customer:f.customer,project:f.project,destination:f.destination,
      mixId:f.mixId,requestedAt:f.requestedAt,orderedKg:f.orderedKg},
    schedule:{taskNo:f.taskNo,recipeId:f.recipeId,plannedAt:f.plannedAt,plannedKg:f.plannedKg},
    transfer:{taskId:f.taskId,replacementRecipeId:f.recipeId,reason:f.reason},
    return:{ticketId:f.ticketId,referenceNo:f.referenceNo,returnedKg:f.returnedKg,reason:f.reason,evidenceNo:f.evidenceNo},
    review:{result:f.result,note:f.note}, note:{note:f.note}
  }[action.mode];
  if (Object.values(fields).some(value => value === '' || value === undefined)) { ElMessage.warning('请填写所需字段'); return; }
  saving.value = true;
  try {
    await stationSave(action.url,fields,action.edit ? 'put' : 'post');
    action.visible = false;
    ElMessage.success('已保存');
    await load();
  } finally { saving.value = false; }
}
</script>

<style scoped>
.fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 14px}
.fields :deep(.el-date-editor),.fields :deep(.el-select){width:100%}
@media(max-width:600px){.fields{grid-template-columns:1fr}}
</style>
