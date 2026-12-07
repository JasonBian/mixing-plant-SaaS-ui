<template>
  <button type="button" class="nav-icon-button" :aria-label="isFullscreen ? '退出全屏' : '进入全屏'" @click="toggle">
    <svg-icon :icon-class="isFullscreen ? 'exit-fullscreen' : 'fullscreen'" />
  </button>
</template>

<script setup lang="ts">
const { isFullscreen, toggle } = useFullscreen();
</script>
