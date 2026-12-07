<template>
  <main class="mes station-page">
    <TaskDetail v-if="taskId" :key="taskId" :task-id="taskId" @back="leaveTask" />
    <template v-else>
      <header class="mes-header">
        <h1>沥青站生产工作台</h1>
        <el-button @click="loadTab">刷新</el-button>
      </header>
      <el-tabs v-model="tab" @tab-change="loadTab">
        <el-tab-pane label="生产计划" name="tasks">
          <div class="toolbar">
            <el-button v-hasPermi="['asphaltmes:task:write']" type="primary" @click="openPlan()">新建生产任务</el-button>
            <el-date-picker v-model="range" type="daterange" popper-class="station-date-range" start-placeholder="计划开始日期" end-placeholder="计划结束日期"
              value-format="YYYY-MM-DD" @change="taskFilter" />
            <el-select v-model="taskStatus" style="width: 135px" aria-label="任务状态" @change="taskFilter">
              <el-option label="全部状态" value="" />
              <el-option v-for="state in ['PLANNED','RUNNING','COMPLETED','CANCELLED']" :key="state" :value="state" :label="statusLabel[state]" />
            </el-select>
          </div>
          <el-table v-loading="loading" :data="tasks.rows" row-key="id" empty-text="暂无生产任务">
            <el-table-column prop="order_no" label="生产单号" min-width="120" />
            <el-table-column prop="project" label="工程" min-width="145" show-overflow-tooltip />
            <el-table-column prop="facility_name" label="设备" min-width="115" />
            <el-table-column prop="mix_name" label="混合料" min-width="108" />
            <el-table-column label="配合比版本" min-width="118"><template #default="{ row }">{{ row.recipe_code }} · v{{ row.recipe_revision }}</template></el-table-column>
            <el-table-column label="计划时间" min-width="158"><template #default="{ row }">{{ dateTime(row.planned_at) }}</template></el-table-column>
            <el-table-column label="计划 kg" min-width="110"><template #default="{ row }">{{ quantity(row.planned_kg) }}</template></el-table-column>
            <el-table-column label="状态" width="100">
              <template #default="{ row }"><el-tag :type="row.status === 'RUNNING' ? 'success' : 'info'">{{ statusLabel[row.status] }}</el-tag></template>
            </el-table-column>
            <el-table-column label="操作" :width="compact ? 84 : 100" :fixed="compact ? 'right' : false">
              <template #default="{ row }">
                <el-button class="station-row-action" type="primary" :link="!compact" :text="compact" @click="taskId = row.id">进入任务</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-pagination v-if="tasks.total > 50" v-model:current-page="taskPage" :page-size="50" :total="Number(tasks.total)" layout="prev, pager, next, total" @current-change="loadTab" />
        </el-tab-pane>

        <el-tab-pane label="配合比版本" name="recipes">
          <div class="toolbar">
            <el-button v-hasPermi="['asphaltmes:recipe:write']" type="primary" @click="editRecipe()">编制配合比</el-button>
            <el-select v-model="recipeStatus" style="width: 135px" aria-label="配合比状态" @change="recipePage = 1; loadTab()">
              <el-option label="全部版本" value="" />
              <el-option v-for="state in ['DRAFT','ACTIVE','RETIRED']" :key="state" :value="state" :label="statusLabel[state]" />
            </el-select>
          </div>
          <el-table v-loading="loading" :data="recipes.rows" row-key="id" empty-text="暂无沥青配合比">
            <el-table-column prop="code" label="编号" min-width="116" /><el-table-column prop="revision" label="版本" width="75" />
            <el-table-column prop="facility_name" label="设备" min-width="110" />
            <el-table-column prop="mix_name" label="混合料" min-width="105" />
            <el-table-column label="出料温度 ℃" min-width="115"><template #default="{ row }">{{ row.temp_min }}–{{ row.temp_max }}</template></el-table-column>
            <el-table-column label="状态" width="100">
              <template #default="{ row }"><el-tag :type="row.status === 'ACTIVE' ? 'success' : 'info'">{{ statusLabel[row.status] }}</el-tag></template>
            </el-table-column>
            <el-table-column label="操作" min-width="225">
              <template #default="{ row }">
                <el-button link type="primary" @click="showRecipe(row)">详情</el-button>
                <el-button v-if="row.status === 'DRAFT'" v-hasPermi="['asphaltmes:recipe:write']" link type="primary" @click="editRecipe(row)">编辑</el-button>
                <el-button v-if="row.status === 'DRAFT'" v-hasPermi="['asphaltmes:recipe:publish']" link type="success" :disabled="saving" @click="recipeAction(row, 'publish')">审核发布</el-button>
                <el-button v-if="row.status === 'ACTIVE'" v-hasPermi="['asphaltmes:recipe:publish']" link type="danger" :disabled="saving" @click="recipeAction(row, 'retire')">停用</el-button>
                <el-button v-if="row.status !== 'DRAFT'" v-hasPermi="['asphaltmes:recipe:write']" link type="primary" @click="editRecipe(row, true)">创建新版</el-button>
                <el-button v-if="row.status === 'ACTIVE'" v-hasPermi="['asphaltmes:task:write']" link type="primary" @click="openPlan(row)">排产</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-pagination v-if="recipes.total > 50" v-model:current-page="recipePage" :page-size="50" :total="Number(recipes.total)" layout="prev, pager, next, total" @current-change="loadTab" />
        </el-tab-pane>

        <el-tab-pane label="原料库存" name="stock">
          <div class="toolbar"><el-button v-hasPermi="['asphaltmes:stock:write']" type="primary" @click="openMovement">登记进场或盘点</el-button></div>
          <h2>库存余额</h2>
          <el-table v-loading="loading" :data="stock.balance" row-key="material_id" empty-text="暂无库存活动">
            <el-table-column prop="material_name" label="原料" min-width="145" />
            <el-table-column label="账面余额 kg" min-width="155">
              <template #default="{ row }"><span :class="{ negative: Number(row.balance_kg) < 0 }">{{ quantity(row.balance_kg) }}</span></template>
            </el-table-column>
          </el-table>
          <h2 class="ledger-heading">库存流水</h2>
          <el-table :data="stock.ledger.rows" row-key="id" empty-text="暂无库存流水">
            <el-table-column prop="material_name" label="原料" min-width="112" />
            <el-table-column label="来源" min-width="105"><template #default="{ row }">{{ statusLabel[row.source] }}</template></el-table-column>
            <el-table-column prop="reference_no" label="业务单号 / 盘次 ID" min-width="170" show-overflow-tooltip />
            <el-table-column prop="supplier" label="供应商" min-width="108" show-overflow-tooltip />
            <el-table-column label="变化 kg" min-width="105"><template #default="{ row }">{{ quantity(row.delta_kg) }}</template></el-table-column>
            <el-table-column label="记录时间" min-width="156"><template #default="{ row }">{{ dateTime(row.created_at) }}</template></el-table-column>
            <el-table-column prop="note" label="备注" min-width="128" show-overflow-tooltip />
          </el-table>
          <el-pagination v-if="stock.ledger.total > 50" v-model:current-page="stockPage" :page-size="50" :total="Number(stock.ledger.total)" layout="prev, pager, next, total" @current-change="loadTab" />
        </el-tab-pane>

        <el-tab-pane label="生产日报" name="daily">
          <div class="toolbar">
            <el-date-picker v-model="reportDay" type="date" value-format="YYYY-MM-DD" :clearable="false"
              aria-label="日报日期" @change="reportPage = 1; loadTab()" />
          </div>
          <p class="report-note">按北京时间统计任务计划、当日出料及已放行磅单。</p>
          <el-table v-loading="loading" :data="daily.rows" row-key="id" empty-text="该日期暂无作业">
            <el-table-column prop="order_no" label="生产单号" min-width="112" />
            <el-table-column prop="project" label="工程" min-width="125" show-overflow-tooltip />
            <el-table-column prop="facility_name" label="设备" min-width="112" />
            <el-table-column prop="mix_name" label="混合料" min-width="100" />
            <el-table-column label="计划 kg" min-width="100"><template #default="{ row }">{{ quantity(row.planned_kg) }}</template></el-table-column>
            <el-table-column label="实产 kg" min-width="100"><template #default="{ row }">{{ quantity(row.produced_kg) }}</template></el-table-column>
            <el-table-column label="已放行 kg" min-width="100"><template #default="{ row }">{{ quantity(row.shipped_kg) }}</template></el-table-column>
            <el-table-column prop="batch_count" label="盘数" width="75" /><el-table-column prop="ticket_count" label="车数" width="75" />
            <el-table-column label="操作" width="100"><template #default="{ row }"><el-button type="primary" link @click="taskId = row.id">进入任务</el-button></template></el-table-column>
          </el-table>
          <el-pagination v-if="daily.total > 50" v-model:current-page="reportPage" :page-size="50" :total="Number(daily.total)" layout="prev, pager, next, total" @current-change="loadTab" />
        </el-tab-pane>
        <el-tab-pane name="alerts">
          <template #label>
            <span>异常告警</span>
            <el-badge v-if="openAlerts > 0" :value="openAlerts" :max="99" style="margin-left: 6px; vertical-align: middle" />
          </template>
          <div class="toolbar">
            <el-select v-model="alertStatus" style="width: 125px" @change="alertPage = 1; loadTab()">
              <el-option label="全部状态" value="" /><el-option label="待处置" value="OPEN" /><el-option label="已处置" value="ACKED" />
            </el-select>
            <el-select v-model="alertCategory" style="width: 150px" @change="alertPage = 1; loadTab()">
              <el-option label="全部类型" value="" />
              <el-option label="工艺超限" value="BATCH_DEVIATION" />
              <el-option label="配方回读不一致" value="RECIPE_MISMATCH" />
              <el-option label="库存预警" value="LOW_STOCK" />
            </el-select>
          </div>
          <el-table v-loading="loading" :data="alerts.rows" row-key="id" empty-text="暂无异常告警">
            <el-table-column label="级别" width="82">
              <template #default="{ row }">
                <el-tag :type="row.severity === 'HIGH' ? 'danger' : 'warning'">{{ row.severity === 'HIGH' ? '严重' : '预警' }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="类型" width="130"><template #default="{ row }">{{ statusLabel[row.category] || row.category }}</template></el-table-column>
            <el-table-column prop="facility_name" label="生产线" min-width="110" />
            <el-table-column prop="title" label="告警标题" min-width="180" show-overflow-tooltip />
            <el-table-column prop="detail" label="详情" min-width="220" show-overflow-tooltip />
            <el-table-column label="触发时间" min-width="150"><template #default="{ row }">{{ dateTime(row.created_at) }}</template></el-table-column>
            <el-table-column label="状态" width="90">
              <template #default="{ row }"><el-tag :type="row.status === 'OPEN' ? 'danger' : 'success'">{{ statusLabel[row.status] }}</el-tag></template>
            </el-table-column>
            <el-table-column prop="ack_note" label="处置说明" min-width="150" show-overflow-tooltip />
            <el-table-column label="操作" width="90">
              <template #default="{ row }">
                <el-button v-if="row.status === 'OPEN'" v-hasPermi="['asphaltmes:quality:write','asphaltmes:task:write','asphaltmes:recipe:publish']"
                  link type="primary" @click="openAck(row)">处置</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-pagination v-if="alerts.total > 50" v-model:current-page="alertPage" :page-size="50" :total="Number(alerts.total)" layout="prev, pager, next, total" @current-change="loadTab" />
        </el-tab-pane>
      </el-tabs>
    </template>

    <el-dialog class="station-dialog" v-model="ackVisible" title="处置异常告警" width="min(520px, 95vw)" append-to-body>
      <el-form label-position="top" @submit.prevent="saveAck">
        <p v-if="ackTarget">{{ ackTarget.title }}</p>
        <p v-if="ackTarget" style="color: var(--el-text-color-secondary)">{{ ackTarget.detail }}</p>
        <el-form-item label="处置措施与复核说明">
          <el-input v-model.trim="ackNote" type="textarea" maxlength="500" show-word-limit />
        </el-form-item>
        <el-button @click="ackVisible = false">返回</el-button>
        <el-button type="primary" native-type="submit" :loading="saving">确认处置</el-button>
      </el-form>
    </el-dialog>

    <RecipeDialog ref="recipeEditor" :catalog="catalog" @saved="loadTab" />
    <el-dialog class="station-dialog" v-model="recipeVisible" title="配合比版本详情" width="min(745px, 95vw)" append-to-body>
      <template v-if="recipeDetail">
        <p>{{ recipeDetail.code }} · v{{ recipeDetail.revision }} · {{ recipeDetail.mix_name }} · {{ recipeDetail.facility_name }}</p>
        <p>出料温度限值 {{ recipeDetail.temp_min }}–{{ recipeDetail.temp_max }} ℃</p>
        <p v-if="recipeDetail.published_at">发布人 {{ recipeDetail.published_by }} · {{ dateTime(recipeDetail.published_at) }}</p>
        <el-table :data="recipeDetail.components">
          <el-table-column prop="bin" label="仓号" /><el-table-column prop="materialName" label="原料" min-width="120" />
          <el-table-column prop="targetPct" label="目标 %" /><el-table-column prop="tolerancePct" label="允许偏差百分点" min-width="115" />
        </el-table>
        <div class="toolbar mt-4">
          <h3>设备下发与回读</h3>
          <el-button v-if="recipeDetail.status === 'ACTIVE'" v-hasPermi="['asphaltmes:recipe:publish']" type="primary"
            :loading="saving" @click="sendRecipe">下发到 {{ recipeDetail.facility_name }}</el-button>
          <el-button :loading="deliveryLoading" @click="loadDeliveries">刷新回读</el-button>
        </div>
        <el-table :data="deliveries" empty-text="暂无设备下发记录" v-loading="deliveryLoading">
          <el-table-column label="状态" min-width="130">
            <template #default="{ row }">
              <el-tag :type="row.status === 'CONFIRMED' && Number(row.latest_on_device) ? 'success' : row.status === 'MISMATCH' ? 'danger' : 'info'">
                {{ row.status === 'CONFIRMED' && !Number(row.latest_on_device) ? '已确认（历史）' : deliveryLabel[row.status] }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="发起时间" min-width="156"><template #default="{ row }">{{ dateTime(row.requested_at) }}</template></el-table-column>
          <el-table-column label="设备回读时间" min-width="156"><template #default="{ row }">{{ dateTime(row.replied_at) }}</template></el-table-column>
          <el-table-column label="操作" width="86">
            <template #default="{ row }">
              <el-button v-if="row.status === 'PENDING'" v-hasPermi="['asphaltmes:recipe:publish']" link type="danger"
                :disabled="saving" @click="cancelDelivery(row.id)">撤销</el-button>
            </template>
          </el-table-column>
        </el-table>
      </template>
    </el-dialog>

    <el-dialog class="station-dialog" v-model="planVisible" title="新建生产任务" width="min(680px, 95vw)" append-to-body>
      <el-form label-position="top" @submit.prevent="savePlan">
        <el-form-item label="已发布配合比">
          <el-select v-model="plan.recipeId" filterable style="width: 100%">
            <el-option v-for="item in activeRecipes.rows" :key="item.id" :value="item.id" :label="recipeLabel(item)" />
          </el-select>
          <el-pagination v-if="activeRecipes.total > 50" v-model:current-page="activePage" :page-size="50" :total="Number(activeRecipes.total)" layout="prev, pager, next" @current-change="loadActiveRecipes" />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="生产单号"><el-input v-model.trim="plan.orderNo" maxlength="64" /></el-form-item>
          <el-form-item label="客户 / 收货单位"><el-input v-model.trim="plan.customer" maxlength="160" /></el-form-item>
          <el-form-item label="工程名称"><el-input v-model.trim="plan.project" maxlength="160" /></el-form-item>
          <el-form-item label="施工部位 / 交货地点"><el-input v-model.trim="plan.destination" maxlength="160" /></el-form-item>
          <el-form-item label="计划开工时间（北京时间）">
            <el-date-picker v-model="plan.plannedAt" type="datetime" value-format="YYYY-MM-DD HH:mm:ss" />
          </el-form-item>
          <el-form-item label="计划产量（kg）"><el-input-number v-model="plan.plannedKg" :min="0.001" :step="0.001" :precision="3" /></el-form-item>
        </div>
        <div class="toolbar dialog-actions">
          <el-button @click="planVisible = false">返回</el-button>
          <el-button type="primary" native-type="submit" :loading="saving">保存任务</el-button>
        </div>
      </el-form>
    </el-dialog>

    <el-dialog class="station-dialog" v-model="movementVisible" title="登记原料进场或盘点" width="min(630px, 95vw)" append-to-body>
      <el-form label-position="top" @submit.prevent="saveMovement">
        <div class="form-grid">
          <el-form-item label="业务类型">
            <el-select v-model="movement.source">
              <el-option label="进场入库" value="RECEIPT" /><el-option label="盘点调整" value="ADJUSTMENT" />
            </el-select>
          </el-form-item>
          <el-form-item label="原料">
            <el-select v-model="movement.materialId" filterable>
              <el-option v-for="item in catalog.materials" :key="item.id" :value="item.id" :label="item.specification ? item.name + ' · ' + item.specification : item.name" />
            </el-select>
          </el-form-item>
          <el-form-item label="来料磅单号 / 盘点单号"><el-input v-model.trim="movement.referenceNo" maxlength="100" /></el-form-item>
          <el-form-item :label="movement.source === 'RECEIPT' ? '来料过磅净重（kg）' : '盘点差额（kg）'">
            <el-input-number v-model="movement.deltaKg" :step="0.001" :precision="3" />
          </el-form-item>
          <el-form-item v-if="movement.source === 'RECEIPT'" label="供应商"><el-input v-model.trim="movement.supplier" maxlength="160" /></el-form-item>
          <el-form-item label="备注 / 调整原因"><el-input v-model.trim="movement.note" maxlength="500" /></el-form-item>
        </div>
        <div class="toolbar dialog-actions">
          <el-button @click="movementVisible = false">返回</el-button>
          <el-button type="primary" native-type="submit" :loading="saving">登记流水</el-button>
        </div>
      </el-form>
    </el-dialog>
  </main>
</template>

<script setup lang="ts" name="AsphaltMes">
import { ElMessage, ElMessageBox } from 'element-plus';
import { AlertRow, Catalog, DailyRow, dateTime, mesGet, mesSave, Page, quantity, Recipe, statusLabel, Stock, Task } from '@/api/stirstation/asphaltmes';
import RecipeDialog from './RecipeDialog.vue';
import TaskDetail from './TaskDetail.vue';

const { width } = useWindowSize();
const compact = computed(() => width.value <= 650);

const route = useRoute();
const tab = ref(route.query.tab === 'alerts' ? 'alerts' : 'tasks'), taskId = ref<string>();
const range = ref<[string, string] | null>(null);
const taskStatus = ref(route.query.status === 'RUNNING' ? 'RUNNING' : ''), recipeStatus = ref('');
const taskPage = ref(1), recipePage = ref(1), stockPage = ref(1), activePage = ref(1), reportPage = ref(1), alertPage = ref(1);
const alertStatus = ref('OPEN'), alertCategory = ref(''), openAlerts = ref(0);
const alerts = ref<Page<AlertRow>>({ rows: [], total: 0 });
const ackVisible = ref(false), ackTarget = ref<AlertRow>(), ackNote = ref('');
const reportDay = ref(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date()));
const daily = ref<Page<DailyRow>>({ rows: [], total: 0 });
const loading = ref(false), saving = ref(false);
const tasks = ref<Page<Task>>({ rows: [], total: 0 });
const recipes = ref<Page<Recipe>>({ rows: [], total: 0 });
const activeRecipes = ref<Page<Recipe>>({ rows: [], total: 0 });
const stock = ref<Stock>({ balance: [], ledger: { rows: [], total: 0 } });
const catalog = ref<Catalog>({ facilities: [], materials: [], mixes: [] });
const recipeEditor = ref<InstanceType<typeof RecipeDialog>>();
const recipeDetail = ref<Recipe>();
const recipeVisible = ref(false), planVisible = ref(false), movementVisible = ref(false);
const deliveryLabel = { PENDING: '待设备确认', CONFIRMED: '回读已确认', MISMATCH: '设备回读不一致', CANCELLED: '已撤销' };
interface Delivery {
  id: string;
  status: keyof typeof deliveryLabel;
  latest_on_device: number | string | boolean;
  requested_at: string;
  replied_at?: string;
}
const deliveries = ref<Delivery[]>([]), deliveryLoading = ref(false);
const plan = ref<{ orderNo: string; customer: string; project: string; destination: string;
  recipeId: string; plannedAt?: string; plannedKg?: number }>({ orderNo: '', customer: '', project: '', destination: '', recipeId: '' });
const movement = ref<{ source: 'RECEIPT' | 'ADJUSTMENT'; materialId: string; referenceNo: string; deltaKg?: number;
  supplier: string; note: string }>({ source: 'RECEIPT', materialId: '', referenceNo: '', supplier: '', note: '' });
const recipeLabel = (recipe: Recipe) => recipe.facility_name + ' · ' + recipe.mix_name + ' · ' + recipe.code + ' v' + recipe.revision;

async function loadAlertCount() {
  try {
    const res = await mesGet<{ count: number }>('/alerts/open-count');
    openAlerts.value = Number(res?.count || 0);
  } catch { /* ignore if not permitted */ }
}
let loadVersion = 0;
async function loadTab() {
  const version = ++loadVersion;
  loading.value = true;
  void loadAlertCount();
  try {
    if (tab.value === 'tasks') {
      const res = await mesGet<Page<Task>>('/tasks', { page: taskPage.value, status: taskStatus.value, from: range.value?.[0], to: range.value?.[1] });
      if (version === loadVersion) tasks.value = res;
    } else if (tab.value === 'recipes') {
      const res = await mesGet<Page<Recipe>>('/recipes', { page: recipePage.value, status: recipeStatus.value });
      if (version === loadVersion) recipes.value = res;
    } else if (tab.value === 'stock') {
      const res = await mesGet<Stock>('/stock', { page: stockPage.value });
      if (version === loadVersion) stock.value = res;
    } else if (tab.value === 'alerts') {
      const res = await mesGet<Page<AlertRow>>('/alerts', { page: alertPage.value, status: alertStatus.value, category: alertCategory.value });
      if (version === loadVersion) alerts.value = res;
    } else {
      const res = await mesGet<Page<DailyRow>>('/reports/daily', { day: reportDay.value, page: reportPage.value });
      if (version === loadVersion) daily.value = res;
    }
  } finally {
    if (version === loadVersion) loading.value = false;
  }
}
function openAck(row: AlertRow) {
  ackTarget.value = row;
  ackNote.value = '';
  ackVisible.value = true;
}
async function saveAck() {
  if (!ackTarget.value || saving.value) return;
  if (!ackNote.value) { ElMessage.warning('请填写处置说明'); return; }
  saving.value = true;
  try {
    await mesSave('/alerts/' + ackTarget.value.id + '/ack', { note: ackNote.value });
    ElMessage.success('告警已处置');
    ackVisible.value = false;
    await loadTab();
  } finally { saving.value = false; }
}
function syncRouteStatus() {
  if (route.query.tab === 'alerts') {
    if (tab.value !== 'alerts') {
      tab.value = 'alerts';
      alertPage.value = 1;
      void loadTab();
    }
    return;
  }
  if (typeof route.query.status === 'string') {
    const next = route.query.status === 'RUNNING' ? 'RUNNING' : '';
    if (taskStatus.value !== next || tab.value !== 'tasks') {
      tab.value = 'tasks';
      taskStatus.value = next;
      taskPage.value = 1;
      void loadTab();
    }
  }
}
watch(() => route.query, syncRouteStatus);
onMounted(loadTab);
onActivated(syncRouteStatus);

function taskFilter() { taskPage.value = 1; return loadTab(); }
function leaveTask() { taskId.value = undefined; return loadTab(); }
async function showRecipe(recipe: Recipe) {
  recipeDetail.value = recipe;
  deliveries.value = [];
  recipeVisible.value = true;
  await loadDeliveries();
}
async function loadDeliveries() {
  const id = recipeDetail.value?.id;
  if (!id || deliveryLoading.value) return;
  deliveryLoading.value = true;
  try {
    const rows = await mesGet<Delivery[]>('/recipes/' + id + '/deliveries');
    if (recipeDetail.value?.id === id) deliveries.value = rows;
  } finally { deliveryLoading.value = false; }
}
async function sendRecipe() {
  const recipe = recipeDetail.value;
  if (!recipe || saving.value) return;
  try {
    await ElMessageBox.confirm(`将 ${recipe.code} 第 ${recipe.revision} 版下发到 ${recipe.facility_name}。设备回读一致后方可开工。`, '下发配合比', { type: 'warning' });
  } catch { return; }
  saving.value = true;
  try {
    await mesSave('/recipes/' + recipe.id + '/deliveries');
    ElMessage.success('配合比下发指令已生成');
    await loadDeliveries();
  } finally { saving.value = false; }
}
async function cancelDelivery(id: string) {
  if (saving.value) return;
  try {
    await ElMessageBox.confirm('撤销后，设备上的配合比状态需通过下一次下发与回读重新确认。', '撤销下发', { type: 'warning' });
  } catch { return; }
  saving.value = true;
  try {
    await mesSave('/recipe-deliveries/' + id + '/cancel');
    ElMessage.success('下发指令已撤销');
    await loadDeliveries();
  } finally { saving.value = false; }
}
async function editRecipe(recipe?: Recipe, copy = false) {
  catalog.value = await mesGet('/catalog');
  if (catalog.value.facilities.length === 0 || catalog.value.mixes.length === 0 || catalog.value.materials.length === 0) {
    ElMessage.warning('请先在生产设备、原料档案和混合料档案中维护基础数据');
    return;
  }
  recipeEditor.value?.open(recipe, copy);
}
async function recipeAction(recipe: Recipe, action: 'publish' | 'retire') {
  const message = action === 'publish' ? '请确认已核对仓位、目标比例、偏差和出料温度限值。' : '停用后该版本将退出后续排产，生产中的任务仍可按原版本执行。';
  try { await ElMessageBox.confirm(message, action === 'publish' ? '审核发布配合比' : '停用配合比', { type: 'warning' }); }
  catch { return; }
  saving.value = true;
  try {
    await mesSave('/recipes/' + recipe.id + '/' + action);
    ElMessage.success('已保存');
    await loadTab();
  } finally { saving.value = false; }
}
async function loadActiveRecipes() { activeRecipes.value = await mesGet('/recipes', { page: activePage.value, status: 'ACTIVE' }); }
async function openPlan(recipe?: Recipe) {
  activePage.value = 1;
  if (recipe) activeRecipes.value = { rows: [recipe], total: 1 };
  else await loadActiveRecipes();
  if (activeRecipes.value.rows.length === 0) {
    ElMessage.warning('请先编制并审核发布至少一个配合比版本');
    return;
  }
  plan.value = { orderNo: '', customer: '', project: '', destination: '', recipeId: recipe?.id || '' };
  planVisible.value = true;
}
async function savePlan() {
  if (saving.value) return;
  const value = plan.value;
  if (!value.orderNo || !value.customer || !value.project || !value.destination || !value.recipeId || !value.plannedAt || !value.plannedKg) {
    ElMessage.warning('请填写生产任务所需字段');
    return;
  }
  saving.value = true;
  try {
    const { id } = await mesSave<{ id: string }>('/tasks', value);
    planVisible.value = false;
    tab.value = 'tasks';
    taskId.value = id;
  } finally { saving.value = false; }
}
async function openMovement() {
  catalog.value = await mesGet('/catalog');
  movement.value = { source: 'RECEIPT', materialId: '', referenceNo: '', supplier: '', note: '' };
  movementVisible.value = true;
}
async function saveMovement() {
  if (saving.value) return;
  const value = movement.value;
  if (!value.materialId || !value.referenceNo || !value.deltaKg ||
      (value.source === 'RECEIPT' ? value.deltaKg < 0 || !value.supplier : !value.note)) {
    ElMessage.warning('请核对材料、重量、单号与入库或盘点凭证');
    return;
  }
  const payload = value.source === 'ADJUSTMENT' ? { ...value, supplier: '' } : value;
  saving.value = true;
  try {
    await mesSave('/stock', payload);
    movementVisible.value = false;
    ElMessage.success('已登记库存流水');
    await loadTab();
  } finally { saving.value = false; }
}
</script>

<style scoped>
.mes { max-width: 1550px; margin-inline: auto; }
.mes-header, .toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.mes-header { justify-content: space-between; }
h1 { font-size: clamp(1.375rem, 3vw, 1.75rem); font-weight: 680; margin: 0 0 7px; color: var(--station-text); }
h2 { font-size: 16px; font-weight: 630; margin: 12px 0 8px; }
.toolbar { margin-bottom: 12px; }
.toolbar :deep(.el-date-editor) { max-width: 100%; }
.mes :deep(.el-pagination) { margin: 12px 0 0; }
.form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.form-grid :deep(.el-select), .form-grid :deep(.el-date-editor), .form-grid :deep(.el-input-number) { width: 100%; }
.dialog-actions { justify-content: end; margin: 8px 0 0; }
.report-note { color: var(--el-text-color-regular); }
.negative { color: var(--el-color-danger); font-weight: 650; }
.ledger-heading { margin-top: 23px; }
@media (max-width: 600px) {
  
  .form-grid { grid-template-columns: 1fr; }
}
</style>
