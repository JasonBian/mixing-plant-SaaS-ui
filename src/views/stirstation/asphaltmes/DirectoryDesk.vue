<template>
  <section class="station-page">
    <el-card shadow="never" class="station-panel">
      <template #header><h1 class="station-page-title">站场档案</h1></template>
      <el-tabs v-model="activeTab" @tab-change="onTabChange">
        <el-tab-pane v-for="item in kinds" :key="item" :label="stationLabel[item]" :name="item" />
        <el-tab-pane label="设备采集绑定" name="DEVICE_ACCESS" />
        <el-tab-pane label="站点参数与料仓阈值" name="STATION_CONFIG" />
      </el-tabs>

      <template v-if="isDirectoryTab">
      <el-form inline @submit.prevent="search">
        <el-form-item label="编号或名称"><el-input v-model.trim="query" clearable /></el-form-item>
        <el-form-item><el-button native-type="submit">查询</el-button></el-form-item>
        <el-form-item><el-button v-hasPermi="['asphaltmes:directory:write']" type="primary" @click="open()">新增{{ stationLabel[kind] }}</el-button></el-form-item>
      </el-form>
      <el-table v-loading="loading" :data="items.rows" row-key="code">
        <el-table-column prop="code" label="编号" min-width="110" />
        <el-table-column prop="name" :label="kind === 'VEHICLE' ? '车牌' : '名称'" min-width="135" />
        <el-table-column v-if="kind === 'RATE'" prop="rate_per_tonne" label="元/吨" width="112" />
        <el-table-column v-if="kind === 'VEHICLE' || kind === 'DRIVER'" prop="fleet_code" label="车队编号" min-width="100" />
        <el-table-column prop="contact" label="联系人" min-width="100" />
        <el-table-column prop="phone" label="联系方式" min-width="125" />
        <el-table-column label="状态" width="90">
          <template #default="{ row }"><el-tag :type="row.active ? 'success' : 'info'">{{ row.active ? '启用' : '停用' }}</el-tag></template>
        </el-table-column>
        <el-table-column prop="note" label="备注" min-width="125" show-overflow-tooltip />
        <el-table-column label="操作" width="85"><template #default="{ row }">
          <el-button v-hasPermi="['asphaltmes:directory:write']" type="primary" link @click="open(row)">编辑</el-button>
        </template></el-table-column>
      </el-table>
      <el-pagination v-if="items.total > 50" v-model:current-page="page" layout="prev,pager,next,total" :page-size="50" :total="Number(items.total)" @current-change="load" />
      </template>

      <template v-else-if="activeTab === 'DEVICE_ACCESS'">
        <el-form inline @submit.prevent="bindDeviceAccess">
          <el-form-item label="生产线">
            <el-select v-model="bindForm.facilityId" filterable placeholder="选择设备" style="width: 200px">
              <el-option v-for="f in facilities" :key="f.id" :label="f.code ? f.code + ' · ' + f.name : f.name" :value="f.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="采集账号">
            <el-select v-model="bindForm.userId" filterable placeholder="选择本站点用户" style="width: 210px">
              <el-option v-for="u in tenantUsers" :key="u.user_id" :label="u.user_name + (u.nick_name ? ' · ' + u.nick_name : '')" :value="u.user_id" />
            </el-select>
          </el-form-item>
          <el-form-item>
            <el-button v-hasPermi="['asphaltmes:directory:write','asphaltmes:recipe:publish']" type="primary" native-type="submit" :loading="saving">绑定设备账号</el-button>
          </el-form-item>
        </el-form>
        <el-table v-loading="loading" :data="deviceBindings" :row-key="(r: DeviceAccessRow) => `${r.facility_id}-${r.user_id}`" empty-text="尚未绑定设备采集账号">
          <el-table-column prop="facility_number" label="设备编号" min-width="110" />
          <el-table-column prop="facility_name" label="生产线名称" min-width="150" />
          <el-table-column prop="user_name" label="采集账号" min-width="130" />
          <el-table-column prop="nick_name" label="账号昵称" min-width="130" />
          <el-table-column label="操作" width="100">
            <template #default="{ row }">
              <el-button v-hasPermi="['asphaltmes:directory:write','asphaltmes:recipe:publish']" type="danger" link @click="unbindDeviceAccess(row)">解绑</el-button>
            </template>
          </el-table-column>
        </el-table>
      </template>

      <template v-else>
        <el-form inline class="mb-4" @submit.prevent="saveConfig">
          <el-form-item label="报表班次模式">
            <el-select v-model="stationConfig.shiftMode" style="width: 210px">
              <el-option label="三班制（00–08 / 08–16 / 16–24）" value="THREE_SHIFT" />
              <el-option label="两班倒（白班 08–20 / 夜班 20–08）" value="TWO_SHIFT_08_20" />
            </el-select>
          </el-form-item>
          <el-form-item label="允许负库存生产">
            <el-switch v-model="stationConfig.allowNegativeStock" active-text="允许（仅预警）" inactive-text="禁止（超额拦截）" />
          </el-form-item>
          <el-form-item>
            <el-button v-hasPermi="['asphaltmes:directory:write','asphaltmes:recipe:publish']" type="primary" native-type="submit" :loading="saving">保存站点参数</el-button>
          </el-form-item>
        </el-form>
        <el-table v-loading="loading" :data="thresholds" row-key="material_id" empty-text="请先在原料档案维护原料">
          <el-table-column prop="material_name" label="原料名称" min-width="150" />
          <el-table-column prop="specification" label="规格" min-width="110" />
          <el-table-column label="对应储罐 / 料仓" min-width="170">
            <template #default="{ row }"><el-input v-model.trim="row.silo_name" maxlength="80" placeholder="如：1#沥青罐 / 2#冷料仓" /></template>
          </el-table-column>
          <el-table-column label="低库存预警阈值（kg）" min-width="180">
            <template #default="{ row }"><el-input-number v-model="row.min_kg_num" :min="0" :step="100" :precision="3" style="width: 155px" /></template>
          </el-table-column>
          <el-table-column label="操作" width="95">
            <template #default="{ row }">
              <el-button v-hasPermi="['asphaltmes:directory:write','asphaltmes:stock:write']" type="primary" link :loading="saving" @click="saveThreshold(row)">保存</el-button>
            </template>
          </el-table-column>
        </el-table>
      </template>
    </el-card>
    <el-dialog class="station-dialog" v-model="visible" :title="(editing ? '编辑' : '新增') + stationLabel[kind]" width="min(590px, 95vw)" append-to-body>
      <el-form label-position="top" @submit.prevent="save">
        <el-form-item label="编号"><el-input v-model.trim="form.code" maxlength="48" :readonly="editing" /></el-form-item>
        <el-form-item :label="kind === 'VEHICLE' ? '车牌' : '名称'"><el-input v-model.trim="form.name" :maxlength="kind === 'VEHICLE' ? 32 : 160" /></el-form-item>
        <el-form-item v-if="kind === 'DRIVER' || kind === 'VEHICLE'" label="所属车队">
          <el-select v-model="form.fleetCode" clearable filterable>
            <el-option v-for="row in fleets" :key="row.code" :label="row.name" :value="row.code" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="kind === 'RATE'" label="运价（元/吨）"><el-input-number v-model="form.ratePerTonne" :min="0" :step="0.0001" :precision="4" /></el-form-item>
        <el-form-item label="联系人"><el-input v-model.trim="form.contact" maxlength="80" /></el-form-item>
        <el-form-item label="联系方式"><el-input v-model.trim="form.phone" maxlength="32" /></el-form-item>
        <el-form-item label="备注"><el-input v-model.trim="form.note" type="textarea" maxlength="500" /></el-form-item>
        <el-form-item label="状态"><el-switch v-model="form.active" active-text="启用" inactive-text="停用" /></el-form-item>
        <el-button @click="visible = false">返回</el-button><el-button type="primary" native-type="submit" :loading="saving">保存</el-button>
      </el-form>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus';
