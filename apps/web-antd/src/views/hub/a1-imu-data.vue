<script lang="ts" setup>
// A1 IMU 数据菜单：列表(无版本按钮) -> 预览弹窗 左原始2D+3D / 右版本选择2D+3D / 右侧IMU数据框
// 配置化：内置数据/版本定义走 CFG，换项目只改配置。
import { nextTick, onMounted, ref } from 'vue';
import { Button, Card, message, Select, Table, Upload } from 'ant-design-vue';
import { API, api } from '#/api/hub';
import { buildImuShareHtml } from './a1-imu-share';
import { CFG3D, A1_3D } from './a1-3d'; // 3D 逻辑共享组件(预览/分享同一份)

const CFG = {
  builtin: [
    { id: 'imu-7', name: 'imu-20261230_7-暴力360.json.gz', url: '/a1-imu/imu-7.json.gz', size: 883039, imu_n: 5579, pitch: 179.7, roll: 175.5, note: 'V8' },
    { id: 'imu-6', name: 'imu-20261230_6-换手180串图.json.gz', url: '/a1-imu/imu-6.json.gz', size: 715543, imu_n: 5959, pitch: 21.8, roll: 62.9, note: 'V8' },
    { id: 'imu-5', name: 'imu-20261229_5-来回两圈+45度倾斜+上下.json.gz', url: '/a1-imu/imu-5.json.gz', size: 367987, imu_n: 2758, pitch: 65.5, roll: 64.8, note: '' },
    { id: 'imu-4', name: 'imu-20261229_4-来回两圈+45度倾斜+上下.json.gz', url: '/a1-imu/imu-4.json.gz', size: 269161, imu_n: 0, pitch: 0, roll: 0, note: '缺IMU' },
    { id: 'imu-1', name: 'imu-20261228_1-来回.json.gz', url: '/a1-imu/imu-1.json.gz', size: 284049, imu_n: 2104, pitch: 10.7, roll: 21.3, note: '' },
    { id: 'imu-2', name: 'imu-20261228_2-倾斜.json.gz', url: '/a1-imu/imu-2.json.gz', size: 404777, imu_n: 3226, pitch: 42.7, roll: 20.1, note: '' },
    { id: 'imu-3', name: 'imu-20261228_3-上下.json.gz', url: '/a1-imu/imu-3.json.gz', size: 376971, imu_n: 2714, pitch: 17.9, roll: 23.6, note: '' },
  ],
  versions: [
    { value: 'v1', label: 'v1 原始点云', fix: '传感器系未旋转', defect: '多层拖影' },
    { value: 'v2', label: 'v2 IMU融合·重力投影Yaw', fix: '重力投影Yaw+零偏限幅+ICP', defect: 'acc含线加速度、单帧单Yaw' },
    { value: 'v3', label: 'v3 墙面拉直·曼哈顿吸附', fix: '曼哈顿旋转+5cm吸附', defect: '整云拉直' },
    { value: 'v4', label: 'v4 三维Deskew·逐点补偿', fix: '逐点Yaw插值+三维投影+两阶段ICP', defect: '顶墙弥散、墙段待合并' },
    { value: 'v5', label: 'V5旧版 体素去重+墙段', fix: '三轴零偏+动态重力+Deskew163ms/-40ms+航向置信门控+墙对象追踪', defect: '假墙十字、顶墙部分观测' },
    { value: 'v8', label: 'V8 算法优化版+架构修复', fix: 'IMU倒置修正+断帧恢复+IRLS门控+峰值脊提墙；动态地图+PoseGraph闭环+走廊退化降权+局部曼哈顿+缺口高亮/闭合标绿', defect: '满屋跑未实测、数秒停帧单帧大步长仍在' },
    { value: 'v7', label: 'V7 全局重定位+防串图', fix: 'lost冻结防污染+dyaw±180全局重定位+位姿步长钳制+捏头/停滞跳过', defect: '暴力旋转仍有短墙碎段、轨迹跳变未完全消除' },
    { value: 'v6', label: 'V5 SO(3)+高度带+LogOdds墙', fix: '右手系SO(3)Mahony+reverse/+60msDeskew+z带过滤+射线清空+连续run提墙', defect: '墙RMS约5.5cm、门洞为凸窗推断待核验' },
  ],
};
const files = ref<any[]>([]); const cur = ref<any>(null); const data = ref<any>(null);
const showPreview = ref(false); const idx = ref(0); const playT = ref(0);
const playing = ref(false); const speed = ref(1); const SPEEDS = [0.1, 0.25, 0.5, 1, 2];
const version = ref('v5'); const info = ref('点预览查看');
// 3D 显示开关（配置化）：扫掠=旋转光束逐点对齐点生成(端点=最新生成点)，轨迹=位姿线，叠加=全累积；
// 关叠加只显示最近 overlayFrames 帧(一帧=一圈360点)，下拉选帧数或自定义输入，按帧龄淡出(越旧越淡、越新越清晰)
// CFG3D/A1_3D 来自共享组件 a1-3d.ts，分享页内嵌同一份，改 3D 只改那里
const sweepOn = ref(true); const trajOn = ref(true); const overlayOn = ref(true);
const overlaySel = ref<string>(String(CFG3D.defaultFrames)); // 下拉值：帧数或 'custom'
const customFrames = ref(CFG3D.defaultFrames);
function overlayFrames() { // 生效帧数：下拉预设或自定义输入，钳制 1..maxFrames
  const n = overlaySel.value === 'custom' ? Number(customFrames.value) : Number(overlaySel.value);
  return Math.min(CFG3D.maxFrames, Math.max(1, Math.round(n) || 1));
}
function onOverlaySel() { if (overlaySel.value === 'custom') customFrames.value = overlayFrames() === CFG3D.defaultFrames ? customFrames.value : overlayFrames(); draw(); }
function onCustomFrames() { if (Number(customFrames.value) >= 1) draw(); } // 输入当下生效；清空重输时不强行塞值
function clampCustomFrames() { customFrames.value = Math.min(CFG3D.maxFrames, Math.max(1, Math.round(Number(customFrames.value)) || 1)); draw(); }
const selWall = ref<any>(null); const rowsBox = ref<HTMLElement|null>(null); const ROW_H=28, WIN=90; const vStart=ref(0);
function onRowsScroll(){ const el=rowsBox.value; if(el) vStart.value=Math.max(0,Math.floor(el.scrollTop/ROW_H)-20); } const wallProgOn = ref(true); const wallLabelOn = ref(true);
function rawWalls() { return version.value === 'v8' ? (data.value?.walls8 || data.value?.walls7 || data.value?.walls6) : version.value === 'v7' ? (data.value?.walls7 || data.value?.walls6) : version.value === 'v6' ? data.value?.walls6 : data.value?.walls; }
function curWalls() { const w = rawWalls(); if (!w || !data.value) return w; return wallProgOn.value ? A1_3D.progWalls(w, data.value.frames, idx.value, version.value) : w.map((x:any)=>({ ...x, lengthNow: x.length, delta: 0, seen: x.frame_support })); }
function onWallClick(e: MouseEvent) { if (!['v5','v6','v7','v8'].includes(version.value) || !curWalls()) return; const c = e.target as HTMLCanvasElement; const r = c.getBoundingClientRect(); const W = c.clientWidth, H = c.clientHeight; const sc = Math.min(W, H) / 11 * zoom; const mx = (e.clientX - r.left) * W / r.width, my = (e.clientY - r.top) * H / r.height; let best: any = null, bd = 14; for (const w of curWalls()) { const ax = W/2 + w.start[0]*sc, ay = H/2 - w.start[1]*sc, bx = W/2 + w.end[0]*sc, by = H/2 - w.end[1]*sc; const dx = bx-ax, dy = by-ay; const t = Math.max(0, Math.min(1, ((mx-ax)*dx+(my-ay)*dy)/(dx*dx+dy*dy||1))); const dist = Math.hypot(mx-(ax+t*dx), my-(ay+t*dy)); if (dist < bd) { bd = dist; best = w; } } selWall.value = best; draw(); }
const errLog = ref<string[]>([]); const showErr = ref(false);
let raf = 0; let lastTs = 0; let zoom = 1; let z3 = 1; const rot = { ...CFG3D.defaultRot };
// 一键复位：只把 3D 视角方向转回初始角度，不动当前帧/播放/缩放/叠加开关，更不重置点阵数据
function resetView3() { rot.a = CFG3D.defaultRot.a; rot.e = CFG3D.defaultRot.e; draw(); }
if (typeof window !== 'undefined' && !(window as any).__a1imuerr) { (window as any).__a1imuerr = true;
  window.addEventListener('error', (e: any) => errLog.value.push(new Date().toLocaleTimeString() + ' ' + (e.message || e.error)));
  window.addEventListener('unhandledrejection', (e: any) => errLog.value.push(new Date().toLocaleTimeString() + ' ' + (e.reason?.message || e.reason))); }
