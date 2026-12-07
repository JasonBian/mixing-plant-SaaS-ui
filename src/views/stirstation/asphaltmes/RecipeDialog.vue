<template>
  <el-dialog class="station-dialog" v-model="visible" :title="form.id ? '编辑配合比草稿' : '编制沥青配合比'" width="min(900px, 95vw)" append-to-body>
    <el-form class="recipe-form" label-position="top" @submit.prevent="save">
      <div class="form-grid">
        <el-form-item label="配合比编号"><el-input v-model.trim="form.code" maxlength="48" /></el-form-item>
        <el-form-item label="版本号"><el-input-number v-model="form.revision" :min="1" :max="999999" :precision="0" /></el-form-item>
        <el-form-item label="设备">
          <el-select v-model="form.facilityId" filterable>
            <el-option v-for="item in catalog.facilities" :key="item.id" :label="item.code ? item.code + ' · ' + item.name : item.name" :value="item.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="混合料">
          <el-select v-model="form.mixId" filterable>
            <el-option v-for="item in catalog.mixes" :key="item.id" :label="item.name" :value="item.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="出料温度下限（℃）"><el-input-number v-model="form.tempMin" :min="0" :max="300" :step="0.01" :precision="2" /></el-form-item>
        <el-form-item label="出料温度上限（℃）"><el-input-number v-model="form.tempMax" :min="0" :max="300" :step="0.01" :precision="2" /></el-form-item>
      </div>
      <div class="recipe-heading">
        <strong>配料仓位</strong>
        <span>目标质量占比合计 {{ total.toFixed(3) }}%</span>
      </div>
      <div v-for="(item, index) in form.components" :key="index" class="component-row">
        <el-form-item label="仓号"><el-input v-model.trim="item.bin" maxlength="32" /></el-form-item>
        <el-form-item label="原料">
          <el-select v-model="item.materialId" filterable>
            <el-option v-for="material in catalog.materials" :key="material.id"
              :label="material.specification ? material.name + ' · ' + material.specification : material.name" :value="material.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="目标占比（%）">
          <el-input-number v-model="item.targetPct" :min="0.001" :max="100" :step="0.001" :precision="3" :controls="false" />
        </el-form-item>
        <el-form-item label="允许偏差（百分点）">
          <el-input-number v-model="item.tolerancePct" :min="0" :max="100" :step="0.001" :precision="3" :controls="false" />
        </el-form-item>
        <el-button v-if="form.components.length > 2" type="danger" link @click="form.components.splice(index, 1)">移除</el-button>
      </div>
      <el-button v-if="form.components.length < 32" @click="form.components.push(emptyComponent())">添加仓位</el-button>
      <div class="dialog-actions">
        <el-button @click="visible = false">返回</el-button>
        <el-button type="primary" native-type="submit" :loading="saving">保存草稿</el-button>
      </div>
    </el-form>
  </el-dialog>
</template>

<script setup lang="ts">
import { ElMessage } from 'element-plus';
import { Catalog, Component, mesSave, Recipe } from '@/api/stirstation/asphaltmes';

defineProps<{ catalog: Catalog }>();
const emit = defineEmits<{ saved: [] }>();
const visible = ref(false);
const saving = ref(false);
interface Draft {
  id?: string; code: string; revision: number; facilityId: string; mixId: string;
  tempMin?: number; tempMax?: number; components: Partial<Component>[];
}
const emptyComponent = () => ({ materialId: '', bin: '' });
const form = ref<Draft>({ code: '', revision: 1, facilityId: '', mixId: '', components: [] });
const total = computed(() => form.value.components.reduce((sum, item) => sum + (item.targetPct || 0), 0));
function open(recipe?: Recipe, copy = false) {
  form.value = recipe ? {
    id: copy ? undefined : recipe.id, code: recipe.code, revision: recipe.revision + (copy ? 1 : 0),
    facilityId: recipe.facility_id_text, mixId: recipe.mix_id_text,
    tempMin: Number(recipe.temp_min), tempMax: Number(recipe.temp_max),
    components: recipe.components.map((item) => ({ ...item, materialId: String(item.materialId),
      targetPct: Number(item.targetPct), tolerancePct: Number(item.tolerancePct) }))
  } : { code: '', revision: 1, facilityId: '', mixId: '', components: [emptyComponent(), emptyComponent()] };
  visible.value = true;
}
defineExpose({ open });

async function save() {
  if (saving.value) return;
  const { id, code, revision, facilityId, mixId, tempMin, tempMax, components } = form.value;
  if (!code || !revision || !facilityId || !mixId || tempMin == null || tempMax == null ||
      Math.abs(total.value - 100) > 0.000001 ||
      components.some((item) => !item.bin || !item.materialId || item.targetPct == null || item.tolerancePct == null)) {
    ElMessage.warning('请补齐配合比及仓位资料，确认目标质量占比合计 100%');
    return;
  }
  if (tempMin > tempMax) {
    ElMessage.warning('出料温度下限不能高于上限');
    return;
  }
  const bins = new Set(components.map((item) => String(item.bin).trim().toUpperCase()));
  if (bins.size !== components.length) {
    ElMessage.warning('配合比的仓号不能重复');
    return;
  }
  saving.value = true;
  try {
    await mesSave(id ? '/recipes/' + id : '/recipes', { code, revision, facilityId, mixId, tempMin, tempMax, components }, id ? 'put' : 'post');
    ElMessage.success('配合比草稿已保存');
    visible.value = false;
    emit('saved');
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.form-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 16px; }
.recipe-heading { display: flex; justify-content: space-between; gap: 10px; margin: 6px 0 14px; }
.component-row { display: grid; grid-template-columns: 1fr 1.6fr 1fr 1fr auto; gap: 10px; align-items: center; }
.recipe-form :deep(.el-input-number), .recipe-form :deep(.el-select) { width: 100%; }
.dialog-actions { display: flex; justify-content: end; gap: 8px; margin-top: 16px; }
@media (max-width: 700px) {
  .form-grid, .component-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .component-row { margin-bottom: 12px; border-bottom: 1px solid var(--el-border-color-light); }
}
</style>
