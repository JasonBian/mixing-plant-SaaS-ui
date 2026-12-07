<template>
  <el-popover v-if="compact" v-model:visible="visible" trigger="click" placement="bottom-end" width="160">
    <template #reference><el-button class="station-row-action" text type="primary" :aria-expanded="visible">操作</el-button></template>
    <div class="station-row-actions" @click="closeOnAction"><slot /></div>
  </el-popover>
  <slot v-else />
</template>

<script setup lang="ts">
defineProps<{ compact: boolean }>();

const visible = ref(false);

function closeOnAction(event: MouseEvent) {
  if ((event.target as HTMLElement).closest('button')) visible.value = false;
}
</script>