const cols = [
  { title: '文件名', dataIndex: 'name' }, { title: 'IMU条数', key: 'imu_n', width: 90 },
  { title: '姿态范围', key: 'pose', width: 170 }, { title: '大小', key: 'size', width: 90 },
  { title: '状态', key: 'note', width: 90 }, { title: '操作', key: 'op', width: 220 },
];

async function load() {
  const r = await api('/api/files');
  const up = r.ok ? (await r.json()).files.filter((f: any) => /\.json(\.gz)?$/i.test(f.name)) : [];
  files.value = [...CFG.builtin, ...up.map((f: any) => ({ ...f, imu_n: '-', pitch: 0, roll: 0, note: '上传' }))];
}
async function fetchBuf(f: any): Promise<ArrayBuffer> {
  if (f.url) { const r = await fetch(f.url); if (!r.ok) throw new Error('内置数据加载失败'); return r.arrayBuffer(); }
  const r = await api('/api/files/' + f.id + '/content'); if (!r.ok) throw new Error('下载失败'); return r.arrayBuffer();
}
async function inflate(buf: ArrayBuffer): Promise<string> {
  const ds = new (window as any).DecompressionStream('gzip');
  const reader = new Response(new Blob([buf]).stream().pipeThrough(ds)).body!.getReader();
  const dec = new TextDecoder(); let out = '';
  for (;;) { const { done, value } = await reader.read(); if (done) break; out += dec.decode(value, { stream: true }); }
  return out + dec.decode();
}
// 上传的 {imu,a1} 原始JSON：客户端基础融合(v2)，v4同v2，原始含IMU导出不变
function convertRaw(d: any) {
  const imu = d.imu || []; const a1 = d.a1 || [];
  let yaw = 0; let lastMono = 0; let ai = 0; const frames: any[] = []; const t0 = a1[0]?.phone_mono || 0;
  const pushFrame = (f: any) => {
    const ranges = f.frame?.data?.ranges || []; const valid = ranges.filter((v: any) => v && v > 0.12 && v < 12);
    const raw: any[] = []; const world: any[] = [];
    ranges.forEach((v: number, k: number) => { if (v && v > 0.12 && v < 12 && k % 2 === 0) {
      raw.push([Math.sin(k * Math.PI / 180) * v, Math.cos(k * Math.PI / 180) * v, 1.7]);
      const a = yaw + k * Math.PI / 180; world.push([Math.sin(a) * v, Math.cos(a) * v, 1.7]); } });
    const r = imu[Math.min(imu.length - 1, Math.floor(frames.length / Math.max(1, a1.length) * imu.length))];
    const acc = r?.acc; const pitch = acc ? Math.atan2(acc[1], -acc[2]) * 57.3 : 0; const roll = acc ? Math.atan2(acc[0], -acc[2]) * 57.3 : 0;
    frames.push({ t: (f.phone_mono - t0) / 1000, pose: [0, 0, Math.round(yaw * 57.3 % 360)], pitch: +pitch.toFixed(1), roll: +roll.toFixed(1),
      gyro: r?.gyro || null, acc: acc || null, total: ranges.length, nulls: ranges.filter((v: any) => v == null).length,
      rmin: valid.length ? Math.min(...valid) : 0, rmax: valid.length ? Math.max(...valid) : 0, raw, v2: world, v4: world });
  };
  for (const r of imu) {
    if (lastMono) { const dt = (r.mono - lastMono) / 1000;
      if (dt > 0 && dt < 0.1) { const [ax, ay, az] = r.acc; const g = Math.hypot(ax, ay, az) || 9.8;
        yaw += (-(r.gyro[0] * ax + r.gyro[1] * ay + r.gyro[2] * az) / g - 0.2) * Math.PI / 180 * dt; } }
    lastMono = r.mono;
    while (ai < a1.length && a1[ai].phone_mono <= r.mono) pushFrame(a1[ai++]);
  }
  while (ai < a1.length) pushFrame(a1[ai++]);
  return { kind: 'a1-imu-v1', name: cur.value?.name, imu, a1, frames, walls: [] };
}
async function preview(f: any) {
  showPreview.value = true; cur.value = f; stop(); info.value = '加载中…';
  rot.a = CFG3D.defaultRot.a; rot.e = CFG3D.defaultRot.e; // 每次打开预览默认 2D上 朝上，与 2D 一致
  try {
    const buf = await fetchBuf(f);
    const text = new Uint8Array(buf)[0] === 0x1f ? await inflate(buf) : new TextDecoder().decode(buf);
    const d = JSON.parse(text);
    data.value = d.kind === 'a1-imu-v1' ? d : convertRaw(d);
    if (!data.value.frames?.length) throw new Error('没解析到帧');
    version.value = data.value.frames.some((f: any) => f.v8?.length) ? 'v8' : data.value.frames.some((f: any) => f.v7?.length) ? 'v7' : data.value.frames.some((f: any) => f.v6?.length) ? 'v6' : 'v5'; idx.value = data.value.frames.length - 1; playT.value = data.value.frames[idx.value].t;
    setTimeout(draw, 50);
  } catch (e: any) { info.value = '预览失败：' + (e.message || e); message.error(info.value); }
}
async function upload({ file, onSuccess, onError }: any) {
  try {
    const fd = new FormData(); fd.append('file', file);
    const r = await api('/api/upload', { method: 'POST', body: fd }); const d = await r.json();
    if (d.error) throw new Error(d.error);
    onSuccess(d); message.success('上传完成'); await load();
  } catch (e: any) { message.error(e.message || '上传失败'); onError(e); }
}
function cum(key: string) { return data.value ? A1_3D.cum(key, data.value.frames, idx.value) : []; }
// 3D 分组/扫掠/拉直/体素全走共享组件，这里只把预览页状态喂进去
function groups3(key: string) {
  return A1_3D.groups3(key, data.value.frames, idx.value, {
    sweepOn: sweepOn.value, overlayOn: overlayOn.value, overlayFrames: overlayFrames(),
    playing: playing.value, playT: playT.value });
}
function verPts() { let pts = cum(version.value);
  if (version.value === 'v3') pts = A1_3D.straighten(pts); if (['v5','v6','v7','v8'].includes(version.value)) pts = A1_3D.voxel(pts); return pts; }
