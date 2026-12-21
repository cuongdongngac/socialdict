<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';

const DISMISS_KEY = 'sociodict-pwa-dismiss-until';
const DISMISS_MS = 7 * 24 * 60 * 60 * 1000;

const showPill = ref(false);
const showSheet = ref(false);
const showToast = ref(false);
const isIos = ref(false);
const hasPrompt = ref(false);
let deferred: any = null;
let waitingWorker: ServiceWorker | null = null;
let reloaded = false;

function isStandalone() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone === true;
}
function dismissed() {
  try {
    const v = window.localStorage.getItem(DISMISS_KEY);
    if (!v) return false;
    const n = Number(v);
    return Number.isFinite(n) && Date.now() < n;
  } catch { return false; }
}
function dismiss() {
  showPill.value = false;
  try { window.localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_MS)); } catch { /* bỏ qua */ }
}
function notePrompt(e: any) {
  if (!e) return;
  deferred = e;
  hasPrompt.value = true;
  if (!isStandalone() && !dismissed()) showPill.value = true;
}
function onBeforeInstall(e: Event) {
  e.preventDefault();
  (window as any).__pwaDeferredPrompt = e;
  notePrompt(e);
}
function onPromptReady() { notePrompt((window as any).__pwaDeferredPrompt); }
function onInstalled() {
  showPill.value = false;
  showSheet.value = false;
  hasPrompt.value = false;
  deferred = null;
  (window as any).__pwaDeferredPrompt = null;
}
async function install() {
  const e = deferred || (window as any).__pwaDeferredPrompt || null;
  if (e) {
    try {
      await e.prompt();
      const choice = await e.userChoice;
      if (choice && choice.outcome === 'accepted') showPill.value = false;
    } catch { /* bỏ qua */ }
    deferred = null;
    (window as any).__pwaDeferredPrompt = null;
    hasPrompt.value = false;
    return;
  }
  showSheet.value = true;
}
function reloadUpdate() {
  if (waitingWorker) waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  else window.location.reload();
}
function closeToast() { showToast.value = false; }
function watchReg(reg: ServiceWorkerRegistration) {
  if (reg.waiting && navigator.serviceWorker.controller) {
    waitingWorker = reg.waiting;
    showToast.value = true;
  }
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    if (!w) return;
    w.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) {
        waitingWorker = reg.waiting || w;
        showToast.value = true;
      }
    });
  });
}
function onControllerChange() {
  if (!reloaded) { reloaded = true; window.location.reload(); }
}

onMounted(() => {
  if (typeof window === 'undefined') return;
  isIos.value = /iphone|ipad|ipod/i.test(window.navigator.userAgent) && !(window as any).MSStream;
  window.addEventListener('beforeinstallprompt', onBeforeInstall);
  window.addEventListener('pwa-prompt-ready', onPromptReady);
  window.addEventListener('appinstalled', onInstalled);
  window.addEventListener('pwa-app-installed', onInstalled);
  if ((window as any).__pwaDeferredPrompt) notePrompt((window as any).__pwaDeferredPrompt);
  if (!isStandalone() && !dismissed()) showPill.value = true;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(watchReg).catch(() => {});
  }
});
onUnmounted(() => {
  if (typeof window === 'undefined') return;
  window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  window.removeEventListener('pwa-prompt-ready', onPromptReady);
  window.removeEventListener('appinstalled', onInstalled);
  window.removeEventListener('pwa-app-installed', onInstalled);
  if ('serviceWorker' in navigator) navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
});
</script>

