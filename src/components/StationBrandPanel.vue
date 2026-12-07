<template>
  <section class="auth-identity" aria-labelledby="product-name">
    <img :src="mark" alt="" class="auth-mark" />
    <h1 id="product-name">{{ settings.title }}</h1>
    <p>沥青搅拌站生产与运营管理</p>
  </section>
</template>

<script setup lang="ts">
import mark from '@/assets/brand/plant-mark.svg';
import settings from '@/settings';
</script>