function drawGyro(ctx: any, W: number, H: number, yawDeg: number, pitch: number, roll: number) {
  const yaw = (yawDeg || 0) * Math.PI / 180; const cx = W - 54, cy = H - 54, r = 30;
  ctx.save(); ctx.fillStyle = 'rgba(13,20,36,.88)'; ctx.beginPath(); ctx.arc(cx, cy, r + 14, 0, 7); ctx.fill();
  ctx.strokeStyle = '#2a3a5f'; ctx.stroke();
  const V: number[][] = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) V.push([x, y, z]);
  const cyaw = Math.cos(yaw), syaw = Math.sin(yaw), tilt = 0.65 + (pitch || 0) * 0.005, ct = Math.cos(tilt), st = Math.sin(tilt);
  const P = V.map(([x, y, z]) => { const x1 = x * cyaw - y * syaw, y1 = x * syaw + y * cyaw;
    const y2 = y1 * ct - z * st, z2 = y1 * st + z * ct; return [cx + x1 * r * 0.62, cy - z2 * r * 0.62 + y2 * r * 0.18]; });
  const E = [[0,1],[0,2],[0,4],[1,3],[1,5],[2,3],[2,6],[3,7],[4,5],[4,6],[5,7],[6,7]];
  const cols = ['#58a6ff', '#2ea043', '#e3b341'];
  E.forEach(([a, b], i) => { ctx.strokeStyle = cols[i % 3]; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(P[a][0], P[a][1]); ctx.lineTo(P[b][0], P[b][1]); ctx.stroke(); });
  const bx = cx + Math.sin(yaw + (roll || 0) * 0.01) * r * 0.5, by = cy - r * 0.72;
  const g = ctx.createRadialGradient(bx - 3, by - 3, 1, bx, by, 9); g.addColorStop(0, '#fff'); g.addColorStop(1, '#58a6ff');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx, by, 7, 0, 7); ctx.fill();
  ctx.fillStyle = '#8d9cbd'; ctx.font = '10px sans-serif'; ctx.fillText('IMU', cx - 10, cy + r + 20); ctx.restore();
}
function draw2(id: string, pts: any[], color: string, walls?: any[]) {
  const c = document.getElementById(id) as HTMLCanvasElement; if (!c) return;
  const W = c.clientWidth, H = c.clientHeight; c.width = W; c.height = H;
  const x = c.getContext('2d')!; x.fillStyle = '#050a14'; x.fillRect(0, 0, W, H);
  const sc = Math.min(W, H) / 11 * zoom; x.fillStyle = color;
  for (const p of pts) x.fillRect(W / 2 + p[0] * sc, H / 2 - p[1] * sc, 1.4, 1.4);
  if (walls?.length) { x.strokeStyle = '#f0f'; x.lineWidth = 2; x.beginPath();
    for (const w of walls) { x.moveTo(W / 2 + w.start[0] * sc, H / 2 - w.start[1] * sc); x.lineTo(W / 2 + w.end[0] * sc, H / 2 - w.end[1] * sc); } x.stroke(); x.font='11px sans-serif'; if (wallLabelOn.value) for (const w of walls) { x.fillStyle = w.delta > 0.02 ? '#ff0' : '#f8f'; x.fillText((w.id||'')+' '+(w.lengthNow??w.length)+'m'+(w.delta>0.02?' +'+w.delta:''), W/2+(w.start[0]+w.end[0])/2*sc+4, H/2-(w.start[1]+w.end[1])/2*sc-4); } if (selWall.value) { const w = selWall.value; x.strokeStyle = '#ff0'; x.lineWidth = 4; x.beginPath(); x.moveTo(W/2+w.start[0]*sc,H/2-w.start[1]*sc); x.lineTo(W/2+w.end[0]*sc,H/2-w.end[1]*sc); x.stroke(); } }
  if (version.value === 'v8' && data.value.coverage8 && idx.value >= data.value.frames.length - 1) {
    const cov = data.value.coverage8;
    for (const rm of cov.rooms || []) { x.fillStyle = 'rgba(95,214,138,.16)'; x.strokeStyle = '#5fd68a'; x.lineWidth = 2; x.beginPath();
      rm.polygon.forEach((p: any, i: number) => i ? x.lineTo(W/2+p[0]*sc, H/2-p[1]*sc) : x.moveTo(W/2+p[0]*sc, H/2-p[1]*sc));
      x.closePath(); x.fill(); x.stroke(); x.fillStyle = '#5fd68a'; x.font = '12px sans-serif';
      x.fillText('闭合 ' + rm.area_m2 + '㎡', W/2+rm.polygon[0][0]*sc+6, H/2-rm.polygon[0][1]*sc-6); }
    x.strokeStyle = '#ff5050'; x.lineWidth = 3; x.setLineDash([6, 4]);
    for (const g of cov.gaps || []) { x.beginPath(); x.moveTo(W/2+g.a[0]*sc, H/2-g.a[1]*sc); x.lineTo(W/2+g.b[0]*sc, H/2-g.b[1]*sc); x.stroke();
      x.fillStyle = '#ff7070'; x.font = '11px sans-serif';
      x.fillText(g.openEnd ? '开口' : '缺口' + g.len_m + 'm', W/2+(g.a[0]+g.b[0])/2*sc+4, H/2-(g.a[1]+g.b[1])/2*sc-4); }
    x.setLineDash([]);
  }
  const f = data.value.frames[idx.value];
  x.strokeStyle = '#e3b341'; x.beginPath();
  data.value.frames.slice(0, idx.value + 1).forEach((fr: any, i: number) => { const pp = version.value === 'v8' && fr.pose8 ? fr.pose8 : fr.pose; i ? x.lineTo(W / 2 + pp[0] * sc, H / 2 - pp[1] * sc) : x.moveTo(W / 2 + pp[0] * sc, H / 2 - pp[1] * sc); }); x.stroke();
  x.fillStyle = '#f44'; x.beginPath(); x.arc(W / 2 + f.pose[0] * sc, H / 2 - f.pose[1] * sc, 5, 0, 7); x.fill();
  drawGyro(x, W, H, f.pose[2], f.pitch, f.roll);
}
// groups: [{i, age, pts}]；opts.raw=原始系，opts.traj=画位姿轨迹(仅世界系版本)。绘制本体在共享组件。
function draw3(id: string, groups: any[], opts: any = {}) {
  const c = document.getElementById(id) as HTMLCanvasElement; if (!c) return;
  const W = c.clientWidth, H = c.clientHeight; c.width = W; c.height = H;
  const f = data.value.frames[idx.value];
  A1_3D.draw3(c.getContext('2d')!, W, H, groups, {
    rot, z3, idx: idx.value, frames: data.value.frames, version: version.value,
    raw: opts.raw, traj: opts.traj, sweepOn: sweepOn.value, trajOn: trajOn.value,
    overlayOn: overlayOn.value, overlayFrames: overlayFrames(),
    after: (x: any, w: number, h: number) => drawGyro(x, w, h, f.pose[2], f.pitch, f.roll) });
}
function draw() {
  if (!data.value) return;
  if (selWall.value) selWall.value = curWalls()?.find((w:any)=>w.id===selWall.value.id) || null;
  const rawPts = cum('v1'); const vp = verPts();
  draw2('imuRaw2', rawPts, '#e3b341'); draw3('imuRaw3', groups3('v1'), { raw: true });
  draw2('imuVer2', vp, '#2ea043', ['v5','v6','v7','v8'].includes(version.value) ? curWalls() : undefined);
  draw3('imuVer3', groups3(version.value), { traj: version.value !== 'v1' });
  const f = data.value.frames[idx.value];
  nextTick(()=>{ const el=rowsBox.value; if(!el) return; const top=idx.value*ROW_H; if(top<el.scrollTop||top>el.scrollTop+el.clientHeight-ROW_H){ el.scrollTop=Math.max(0,top-el.clientHeight/2); } vStart.value=Math.max(0,Math.floor(el.scrollTop/ROW_H)-20); });
  info.value = `${cur.value?.name} · ${playT.value.toFixed(1)}s · 帧 ${idx.value + 1}/${data.value.frames.length} · IMU ${data.value.imu?.length || 0}条 · ${CFG.versions.find((v) => v.value === version.value)?.label}`;
}
function frameAt(t: number) { let i = 0; while (i + 1 < data.value.frames.length && data.value.frames[i + 1].t <= t) i++; return i; }
function seek(t: number) { playT.value = t; idx.value = frameAt(t); draw(); }
function seekFrame(i: number) { idx.value = Math.min(data.value.frames.length-1, Math.max(0,i)); playT.value = data.value.frames[idx.value].t; draw(); }
function stop() { playing.value = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
function step(d: number) { stop(); idx.value = Math.min(data.value.frames.length - 1, Math.max(0, idx.value + d)); playT.value = data.value.frames[idx.value].t; draw(); }
function play() {
  if (playing.value) return stop();
  const dur = data.value.frames.at(-1).t; if (playT.value >= dur) seek(0);
  playing.value = true; lastTs = performance.now();
  const tick = (ts: number) => { if (!playing.value) return;
    playT.value += (ts - lastTs) / 1000 * speed.value; lastTs = ts;
    if (playT.value >= dur) { seek(dur); return stop(); }
    idx.value = frameAt(playT.value); draw(); raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);
}
function onWheel2(e: WheelEvent) { e.preventDefault(); zoom = Math.min(8, Math.max(0.3, zoom * Math.exp(-e.deltaY * 0.0012))); draw(); }
function onWheel3(e: WheelEvent) { e.preventDefault(); z3 = Math.min(8, Math.max(0.3, z3 * Math.exp(-e.deltaY * 0.0012))); draw(); }
let drag3: any = null;
function onDown3(e: PointerEvent) { drag3 = { x: e.clientX, y: e.clientY }; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); }
function onMove3(e: PointerEvent) { if (!drag3) return;
  A1_3D.dragRot(rot, e.clientX - drag3.x, e.clientY - drag3.y);
  drag3 = { x: e.clientX, y: e.clientY }; draw(); }