<template>
  <div v-if="showPill" key="0" class="pwa-install-wrap" role="region" aria-label="Cài đặt ứng dụng từ điển">
    <button
      type="button"
      class="pwa-install-btn"
      :title="hasPrompt ? 'Bấm để cài app 1 chạm' : 'Xem hướng dẫn cài đặt app'"
      @click="install"
    >
      <span class="pwa-install-arrow" aria-hidden="true">⬇</span>
      <span>Cài app</span>
    </button>
    <button
      type="button"
      class="pwa-dismiss-btn"
      title="Ẩn trong 7 ngày"
      aria-label="Ẩn nút cài đặt 7 ngày"
      @click="dismiss"
    > × </button>
  </div>
  <div v-if="showToast" key="1" class="pwa-update-toast" role="status" aria-live="polite">
    <span class="pwa-update-text">Đã có bản từ điển mới</span>
    <button type="button" class="pwa-update-reload" @click="reloadUpdate">Tải lại</button>
    <button type="button" class="pwa-update-close" aria-label="Đóng thông báo cập nhật" @click="closeToast">×</button>
  </div>
  <div v-if="showSheet" class="pwa-sheet-backdrop" @click.self="showSheet = false">
    <div class="pwa-sheet" role="dialog" aria-modal="true" aria-label="Hướng dẫn cài đặt ứng dụng">
      <div class="pwa-sheet-header">
        <h3>Cài App tra từ điển offline</h3>
        <button type="button" class="pwa-sheet-x" aria-label="Đóng" @click="showSheet = false">×</button>
      </div>
      <ol v-if="isIos" key="0" class="pwa-guide-steps">
        <li>Bấm nút <strong>Chia sẻ</strong> ở thanh công cụ Safari.</li>
        <li>Chọn <strong>Thêm vào Màn hình chính</strong> rồi bấm <strong>Thêm</strong>.</li>
        <li>Mở app từ biểu tượng ngoài màn hình chính để tra cứu offline.</li>
      </ol>
      <ol v-else key="1" class="pwa-guide-steps">
        <li>Bấm biểu tượng <strong>Cài đặt</strong> trên thanh địa chỉ Chrome/Edge.</li>
        <li>Nếu không thấy, mở menu trình duyệt → <strong>Cài đặt ứng dụng / Install app</strong>.</li>
        <li>Mở app từ màn hình chính hoặc menu ứng dụng để tra cứu offline.</li>
      </ol>
      <p key="2" class="pwa-guide-note">Sau khi cài, toàn bộ 2.075 mục từ chạy 100% offline trên máy của bạn.</p>
      <button type="button" class="pwa-sheet-done" @click="showSheet = false">Đã hiểu</button>
    </div>
  </div>
</template>

<style scoped>
.pwa-install-wrap {
  position: fixed;
  left: 14px;
  bottom: calc(14px + env(safe-area-inset-bottom, 0px));
  z-index: 60;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 4px 4px 4px 6px;
  border-radius: 999px;
  background: var(--vp-c-brand-1);
  color: #fff;
  box-shadow: 0 8px 24px #0066cc5c;
}
.pwa-install-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: none;
  background: transparent;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
  padding: 6px 8px;
  cursor: pointer;
  white-space: nowrap;
}
.pwa-install-arrow { font-size: 13px; line-height: 1; }
.pwa-dismiss-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 50%;
  background: #ffffff2e;
  color: #fff;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.pwa-dismiss-btn:hover { background: #ffffff52; }
.pwa-update-toast {
  position: fixed;
  right: 14px;
  bottom: calc(14px + env(safe-area-inset-bottom, 0px));
  z-index: 65;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px 9px 14px;
  border-radius: 12px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  border: 1px solid var(--vp-c-brand-1);
  box-shadow: 0 12px 30px #00000038;
  font-size: 13px;
  font-weight: 600;
}
.pwa-update-reload {
  border: none;
  border-radius: 8px;
  padding: 5px 10px;
  background: var(--vp-c-brand-1);
  color: #fff;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}
.pwa-update-close {
  border: none;
  background: transparent;
  color: var(--vp-c-text-2);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  padding: 2px 4px;
}
.pwa-sheet-backdrop {
  position: fixed;
  top: 0; right: 0; bottom: 0; left: 0;
  z-index: 200;
  background: #0f172a8c;
  backdrop-filter: blur(3px);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 16px;
}
.pwa-sheet {
  width: min(440px, 100%);
  margin-bottom: env(safe-area-inset-bottom, 0px);
  border-radius: 16px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  border: 1px solid var(--vp-c-divider);
  padding: 18px 20px 20px;
  box-shadow: 0 20px 52px #00000052;
}
.pwa-sheet-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.pwa-sheet-header h3 { margin: 0; font-size: 16px; font-weight: 700; }
.pwa-sheet-x {
  width: 28px; height: 28px;
  border-radius: 8px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}
.pwa-guide-steps { margin: 0 0 14px; padding-left: 20px; font-size: 14px; line-height: 1.65; color: var(--vp-c-text-2); }
.pwa-guide-steps li + li { margin-top: 6px; }
.pwa-guide-steps strong { color: var(--vp-c-text-1); }
.pwa-guide-note {
  margin: 0 0 14px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--vp-c-text-2);
}
.pwa-sheet-done {
  width: 100%;
  padding: 10px 14px;
  border: none;
  border-radius: 10px;
  background: var(--vp-c-brand-1);
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}
@media (min-width: 960px) {
  .pwa-sheet-backdrop { align-items: center; }
  .pwa-sheet { margin-bottom: 0; }
}
</style>