import { Catalog, Choice, DeviceAccessRow, MaterialThreshold, mesDelete, mesGet, mesSave, Page, StationConfig, TenantUser } from '@/api/stirstation/asphaltmes';
import { allPages, DirectoryRow, Kind, stationGet, stationLabel, stationSave } from '@/api/stirstation/asphaltmes/station';

const kinds: Kind[] = ['SUPPLIER','DRIVER','VEHICLE','FLEET','RATE'];
type DeskTab = Kind | 'DEVICE_ACCESS' | 'STATION_CONFIG';
const activeTab = ref<DeskTab>('SUPPLIER');
const isDirectoryTab = computed(() => kinds.includes(activeTab.value as Kind));
const kind = computed<Kind>(() => (isDirectoryTab.value ? (activeTab.value as Kind) : 'SUPPLIER'));
const items = ref<Page<DirectoryRow>>({ rows: [], total: 0 });
const fleets = ref<DirectoryRow[]>([]);
const query = ref(''), page = ref(1), loading = ref(false), visible = ref(false), saving = ref(false), editing = ref(false);
const form = ref({ code: '', name: '', contact: '', phone: '', note: '', fleetCode: '', ratePerTonne: undefined as number | undefined, active: true });
const facilities = ref<Choice[]>([]), tenantUsers = ref<TenantUser[]>([]), deviceBindings = ref<DeviceAccessRow[]>([]);
const bindForm = reactive({ facilityId: '', userId: '' });
const stationConfig = reactive<StationConfig>({ shiftMode: 'THREE_SHIFT', allowNegativeStock: true });
const thresholds = ref<(MaterialThreshold & { min_kg_num: number })[]>([]);