async function share(f: any) {
  try {
    message.loading({ content: '生成分享页…', key: 'share', duration: 0 });
    const buf = await fetchBuf(f); const u8 = new Uint8Array(buf); let bin = '';
    for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode(...u8.subarray(i, i + 32768));
    const html = buildImuShareHtml(f.name, btoa(bin));
    const file = new File([html], f.name.replace(/\.(gz|json)$/i, '') + '-IMU预览-' + new Date().toISOString().slice(0,16).replace(/[-:T]/g,'') + '.html', { type: 'text/html' });
    const fd = new FormData(); fd.append('file', file);
    const r = await api('/api/upload', { method: 'POST', body: fd }); const d = await r.json();
    if (!d.token) throw new Error(d.error || '分享失败');
    const link = API + '/f/' + d.token;
    await navigator.clipboard.writeText(link).catch(() => {});
    message.success({ content: '免登录分享链接已复制（3天过期，导出含IMU）：' + link, key: 'share', duration: 8 });
  } catch (e: any) { message.error({ content: e.message || '分享失败', key: 'share' }); }
}
async function exportData(f: any) {
  const buf = await fetchBuf(f); const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf])); a.download = f.name; a.click(); URL.revokeObjectURL(a.href);
}
onMounted(load);
</script>
<template>
  <div class="a1page">
    <div style="display:flex;justify-content:flex-end"><Button size="small" :danger="errLog.length > 0" @click="showErr = !showErr">控制台{{ errLog.length ? ` (${errLog.length})` : '' }}</Button></div>
    <div v-if="showErr" style="background:#0d1424;color:#f85149;font:12px monospace;padding:8px;border-radius:6px;max-height:160px;overflow:auto;white-space:pre-wrap">{{ errLog.length ? errLog.join('\n') : '无报错' }}</div>
    <Card title="A1 IMU 数据" :body-style="{ padding: '8px 12px' }">
      <Upload.Dragger :custom-request="upload" accept=".json,.gz" class="a1up">
        <p style="margin:4px">点击或拖拽上传 IMU 采集文件（.json 的 {imu,a1} / .json.gz），上传完在列表点预览</p>
      </Upload.Dragger>
      <div class="a1tbl"><Table :data-source="files" :columns="cols" row-key="id" size="small" :pagination="false" style="margin-top:6px">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'imu_n'">{{ record.imu_n }}</template>
          <template v-if="column.key === 'pose'">{{ record.imu_n ? `pitch ±${record.pitch}° · roll ±${record.roll}°` : '无 IMU（待重录）' }}</template>
          <template v-if="column.key === 'size'">{{ (record.size / 1024).toFixed(0) }} KB</template>
          <template v-if="column.key === 'note'"><span :style="{ color: record.note === '缺IMU' ? '#e3b341' : '#2ea043' }">{{ record.note || '可建图' }}</span></template>
          <template v-if="column.key === 'op'">
            <Button size="small" type="primary" @click="preview(record)">预览</Button>
            <Button size="small" @click="share(record)">分享</Button>
            <Button size="small" @click="exportData(record)">导出</Button>
          </template>
        </template>
      </Table></div>
      <p style="color:#888;font-size:12px;margin:6px 2px">右列顶部选版本后只显示该版本（2D + 3D）；右侧数据框含 IMU 姿态/角速度/加速度；分享与导出都带完整 IMU 数据。</p>
    </Card>

    <div v-if="showPreview" class="vermask" @click.self="showPreview = false">
      <div class="verbox">
        <div class="verhead"><b>预览 · {{ cur?.name }}</b><Button size="small" @click="showPreview = false">关闭</Button></div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:4px 2px">
          <Button size="small" @click="play">{{ playing ? '暂停' : '播放' }}</Button>
          <Button size="small" @click="step(-1)">上一帧</Button><Button size="small" @click="step(1)">下一帧</Button>
          <Button v-for="sp in SPEEDS" :key="sp" size="small" :type="speed === sp ? 'primary' : 'default'" @click="speed = sp">{{ sp }}x</Button>
          <label class="a1tog" title="旋转光束逐点对齐点生成：播放时光束随扫描转动，端点=云图最新生成点"><input type="checkbox" v-model="sweepOn" @change="draw" /> 3D扫掠</label>
          <label class="a1tog" title="所选版本3D位姿轨迹线"><input type="checkbox" v-model="trajOn" @change="draw" /> 3D轨迹</label>
          <label class="a1tog" title="开=全部帧叠加(现状)；关=只显示最近所选帧数(一帧=一圈360点)，越旧越淡、越新越清晰"><input type="checkbox" v-model="overlayOn" @change="draw" /> 3D叠加</label>
          <span v-if="!overlayOn" class="a1tog" title="关叠加时显示最近多少帧，可下拉选也可自定义输入">
            最近
            <select v-model="overlaySel" class="a1sel" @change="onOverlaySel">
              <option v-for="n in CFG3D.frameOptions" :key="n" :value="String(n)">{{ n }}帧</option>
              <option value="custom">自定义</option>
            </select>
            <input v-if="overlaySel === 'custom'" v-model.number="customFrames" type="number" min="1" :max="CFG3D.maxFrames" step="1" class="a1num" @input="onCustomFrames" @change="clampCustomFrames" />
            帧淡出
          </span>
          <Button size="small" title="只把3D视角方向转回初始角度(红箭头=2D平面上方)，不重置当前帧和3D点阵数据" @click="resetView3">3D视角复位</Button>
          <label class="a1tog" title="开=墙随播放逐帧出现/变长，黄色标本帧增长；关=直接显示最终墙"><input type="checkbox" v-model="wallProgOn" @change="draw" /> 墙逐帧生长</label>
          <label class="a1tog" title="显示/隐藏2D墙长数字标签"><input type="checkbox" v-model="wallLabelOn" @change="draw" /> 墙长数字</label>
          <input type="range" min="0" step="0.1" :max="data?.frames?.at(-1)?.t || 0" :value="playT" style="flex:1;min-width:120px" @input="seek(Number(($event.target as HTMLInputElement).value))" />
          <span style="font-size:13px;color:#9fb0c3">{{ info }}</span>
        </div>
        <table style="width:100%;font-size:12px;color:#9fb0c3;border-collapse:collapse;margin:2px 0">
          <tr><th align="left">版本记录表</th><th align="left">修复内容</th><th align="left">已知缺陷</th></tr>
          <tr v-for="v in CFG.versions" :key="v.value" :style="{ color: version === v.value ? '#2ea043' : '' }"><td>{{ v.label }}</td><td>{{ v.fix }}</td><td>{{ v.defect }}</td></tr>
        </table>
        <div class="a1wrap" v-if="data">
          <div class="a1col">
            <div class="a1lab">原始建图 2D · 什么都不过滤</div>
            <canvas id="imuRaw2" class="a1cv" @wheel="onWheel2"></canvas>
            <div class="a1lab">原始数据 3D（拖动旋转 / 滚轮缩放，高度粗略）</div>
            <canvas id="imuRaw3" class="a1cv" @wheel="onWheel3" @pointerdown="onDown3" @pointermove="onMove3" @pointerup="drag3 = null" @pointercancel="drag3 = null"></canvas>
          </div>
          <div class="a1col">
            <div class="a1lab">版本选择
              <Select v-model:value="version" size="small" style="width:260px" :options="CFG.versions" @change="draw" />
            </div>
            <canvas id="imuVer2" class="a1cv" title="点击紫色墙段反查来源帧" @wheel="onWheel2" @click="onWallClick"></canvas>
            <div class="a1lab">所选版本 3D（拖动旋转 / 滚轮缩放）</div>
            <canvas id="imuVer3" class="a1cv" @wheel="onWheel3" @pointerdown="onDown3" @pointermove="onMove3" @pointerup="drag3 = null" @pointercancel="drag3 = null"></canvas>
          </div>
          <div class="a1panel">
            <div class="a1cur" v-if="data.frames[idx]">
              <b>{{ playT.toFixed(1) }}s · 帧 {{ idx + 1 }}/{{ data.frames.length }} · IMU {{ data.imu?.length || 0 }}条</b>
              <div>位姿 x {{ data.frames[idx].pose[0] }} · y {{ data.frames[idx].pose[1] }} · yaw {{ data.frames[idx].pose[2] }}°</div>
              <div>IMU pitch {{ data.frames[idx].pitch }}° · roll {{ data.frames[idx].roll }}°</div>
              <div>gyro {{ data.frames[idx].gyro ? data.frames[idx].gyro.join('/') : '无' }} °/s</div>
              <div>acc {{ data.frames[idx].acc ? data.frames[idx].acc.join('/') : '无' }} m/s²</div>
              <div>测距 {{ data.frames[idx].total }}点 · 空{{ data.frames[idx].nulls }} · {{ data.frames[idx].rmin }}~{{ data.frames[idx].rmax }}m</div>
              <div v-if="['v5','v6','v7','v8'].includes(version) && curWalls()?.length">墙段 {{ curWalls().length }}/{{ rawWalls()?.length }} 已出现（点2D紫线反查，当前长/最终长，本帧增长黄色）：{{ curWalls().map((w: any) => (w.id||'') + ' ' + (w.lengthNow??w.length) + '/' + w.length + 'm' + (w.delta>0.02?' +'+w.delta:'')).join(' · ') }}</div>
              <div v-if="data.diag?.adopted">V5{{ data.diag.round ? '-' + data.diag.round : '' }} 航向闭合 {{ data.diag.adopted.yaw_closure_err_deg }}° · 平移闭合 {{ data.diag.adopted.closure_m }}m · 顶墙 {{ typeof data.diag.top_wall === 'string' ? data.diag.top_wall : (data.diag.top_wall?.best_horizontal_band_6cm ? data.diag.top_wall.best_horizontal_band_6cm.pts + '点@y' + data.diag.top_wall.best_horizontal_band_6cm.y : '—') }} · 校准bias {{ data.diag.calibration?.start?.bias_median?.join('/') || '—' }}</div>
              <div v-if="selWall" style="color:#ff0">{{ selWall.id }} 当前长{{ selWall.lengthNow ?? selWall.length }}/最终{{ selWall.length }}m 本帧{{ selWall.delta>0?'+'+selWall.delta:selWall.delta }} 首现帧#{{ (selWall.firstFrame??0)+1 }} 已观测{{ selWall.seen }}/{{ selWall.frame_support }}帧 角{{ selWall.angle }}° RMS{{ selWall.rms_cm }}cm 支持{{ selWall.frame_support }}帧 置信{{ selWall.confidence }}<br/>来源帧(点击跳转)：<span v-for="fi in selWall.source_frames" :key="fi" style="cursor:pointer;text-decoration:underline;margin-right:4px" @click="seek(data.frames[fi].t)">#{{ fi + 1 }}</span></div>
            </div>
            <div class="a1rows" ref="rowsBox" @scroll="onRowsScroll">
              <div :style="{height:(vStart*ROW_H)+'px'}"></div>
              <div v-for="(f, j) in data.frames.slice(vStart, vStart+WIN)" :key="vStart+j" class="a1row" :class="{ cur: vStart+j === idx, future: vStart+j > idx }" @click="seekFrame(vStart+j)">
                <span>#{{ vStart+j + 1 }} {{ f.t.toFixed(1) }}s</span><span>yaw {{ f.pose[2] }}°</span><span>p{{ f.pitch }}/r{{ f.roll }}</span>
              </div>
              <div :style="{height:(Math.max(0,data.frames.length-vStart-WIN)*ROW_H)+'px'}"></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
