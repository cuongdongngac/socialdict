<script setup lang="ts">
import { computed, onMounted, ref, watch, nextTick } from 'vue';
import { useBilingualMode } from '../lib/useBilingualMode';
import { buildIndex, search, letterCounts, entriesByLetter, highlightTerm, escapeHtml } from '../lib/dictSearch.mjs';
import Parallel from './Parallel.vue';

interface Entry { id: string; hw: string; en: string; vi: string; viTerm: string }
interface Hit { entry: Entry; score: number; side: string; snippet: string }

const STR = {
  vi: {
    searchPh: 'Gõ từ cần tra… (không dấu vẫn được)',
    clear: 'Xóa ô tìm kiếm',
    browse: 'Duyệt theo chữ cái',
    resultsLabel: 'Danh sách kết quả',
    pickHint: 'Chọn một mục từ trong danh sách để xem nghĩa đầy đủ.',
    idle: 'Gõ từ cần tra ở trên, hoặc chọn một chữ cái để duyệt toàn bộ từ điển.',
    noResults: 'Không tìm thấy mục từ nào khớp.',
    noLetter: 'Không có mục từ nào bắt đầu bằng chữ này.',
    loading: 'Đang tải dữ liệu từ điển…',
    loadError: 'Không tải được dữ liệu từ điển. Kiểm tra mạng rồi thử lại.',
    retry: 'Thử lại',
    results: (b: number) => `${b} kết quả`,
    entries: (b: number) => `${b.toLocaleString('vi-VN')} mục từ`,
    dirVi: 'Đang tra Việt → Anh',
    dirEn: 'Đang tra Anh → Việt',
  },
  en: {
    searchPh: 'Type a word… (diacritics optional)',
    clear: 'Clear search',
    browse: 'Browse alphabetically',
    resultsLabel: 'Result list',
    pickHint: 'Pick an entry from the list to see the full definition.',
    idle: 'Type a word above, or pick a letter to browse the whole dictionary.',
    noResults: 'No matching entries found.',
    noLetter: 'No entries start with this letter.',
    loading: 'Loading dictionary data…',
    loadError: 'Could not load dictionary data. Check your connection and retry.',
    retry: 'Retry',
    results: (b: number) => `${b} result${b === 1 ? '' : 's'}`,
    entries: (b: number) => `${b.toLocaleString('en-US')} entries`,
    dirVi: 'Searching Vietnamese → English',
    dirEn: 'Searching English → Vietnamese',
  },
};
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

const { mode } = useBilingualMode();
const a = computed(() => STR[mode.value === 'en' ? 'en' : 'vi']);
const query = ref('');
const letter = ref<string | null>(null);
const hits = ref<Hit[]>([]);
const selectedId = ref<string | null>(null);
const activeIdx = ref(-1);
const loading = ref(true);
const loadError = ref(false);
const total = ref(0);
const inputEl = ref<HTMLInputElement | null>(null);
const detailEl = ref<HTMLElement | null>(null);
const hitEls = ref<HTMLElement[]>([]);
let index: ReturnType<typeof buildIndex> = [];
const byId = new Map<string, Entry>();
let debounce = 0;

const selected = computed(() => (selectedId.value && byId.get(selectedId.value)) || null);
const direction = computed(() => (mode.value === 'vi' ? a.value.dirVi : a.value.dirEn));
const counts = computed(() => letterCounts(index, mode.value));
const countLine = computed(() =>
  loading.value ? a.value.loading
  : query.value.trim() ? a.value.results(hits.value.length)
  : letter.value ? `${letter.value} · ${a.value.results(hits.value.length)}`
  : a.value.entries(total.value));
const emptyText = computed(() =>
  loading.value ? a.value.loading
  : query.value.trim() ? a.value.noResults
  : letter.value ? a.value.noLetter
  : a.value.idle);

