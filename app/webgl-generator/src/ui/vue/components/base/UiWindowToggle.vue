<template>
  <button
    type="button"
    class="ui-window-toggle"
    :aria-label="label"
    :title="label"
    :aria-expanded="String(!collapsed)"
    :aria-controls="controls"
    @pointerdown.stop
    @click="collapsed = !collapsed"
  />
</template>

<script setup>
import {computed} from "vue";

defineProps({controls: {type: String, default: undefined}});
const collapsed = defineModel({type: Boolean, default: false});
const label = computed(() => collapsed.value ? "还原窗口" : "最小化窗口");
</script>
