import { h } from 'vue';
import type { Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme';
import './style.css';
import DictSearch from './components/DictSearch.vue';
import Parallel from './components/Parallel.vue';
import LanguageToggle from './components/LanguageToggle.vue';
import PwaInstall from './components/PwaInstall.vue';

export default {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'nav-bar-content-after': () => h(LanguageToggle),
      'layout-bottom': () => h(PwaInstall),
    }),
  enhanceApp({ app }) {
    app.component('DictSearch', DictSearch);
    app.component('Parallel', Parallel);
  },
} satisfies Theme;