let loadVersion = 0;
async function load() {
  const version = ++loadVersion;
  loading.value = true;
  try {
    if (isDirectoryTab.value) {
      const res = await stationGet<Page<DirectoryRow>>('/directory/' + kind.value, { active: false, q: query.value, page: page.value });
      if (version === loadVersion) items.value = res;
    } else if (activeTab.value === 'DEVICE_ACCESS') {
      const [bindings, cat, users] = await Promise.all([
        mesGet<DeviceAccessRow[]>('/device-access'),
        mesGet<Catalog>('/catalog').catch(() => ({ facilities: [], materials: [], mixes: [] })),
        mesGet<TenantUser[]>('/device-access/users').catch(() => [])
      ]);
      if (version === loadVersion) {
        deviceBindings.value = bindings;
        facilities.value = cat.facilities;
        tenantUsers.value = users;
      }
    } else {
      const [cfg, rows] = await Promise.all([
        mesGet<StationConfig>('/station-config'),
        mesGet<MaterialThreshold[]>('/material-thresholds')
      ]);
      if (version === loadVersion) {
        Object.assign(stationConfig, cfg);
        thresholds.value = rows.map(r => ({ ...r, min_kg_num: Number(r.min_kg || 0) }));
      }
    }
  } finally {
    if (version === loadVersion) loading.value = false;
  }
}
function search() { page.value = 1; return load(); }
function onTabChange() { query.value = ''; return search(); }
onMounted(load);

async function bindDeviceAccess() {
  if (saving.value) return;
  if (!bindForm.facilityId || !bindForm.userId) { ElMessage.warning('请选择生产线与采集账号'); return; }
  saving.value = true;
  try {
    await mesSave(`/device-access/${bindForm.facilityId}/${bindForm.userId}`);
    ElMessage.success('设备采集账号已绑定');
    bindForm.userId = '';
    await load();
  } finally { saving.value = false; }
}
async function unbindDeviceAccess(row: DeviceAccessRow) {
  if (saving.value) return;
  try { await ElMessageBox.confirm(`确认解除 ${row.user_name} 与 ${row.facility_name} 的绑定？`, '解除绑定', { type: 'warning' }); } catch { return; }
  saving.value = true;
  try {
    await mesDelete(`/device-access/${row.facility_id}/${row.user_id}`);
    ElMessage.success('已解绑');
    await load();
  } finally { saving.value = false; }
}
async function saveConfig() {
  if (saving.value) return;
  saving.value = true;
  try {
    await mesSave('/station-config', { shiftMode: stationConfig.shiftMode, allowNegativeStock: stationConfig.allowNegativeStock }, 'put');
    ElMessage.success('站点运行参数已保存');
  } finally { saving.value = false; }
}
async function saveThreshold(row: MaterialThreshold & { min_kg_num: number }) {
  if (saving.value) return;
  saving.value = true;
  try {
    await mesSave(`/material-thresholds/${row.material_id}`, { siloName: row.silo_name || '', minKg: row.min_kg_num ?? 0 }, 'put');
    ElMessage.success(`${row.material_name} 储罐与阈值已保存`);
  } finally { saving.value = false; }
}

async function open(row?: DirectoryRow) {
  if (kind.value === 'VEHICLE' || kind.value === 'DRIVER') {
    fleets.value = await allPages<DirectoryRow>(page => stationGet('/directory/FLEET', { active: true, page }));
  }
  editing.value = Boolean(row);
  form.value = { code: row?.code || '', name: row?.name || '', contact: row?.contact || '', phone: row?.phone || '',
    note: row?.note || '', fleetCode: row?.fleet_code || '', ratePerTonne: row?.rate_per_tonne == null ? undefined : Number(row.rate_per_tonne),
    active: row ? Boolean(row.active) : true };
  visible.value = true;
}
async function save() {
  if (saving.value) return;
  const { code, ...fields } = form.value;
  if (!code || !fields.name || (kind.value === 'RATE' && fields.ratePerTonne == null)) { ElMessage.warning('请填写档案所需字段'); return; }
  if (!/^[A-Za-z0-9_-]{1,48}$/.test(code)) { ElMessage.warning('编号仅支持 1–48 位字母、数字、连字符或下划线'); return; }
  saving.value = true;
  try {
    await stationSave('/directory/' + kind.value + '/' + encodeURIComponent(code), fields, 'put');
    ElMessage.success('档案已保存');
    visible.value = false;
    await load();
  } finally { saving.value = false; }
}
</script>
