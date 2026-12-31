<script lang="ts" setup>
import { computed } from 'vue';

import { useAntdDesignTokens } from '@vben/hooks';
import { i18n, localeDirection } from '@vben/locales';
import { preferences, usePreferences } from '@vben/preferences';

import { App, ConfigProvider, Spin, theme } from 'ant-design-vue';

import { globalLoading } from '#/api/loading';
import { antdLocale } from '#/locales';

defineOptions({ name: 'App' });

const { isDark } = usePreferences();
const { tokens } = useAntdDesignTokens();
const direction = computed(() => localeDirection(i18n.global.locale.value));

const tokenTheme = computed(() => {
  const algorithm = isDark.value
    ? [theme.darkAlgorithm]
    : [theme.defaultAlgorithm];

  // antd 紧凑模式算法
  if (preferences.app.compact) {
    algorithm.push(theme.compactAlgorithm);
  }

  return {
    algorithm,
    token: tokens,
  };
});
</script>

<template>
  <ConfigProvider
    :direction="direction"
    :locale="antdLocale"
    :theme="tokenTheme"
  >
    <App>
      <RouterView />
      <!-- 全局 loading：所有 API 请求/切页面期间全屏遮罩，防重复点击 -->
      <div v-if="globalLoading.visible || globalLoading.route" class="hub-global-loading">
        <Spin size="large" tip="加载中…" />
      </div>
    </App>
  </ConfigProvider>
</template>

<style>
.hub-global-loading {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgb(255 255 255 / 55%);
  backdrop-filter: blur(1px);
}
.dark .hub-global-loading {
  background: rgb(0 0 0 / 45%);
}
</style>
