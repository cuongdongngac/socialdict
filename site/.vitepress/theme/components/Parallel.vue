<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useBilingualMode } from '../lib/useBilingualMode';

const INTERACTIVE = 'a, button, input, select, textarea, summary, code, pre, .parallel-peek-btn';

const props = defineProps<{ compact?: boolean }>();
const { mode } = useBilingualMode();
const peeking = ref(false);

const btnLabel = computed(() =>
  mode.value === 'vi' ? (peeking.value ? '− EN' : '+ EN') : peeking.value ? '− VI' : '+ VI');
const btnTitle = computed(() =>
  mode.value === 'vi'
    ? peeking.value ? 'Ẩn bản tiếng Anh gốc (hoặc nhấp đúp)' : 'Xem đối chiếu tiếng Anh gốc (hoặc nhấp đúp)'
    : peeking.value ? 'Ẩn bản dịch tiếng Việt (hoặc nhấp đúp)' : 'Xem đối chiếu tiếng Việt (hoặc nhấp đúp)');

watch(mode, () => { peeking.value = false; });

function toggle() { peeking.value = !peeking.value; }
function onDblClick(e: MouseEvent) {
  const t = e.target as HTMLElement | null;
  if (t && t.closest(INTERACTIVE)) return;
  toggle();
}
void props;
</script>

<template>
  <div
    class="parallel-block"
    :class="[`parallel-mode-${mode}`, { 'parallel-compact': compact, 'is-peeking': peeking }]"
    data-bilingual-block=""
    @dblclick="onDblClick"
  >
    <button
      type="button"
      class="parallel-peek-btn"
      :class="{ active: peeking }"
      :aria-expanded="peeking"
      :title="btnTitle"
      @click.stop="toggle"
    >{{ btnLabel }}</button>
    <div
      class="parallel-col parallel-en"
      :class="{ 'is-peek-panel': mode === 'vi' && peeking }"
      data-lang="en"
    >
      <div class="parallel-lang-tag" aria-hidden="true">EN</div>
      <div class="parallel-body"><slot name="en" /></div>
    </div>
    <div
      class="parallel-col parallel-vi"
      :class="{ 'is-peek-panel': mode === 'en' && peeking }"
      data-lang="vi"
    >
      <div class="parallel-lang-tag" aria-hidden="true">VI</div>
      <div class="parallel-body"><slot name="vi" /></div>
    </div>
  </div>
</template>

<style scoped>
.parallel-block {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 14px 0;
  padding: 15px 18px;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  transition: border-color 0.15s ease, background-color 0.15s ease;
}
.parallel-block:hover { border-color: var(--vp-c-brand-soft); }
.parallel-compact { margin: 8px 0; padding: 11px 15px; }
.parallel-mode-vi .parallel-en,
.parallel-mode-en .parallel-vi { display: none; }
.parallel-mode-vi .parallel-vi { order: 1; padding-left: 0; padding-right: 44px; }
.parallel-mode-vi .parallel-en { order: 2; padding-right: 0; }
.parallel-mode-en .parallel-en { order: 1; padding-right: 44px; }
.parallel-mode-en .parallel-vi { order: 2; padding-left: 0; }
.parallel-mode-vi.is-peeking .parallel-en,
.parallel-mode-en.is-peeking .parallel-vi {
  display: block;
  margin-top: 12px;
  padding: 10px 12px 2px;
  border-top: 1px dashed var(--vp-c-divider);
  border-left: 3px solid var(--vp-c-brand-1);
  border-radius: 0 6px 6px 0;
  background: var(--vp-c-bg);
}
.parallel-mode-en.is-peeking .parallel-vi { border-left-color: var(--vp-c-green-1, #10b981); }
.parallel-mode-vi.is-peeking .parallel-en .parallel-lang-tag,
.parallel-mode-en.is-peeking .parallel-vi .parallel-lang-tag {
  display: inline-block;
  color: var(--vp-c-brand-1);
}
.parallel-mode-en.is-peeking .parallel-vi .parallel-lang-tag { color: var(--vp-c-green-1, #10b981); }
.parallel-mode-vi.is-peeking .parallel-en .parallel-body,
.parallel-mode-en.is-peeking .parallel-vi .parallel-body {
  color: var(--vp-c-text-2);
  font-size: 0.95em;
  line-height: 1.68;
}
.parallel-peek-btn {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 2;
  appearance: none;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-3);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.03em;
  line-height: 1;
  padding: 4px 7px;
  border-radius: 6px;
  cursor: pointer;
  opacity: 0.65;
  transition: opacity 0.15s ease, color 0.15s ease, border-color 0.15s ease, background-color 0.15s ease;
}
.parallel-block:hover .parallel-peek-btn,
.parallel-peek-btn:focus-visible,
.parallel-peek-btn.active { opacity: 1; }
.parallel-peek-btn:hover { color: var(--vp-c-brand-1); border-color: var(--vp-c-brand-1); }
.parallel-peek-btn.active {
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
}
.parallel-col { position: relative; min-width: 0; max-width: 100%; box-sizing: border-box; }
.parallel-body {
  min-width: 0;
  max-width: 100%;
  overflow-wrap: break-word;
  color: var(--vp-c-text-1);
  line-height: 1.76;
}
.parallel-lang-tag {
  display: none;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  margin-bottom: 6px;
  opacity: 0.8;
}
.parallel-body > :first-child { margin-top: 0; }
.parallel-body > :last-child { margin-bottom: 0; }
.parallel-vi .parallel-body strong { color: var(--vp-c-text-1); }
.parallel-mode-vi .parallel-vi,
.parallel-mode-en .parallel-en { padding-right: 0; padding-top: 18px; }
@media (max-width: 640px) {
  .parallel-block { padding: 13px 14px; }
  .parallel-mode-vi .parallel-vi,
  .parallel-mode-en .parallel-en { padding-right: 0; padding-top: 18px; }
  .parallel-peek-btn { opacity: 0.85; }
}
</style>
