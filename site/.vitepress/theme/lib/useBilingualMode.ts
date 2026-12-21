import { ref, watch } from 'vue';

export type LangMode = 'vi' | 'en';
const KEY = 'bilingual-book-mode';

const mode = ref<LangMode>('vi');
let loaded = false;

function apply(m: LangMode) {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  el.dataset.bilingualMode = m;
  el.classList.remove('bilingual-mode-vi', 'bilingual-mode-en');
  el.classList.add('bilingual-mode-' + m);
}

export function useBilingualMode() {
  if (!loaded && typeof window !== 'undefined') {
    loaded = true;
    try {
      const saved = window.localStorage.getItem(KEY);
      if (saved === 'vi' || saved === 'en') mode.value = saved;
    } catch { /* bỏ qua */ }
    apply(mode.value);
    watch(mode, (m) => {
      try { window.localStorage.setItem(KEY, m); } catch { /* bỏ qua */ }
      apply(m);
    });
  }
  function setMode(m: LangMode) { mode.value = m; }
  return { mode, setMode };
}
