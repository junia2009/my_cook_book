<script setup lang="ts">
import { ref, watch } from "vue";
import { client } from "./api";
const props = defineProps<{ path: string; alt: string }>();
const url = ref(""),
  failed = ref(false);
watch(
  () => props.path,
  async (path, _, cleanup) => {
    let active = true;
    url.value = "";
    failed.value = false;
    cleanup(() => {
      active = false;
      if (url.value) URL.revokeObjectURL(url.value);
    });
    if (!path || !client) return;
    const { data } = await client.storage.from("cookbook").download(path);
    if (!active) return;
    if (data) url.value = URL.createObjectURL(data);
    else failed.value = true;
  },
  { immediate: true },
);
</script>
<template>
  <img class="ink-photo" v-if="url" :key="url" :src="url" :alt="alt" /><small
    v-else-if="failed"
    >写真を取得できません</small
  ><span
    v-else
    class="loading"
    role="status"
    aria-label="写真を読み込み中"
  ></span>
</template>