function primary(h: Hit) { return (mode.value === 'vi' && h.entry.viTerm) || h.entry.hw; }
function secondary(h: Hit) {
  return mode.value === 'vi' ? (h.entry.viTerm ? h.entry.hw : '') : h.entry.viTerm;
}
function primaryHtml(h: Hit) {
  const x = primary(h);
  return query.value.trim() ? highlightTerm(x, query.value) : escapeHtml(x);
}

function recompute() {
  activeIdx.value = -1;
  const b = query.value.trim();
  if (b) { hits.value = search(index, b, mode.value, 40); return; }
  if (letter.value) {
    hits.value = entriesByLetter(index, letter.value, mode.value).map(e => ({ entry: e, score: 0, side: mode.value, snippet: '' }));
    return;
  }
  hits.value = [];
}
function scheduleRecompute() {
  window.clearTimeout(debounce);
  debounce = window.setTimeout(recompute, 120);
}
function writeUrl() {
  if (typeof window === 'undefined') return;
  const sp = new URLSearchParams();
  if (query.value.trim()) sp.set('q', query.value.trim());
  if (!query.value.trim() && letter.value) sp.set('l', letter.value);
  if (selectedId.value) sp.set('id', selectedId.value);
  const s = sp.toString();
  window.history.replaceState(null, '', s ? `${window.location.pathname}?${s}` : window.location.pathname);
}
let urlTimer = 0;
function scheduleUrl() {
  window.clearTimeout(urlTimer);
  urlTimer = window.setTimeout(writeUrl, 250);
}
function select(entry: Entry) {
  selectedId.value = entry.id;
  writeUrl();
  // Mỗi khung cuộn riêng: chọn mục mới thì đưa khung đọc về đầu.
  requestAnimationFrame(() => detailEl.value?.scrollTo({ top: 0 }));
}
function openById(id: string) {
  const x = byId.get(id);
  if (!x) return;
  if (!query.value.trim() && !letter.value) {
    query.value = (mode.value === 'vi' && x.viTerm) || x.hw;
    recompute();
  }
  select(x);
}
function onXref(e: MouseEvent) {
  const t = e.target as HTMLElement | null;
  const link = t?.closest?.('a.dict-xref') as HTMLAnchorElement | null;
  if (!link) return;
  e.preventDefault();
  const id = link.dataset.xrefId;
  if (id) openById(id);
}
function toggleLetter(l: string) {
  if (letter.value === l) letter.value = null;
  else { letter.value = l; query.value = ''; }
  recompute();
  writeUrl();
}
function clearAll() {
  query.value = '';
  letter.value = null;
  recompute();
  writeUrl();
  inputEl.value?.focus();
}
function scrollActive() {
  requestAnimationFrame(() => hitEls.value[activeIdx.value]?.scrollIntoView({ block: 'nearest' }));
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    if (hits.value.length) select(hits.value[Math.max(0, activeIdx.value)].entry);
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (!hits.value.length) return;
    activeIdx.value = Math.min(hits.value.length - 1, activeIdx.value + 1);
    scrollActive();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (!hits.value.length) return;
    activeIdx.value = Math.max(0, activeIdx.value - 1);
    scrollActive();
  } else if (e.key === 'Escape') {
    clearAll();
  }
}
function readUrl() {
  if (typeof window === 'undefined') return;
  const sp = new URLSearchParams(window.location.search);
  const q = sp.get('q') || '';
  const l = (sp.get('l') || '').toUpperCase();
  const id = sp.get('id') || '';
  if (q) query.value = q;
  else if (l && /^[A-Z]$/.test(l)) letter.value = l;
  if (id && byId.has(id)) {
    selectedId.value = id;
    if (!q && !letter.value) {
      const y = byId.get(id)!;
      query.value = (mode.value === 'vi' && y.viTerm) || y.hw;
    }
  }
}
async function load() {
  loading.value = true;
  loadError.value = false;
  try {
    const res = await fetch('/data/entries.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list: Entry[] = (await res.json()).entries;
    byId.clear();
    list.forEach(e => byId.set(e.id, e));
    index = buildIndex(list);
    total.value = list.length;
    readUrl();
    recompute();
  } catch {
    loadError.value = true;
  } finally {
    loading.value = false;
  }
}

watch(query, () => { scheduleRecompute(); scheduleUrl(); });
watch(mode, () => recompute());

onMounted(() => { void load(); });
void nextTick;
</script>

<template>
  <div class="dict-search">
    <div class="dict-sticky">
      <div class="dict-controls">
        <input
          ref="inputEl"
          v-model="query"
          type="search"
          class="dict-input"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          :placeholder="a.searchPh"
          :aria-label="a.searchPh"
          @keydown="onKey"
        />
        <button
          v-if="query"
          key="0"
          type="button"
          class="dict-clear"
          :title="a.clear"
          @click="clearAll"
        >×</button>
      </div>
      <div v-if="!loading && !loadError" class="dict-letters" role="group" :aria-label="a.browse">
        <button
          v-for="l in LETTERS"
          :key="l"
          type="button"
          class="dict-letter"
          :class="{ active: letter === l }"
          :disabled="!counts[l]"
          :title="counts[l] ? `${l} · ${counts[l]}` : l"
          @click="toggleLetter(l)"
        >{{ l }}</button>
      </div>
    </div>
    <div class="dict-status">
      <span class="dict-direction">{{ direction }}</span>
      <span class="dict-count-line">{{ countLine }}</span>
    </div>
    <div v-if="loadError" key="0" class="dict-load-error">
      <p>{{ a.loadError }}</p>
      <button type="button" class="dict-retry" @click="load">{{ a.retry }}</button>
    </div>
    <div v-else key="1" class="dict-main">
      <div class="dict-results" role="listbox" :aria-label="a.resultsLabel">
        <button
          v-for="(h, i) in hits"
          :key="h.entry.id"
          ref="hitEls"
          type="button"
          role="option"
          class="dict-hit"
          :class="{ selected: h.entry.id === selectedId, active: i === activeIdx }"
          :aria-selected="h.entry.id === selectedId"
          @click="select(h.entry)"
          @mouseenter="activeIdx = i"
        >
          <span class="dict-hit-top">
            <span class="dict-hit-primary" v-html="primaryHtml(h)"></span>
          </span>
          <span v-if="secondary(h)" key="0" class="dict-hit-secondary">{{ secondary(h) }}</span>
          <span v-if="h.snippet" key="1" class="dict-hit-snippet">{{ h.snippet }}</span>
        </button>
        <div v-if="!loading && !hits.length" key="0" class="dict-empty">{{ emptyText }}</div>
      </div>
      <div ref="detailEl" class="dict-detail">
        <Parallel v-if="selected" key="0" compact>
          <template #en><div class="dict-entry" @click="onXref" v-html="selected.en"></div></template>
          <template #vi><div class="dict-entry" @click="onXref" v-html="selected.vi"></div></template>
        </Parallel>
        <div v-else key="1" class="dict-empty">{{ a.pickHint }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dict-search { max-width: 100%; min-width: 0; }
.dict-sticky {
  position: sticky;
  top: calc(var(--vp-nav-height) + env(safe-area-inset-top, 0px));
  z-index: 25;
  background-color: var(--vp-c-bg);
  border-bottom: 1px solid var(--vp-c-divider);
  padding: 8px 0 10px;
}
.dict-controls { position: relative; margin: 0 0 8px; }
.dict-input {
  width: 100%;
  box-sizing: border-box;
  font-size: 16px;
  line-height: 1.4;
  padding: 11px 40px 11px 14px;
  border-radius: 10px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  outline: none;
  transition: border-color 0.15s ease;
}
.dict-input:focus { border-color: var(--vp-c-brand-1); }
.dict-clear {
  position: absolute;
  top: 50%;
  right: 8px;
  transform: translateY(-50%);
  width: 26px;
  height: 26px;
  border: none;
  border-radius: 50%;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}
.dict-clear:hover { color: var(--vp-c-text-1); background: var(--vp-c-bg-mute); }
.dict-letters {
  display: flex;
  flex-wrap: nowrap;
  gap: 4px;
  margin: 0;
  padding-bottom: 2px;
  overflow-x: auto;
}
.dict-letter {
  flex: 0 0 auto;
  min-width: 30px;
  padding: 4px 6px;
  font-size: 12.5px;
  font-weight: 700;
  text-align: center;
  border-radius: 7px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}
.dict-letter:hover:not(:disabled):not(.active) { color: var(--vp-c-text-1); border-color: var(--vp-c-text-3); }
.dict-letter.active { background: var(--vp-c-brand-1); border-color: var(--vp-c-brand-1); color: #fff; }
.dict-letter:disabled { opacity: 0.35; cursor: default; }
.dict-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0 0 10px;
  font-size: 12.5px;
  color: var(--vp-c-text-3);
}
.dict-direction { font-weight: 700; color: var(--vp-c-brand-1); }
.dict-load-error {
  text-align: center;
  padding: 28px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
}
.dict-retry {
  margin-top: 8px;
  padding: 7px 18px;
  border-radius: 8px;
  border: 1px solid var(--vp-c-brand-1);
  background: var(--vp-c-brand-1);
  color: #fff;
  font-weight: 700;
  cursor: pointer;
}
.dict-main {
  display: grid;
  grid-template-columns: minmax(0, 460px) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.dict-results {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 56vh;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-right: 2px;
}
.dict-hit {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 1px;
  text-align: left;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  cursor: pointer;
}
.dict-hit:hover, .dict-hit.active { background: var(--vp-c-bg-soft); }
.dict-hit.selected { background: var(--vp-c-brand-soft); border-color: var(--vp-c-brand-1); }
.dict-hit-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.dict-hit-primary {
  font-weight: 700;
  font-size: 14.5px;
  color: var(--vp-c-text-1);
  overflow-wrap: break-word;
}
.dict-hit-primary mark { background: var(--vp-c-brand-soft); color: var(--vp-c-brand-1); border-radius: 3px; padding: 0 1px; }
.dict-hit-secondary { font-size: 12.5px; color: var(--vp-c-text-2); overflow-wrap: break-word; }
.dict-hit-snippet { font-size: 12px; color: var(--vp-c-text-3); overflow-wrap: break-word; }
.dict-detail {
  min-width: 0;
  max-height: calc(100dvh - var(--vp-nav-height) - 210px);
  overflow-y: auto;
  overscroll-behavior: contain;
  scroll-margin-top: calc(var(--book-nav-offset, 64px) + 12px);
}
.dict-detail .parallel-block { margin-top: 0; }
.dict-empty {
  padding: 26px 16px;
  text-align: center;
  font-size: 13.5px;
  color: var(--vp-c-text-3);
  border: 1px dashed var(--vp-c-divider);
  border-radius: 10px;
}
@media (max-width: 900px) {
  /* App shell: trang vừa khít màn hình, mỗi khung cuộn riêng. */
  .dict-search {
    display: flex;
    flex-direction: column;
    height: calc(100dvh - var(--vp-nav-height) - 32px);
  }
  .dict-sticky { position: static; flex: 0 0 auto; }
  .dict-letters { flex-wrap: wrap; overflow-x: visible; }
  .dict-status { flex: 0 0 auto; }
  .dict-main {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .dict-results {
    flex: 0 1 38%;
    min-height: 0;
    max-height: 38%;
    border-bottom: 1px solid var(--vp-c-divider);
    padding-bottom: 6px;
  }
  .dict-detail {
    flex: 1 1 auto;
    min-height: 0;
    max-height: none;
  }
}
</style>
