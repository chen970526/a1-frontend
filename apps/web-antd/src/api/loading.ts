import { reactive } from 'vue';

/**
 * 全局 loading：请求计数防闪烁，最小显示 300ms。
 * 所有 API 请求默认走这里；后台静默请求（refresh token、上传分片）传 loading:false 跳过。
 */
export const globalLoading = reactive({ visible: false, count: 0, route: false });

/** 路由切换 loading 独立布尔（重定向会多次触发 beforeEach，不能用计数，会泄漏卡死） */
let routeTimer: ReturnType<typeof setTimeout> | null = null;
export function startRouteLoading() {
  globalLoading.route = true;
  if (routeTimer) clearTimeout(routeTimer);
  routeTimer = setTimeout(() => { globalLoading.route = false; }, 8000); // 兜底防卡死
}
export function stopRouteLoading() {
  globalLoading.route = false;
  if (routeTimer) { clearTimeout(routeTimer); routeTimer = null; }
}

const MIN_MS = 300;
let shownAt = 0;
let hideTimer: ReturnType<typeof setTimeout> | null = null;

export function startLoading() {
  globalLoading.count++;
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  if (!globalLoading.visible) shownAt = Date.now();
  globalLoading.visible = true;
}

export function stopLoading() {
  globalLoading.count = Math.max(0, globalLoading.count - 1);
  if (globalLoading.count > 0) return;
  const wait = Math.max(0, MIN_MS - (Date.now() - shownAt));
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    if (globalLoading.count === 0) globalLoading.visible = false;
    hideTimer = null;
  }, wait);
}

/** 包裹一个异步任务，期间显示全局 loading（异常也会关）。 */
export async function withLoading<T>(fn: () => Promise<T>): Promise<T> {
  startLoading();
  try {
    return await fn();
  } finally {
    stopLoading();
  }
}
