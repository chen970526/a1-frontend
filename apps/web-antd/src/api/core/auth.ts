import { API } from '#/api/hub';
import { withLoading } from '#/api/loading';
export namespace AuthApi {
  export interface LoginParams { username?: string; password?: string; captcha?: string; captcha_id?: string; remember?: boolean }
  export interface LoginResult { accessToken: string; refresh_token?: string; must_change?: boolean; role?: string }
}
export async function loginApi(data: AuthApi.LoginParams) {
  const r = await withLoading(() => fetch(API + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }));
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || '登录失败');
  localStorage.setItem('token', d.token);
  if (data.remember !== false && d.refresh_token) localStorage.setItem('refresh_token', d.refresh_token);
  if (d.must_change) localStorage.setItem('must_change', '1');
  return { accessToken: d.token, refresh_token: d.refresh_token, must_change: d.must_change, role: d.role };
}
export async function refreshTokenApi() {
  const rt = localStorage.getItem('refresh_token');
  const r = await fetch(API + '/api/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: rt }) });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'refresh failed');
  localStorage.setItem('token', d.token); localStorage.setItem('refresh_token', d.refresh_token);
  return { data: d.token, status: 200 };
}
export async function logoutApi() {
  try { await withLoading(() => fetch(API + '/api/logout', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + (localStorage.getItem('token')||'') }, body: JSON.stringify({ refresh_token: localStorage.getItem('refresh_token') }) })); } catch {}
  localStorage.removeItem('token'); localStorage.removeItem('refresh_token');
}
export async function getAccessCodesApi() { return ['admin']; }
export async function getCaptchaApi() { const r = await withLoading(() => fetch(API + '/api/captcha')); return r.json(); }