<style scoped>
.a1page{padding:10px;display:flex;flex-direction:column;gap:10px}
.a1up :deep(.ant-upload-drag){padding:2px 0}.a1tbl{overflow-x:auto}.a1tbl td{white-space:nowrap}
.vermask{position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:2000;display:flex;align-items:center;justify-content:center}
.verbox{background:#0d1424;color:#e6edf3;width:96vw;max-height:94vh;overflow:auto;border-radius:8px;padding:10px}
.verhead{display:flex;justify-content:space-between;align-items:center;padding:4px 2px 8px}
.a1wrap{display:flex;gap:8px;margin-top:6px;flex-wrap:nowrap;align-items:start}
.a1col{flex:1;min-width:280px;display:flex;flex-direction:column;gap:4px}
.a1lab{font-size:13px;color:#9fb0c3;padding:2px}
.a1tog{font-size:13px;color:#cde;cursor:pointer;white-space:nowrap;display:inline-flex;gap:4px;align-items:center}
.a1tog input{width:15px;height:15px;cursor:pointer}
.a1sel,.a1num{background:#111a2e;color:#e6edf3;border:1px solid #30405e;border-radius:4px;height:24px;padding:0 4px;font-size:13px}
.a1num{width:64px}
.a1cv{width:100%;height:34vh;display:block;border-radius:6px;background:#050a14;touch-action:none;cursor:grab}
.a1panel{width:330px;flex:none;height:72vh;background:#0b1220;color:#e6edf3;border-radius:6px;display:flex;flex-direction:column;font-size:13px}
.a1cur{padding:10px 12px;border-bottom:1px solid #30405e;line-height:1.7}
.a1rows{overflow-y:auto;flex:1}
.a1row{display:flex;gap:10px;height:28px;box-sizing:border-box;align-items:center;padding:5px 12px;cursor:pointer;white-space:nowrap;border-left:3px solid transparent}
.a1sec{padding:4px 12px;color:#7d8590;background:#111a2e;font-size:12px}
.a1row.cur{background:#1b2947;border-left-color:#2ea043}.a1row.future{opacity:.55}
@media (max-width:760px){.a1wrap{flex-wrap:wrap}.a1col{min-width:100%}.a1panel{width:100%;height:38vh}.a1cv{height:30vh}}
</style>
