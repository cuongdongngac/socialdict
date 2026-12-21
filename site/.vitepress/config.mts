import { defineConfig } from 'vitepress';

const inlineHead = `(function(){try{var e=localStorage.getItem("bilingual-book-mode");e!=="vi"&&e!=="en"&&(e="vi"),document.documentElement.dataset.bilingualMode=e,document.documentElement.classList.add("bilingual-mode-"+e)}catch{document.documentElement.dataset.bilingualMode="vi",document.documentElement.classList.add("bilingual-mode-vi")}window.__pwaDeferredPrompt=null,window.addEventListener("beforeinstallprompt",function(n){n.preventDefault(),window.__pwaDeferredPrompt=n,window.dispatchEvent(new Event("pwa-prompt-ready"))}),window.addEventListener("appinstalled",function(){window.__pwaDeferredPrompt=null,window.dispatchEvent(new Event("pwa-app-installed"))})})();`;

const bi = (vi: string, en: string) =>
  `<span class="nav-bi"><span class="nav-vi">${vi}</span><span class="nav-en">${en}</span></span>`;

export default defineConfig({
  lang: 'vi-VN',
  title: 'Oxford Dictionary of Sociology',
  description: 'Từ điển Xã hội học Oxford song ngữ Anh–Việt: tra cứu 2.075 mục từ offline',
  appearance: false,
  cleanUrls: true,
  outline: false,
  scrollOffset: 134,
  srcExclude: ['**/BILINGUAL_DICT_RULE.md', '**/NAVIGATION_RULE.md'],
  head: [
    ['link', { rel: 'stylesheet', href: '/vendor/katex/katex.min.css' }],
    ['link', { rel: 'manifest', href: '/manifest.webmanifest' }],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/icons/icon.svg' }],
    ['link', { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/icons/icon-32.png' }],
    ['link', { rel: 'icon', type: 'image/png', sizes: '192x192', href: '/icons/icon-192.png' }],
    ['link', { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' }],
    ['meta', { name: 'theme-color', content: '#0066cc' }],
    ['meta', { name: 'mobile-web-app-capable', content: 'yes' }],
    ['meta', { name: 'apple-mobile-web-app-capable', content: 'yes' }],
    ['meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'default' }],
    ['meta', { name: 'apple-mobile-web-app-title', content: 'SocioDict' }],
    ['script', {}, inlineHead],
  ],
  themeConfig: {
    siteTitle: 'Oxford Sociology Dict',
    nav: [
      { text: bi('Tra từ', 'Lookup'), link: '/' },
      { text: bi('Hướng dẫn', 'Guide'), link: '/guide' },
    ],
    docFooter: {
      prev: bi('Trang trước', 'Previous'),
      next: bi('Trang tiếp', 'Next'),
    },
    returnToTopLabel: 'Lên đầu trang',
    sidebar: false,
  },
});
