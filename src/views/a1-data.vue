<script lang="ts" setup>
// A1 数据菜单：上传采集压缩文件(.gz/.zip) -> 列表点击同屏预览静态绘制（栅格/墙线/轨迹）。
// 配置化：内置数据、阈值、颜色走 CFG，换项目只改配置。
import { onMounted, ref } from 'vue';
import { Button, Card, message, Table, Upload } from 'ant-design-vue';
import { API, api, getToken } from '#/api/hub';
import { buildShareHtml } from './a1-share';
// @ts-ignore JS port of manhattan_walls.py
import { extractManhattan } from './manhattan.js';

const CFG = {
  builtin: [
    { id: 'imu-1', name: 'imu-20261228_1-来回.json.gz', url: '/a1-data/imu-1.json.gz', size: 109568, imu: true },
    { id: 'imu-2', name: 'imu-20261228_2-倾斜.json.gz', url: '/a1-data/imu-2.json.gz', size: 152576, imu: true },
    { id: 'imu-3', name: 'imu-20261228_3-上下.json.gz', url: '/a1-data/imu-3.json.gz', size: 142336, imu: true },
    { id: 'builtin-135655', name: 'a1-20261227_135655.jsonl.gz', url: '/a1-data/a1-20261227_135655.jsonl.gz', size: 843776 },
    { id: 'builtin-191348', name: 'a1-20261227_191348.jsonl.gz', url: '/a1-data/a1-20261227_191348.jsonl.gz', size: 522240 },
    { id: 'builtin-194714', name: 'a1-20261227_194714.jsonl.gz', url: '/a1-data/a1-20261227_194714.jsonl.gz', size: 357555 },
    { id: 'builtin-200421', name: 'a1-20261227_200421.jsonl.gz', url: '/a1-data/a1-20261227_200421.jsonl.gz', size: 188416 },
  ],
  occThresh: 49, maxRange: 8, colors: { bg: '#0b1220', pts: '#2ea043', wall: '#f0f6fc', traj: '#e3b341', pose: '#f85149' },
};
const files = ref<any[]>([]); const cur = ref<any>(null); const info = ref('点列表一行预览');
const frames = ref<any[]>([]); const scanList = ref<any[]>([]); const idx = ref(0); const playing = ref(false); const speed = ref(1);
const playT = ref(0); const SPEEDS = [0.1, 0.25, 0.5, 1, 2];
const cv = ref<HTMLCanvasElement>(); const cvRaw = ref<HTMLCanvasElement>(); let rawAll: number[] = []; let scanRows: any[] = []; const scanIdx = ref(0); let droppedStale = 0;
const view = { zoom: 1, panX: 0, panY: 0 }; let baseB: any = null; const rowsEl = ref<HTMLElement>(); let raf = 0; let lastTs = 0;
const showVersions = ref(false);
const verIdx = ref(0); const verT = ref(0); const verPlaying = ref(false); const verSpeed = ref(1); let verRaf = 0; let verLast = 0;
const showPreview = ref(false);
const errLog = ref<string[]>([]); const showErr = ref(false);
if (typeof window !== 'undefined' && !(window as any).__a1err) { (window as any).__a1err = true;
 window.addEventListener('error', (e: any) => errLog.value.push(new Date().toLocaleTimeString() + ' ' + (e.message || e.error)));
 window.addEventListener('unhandledrejection', (e: any) => errLog.value.push(new Date().toLocaleTimeString() + ' ' + (e.reason?.message || e.reason))); }
const cols = [{ title: '文件名', dataIndex: 'name' }, { title: '大小', key: 'size', width: 90 }, { title: '来源', key: 'src', width: 86 }, { title: '操作', key: 'op', width: 300 }];

async function load() {
  const r = await api('/api/files');
  const up = r.ok ? (await r.json()).files.filter((f: any) => /\.(gz|zip|json)$/i.test(f.name)) : [];
  files.value = [...CFG.builtin.map((b) => ({ ...b, src: b.imu ? '内置·IMU' : '内置' })), ...up.map((f: any) => ({ ...f, src: '上传' }))];
}
async function upload({ file, onProgress, onSuccess, onError }: any) {
  try {
    if (!/\.(gz|zip|json)$/i.test(file.name)) throw new Error('只收 .gz/.zip 采集文件');
    const CH = 10 * 1024 * 1024, total = Math.ceil(file.size / CH) || 1;
    const init = await (await api('/api/upload/init', { loading: false, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: file.name, size: file.size }) })).json();
    if (init.error) throw new Error(init.error);
    const parts: any[] = [];
    for (let i = 0; i < total; i++) {
      const part = await new Promise<any>((res, rej) => { const xhr = new XMLHttpRequest();
        xhr.open('POST', API + '/api/upload/part?key=' + encodeURIComponent(init.key) + '&upload_id=' + encodeURIComponent(init.upload_id) + '&part=' + (i + 1));
        xhr.setRequestHeader('Authorization', 'Bearer ' + getToken());
        xhr.upload.onprogress = (e: any) => { if (e.lengthComputable) onProgress({ percent: Math.round((i * CH + e.loaded) / file.size * 100) }); };
        xhr.onload = () => xhr.status < 300 ? res(JSON.parse(xhr.responseText)) : rej(new Error(xhr.responseText));
        xhr.onerror = rej; xhr.send(file.slice(i * CH, (i + 1) * CH)); });
      parts.push(part);
    }
    const done = await (await api('/api/upload/complete', { loading: false, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: init.id, key: init.key, upload_id: init.upload_id, name: file.name, size: file.size, mime: file.type, parts }) })).json();
    if (done.error) throw new Error(done.error);
    onProgress({ percent: 100 }); onSuccess(done); message.success('上传完成'); await load();
    const f = files.value.find((x) => x.id === done.id); if (f) preview(f);
  } catch (e: any) { message.error(e.message || '上传失败'); onError(e); }
}
async function fetchBuf(f: any): Promise<ArrayBuffer> {
  if (f.url) { const r = await fetch(f.url); if (!r.ok) throw new Error('内置数据加载失败'); return r.arrayBuffer(); }
  const r = await api('/api/files/' + f.id + '/content'); if (!r.ok) throw new Error('下载失败'); return r.arrayBuffer();
}
async function inflate(buf: ArrayBuffer, fmt: string): Promise<string> {
  const ds = new (window as any).DecompressionStream(fmt);
  const reader = new Response(new Blob([buf]).stream().pipeThrough(ds)).body!.getReader();
  const dec = new TextDecoder(); let out = '';
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; out += dec.decode(value, { stream: true }); } }
  catch { /* 截断 gz：保留已解出部分 */ }
  return out + dec.decode();
}
async function unzipFirst(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const v = new DataView(buf); const u8 = new Uint8Array(buf);
  for (let i = 0; i + 30 < u8.length; i++) {
    if (v.getUint32(i, true) !== 0x04034b50) continue;
    const method = v.getUint16(i + 8, true), csize = v.getUint32(i + 18, true);
    const nlen = v.getUint16(i + 26, true), elen = v.getUint16(i + 28, true);
    const name = new TextDecoder().decode(u8.slice(i + 30, i + 30 + nlen));
    const start = i + 30 + nlen + elen;
    if (!/\.(gz|jsonl)$/i.test(name) || !csize) { i = start + csize - 1; continue; }
    const comp = buf.slice(start, start + csize);
    if (method === 0) return comp;
    const ds = new (window as any).DecompressionStream('deflate-raw');
    return new Response(new Blob([comp]).stream().pipeThrough(ds)).arrayBuffer();
  }
  throw new Error('zip 里没找到 .gz/.jsonl');
}
function parse(text: string) {
  const maps: any[] = [], traj: any[] = [], scans: any[] = [], odoms: any[] = []; let t0 = 0;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue; let d: any; try { d = JSON.parse(line); } catch { continue; }
    if (!t0 && d.t) t0 = d.t;
    if (d.type === 'pose' && Array.isArray(d.pose)) traj.push({ t: d.t - t0, x: d.pose[0], y: d.pose[1] });
    if (d.type === 'odom') odoms.push({ t: d.t - t0, yaw: d.yaw, wz: d.wz });
    if (d.type === 'scan' && d.ranges) scans.push({ ...d, rt: d.t - t0, valid: d.ranges.filter((r: any) => r != null && r > 0.15 && r < CFG.maxRange).length, total: d.ranges.length, nulls: d.ranges.filter((r: any) => r == null).length, rmin: Math.min(...d.ranges.filter((r: any) => r != null)), rmax: Math.max(...d.ranges.filter((r: any) => r != null)) });
    if (d.type === 'map' && d.w > 0 && d.h > 0 && Math.abs(d.ox) < 1e4) {
      const pts: number[][] = [];
      const push = (k: number, val: number) => { if (val > CFG.occThresh) pts.push([d.ox + (k % d.w) * d.res, d.oy + Math.floor(k / d.w) * d.res]); };
      if (Array.isArray(d.rle)) { let k = 0; for (const [val, n] of d.rle) { for (let j = 0; j < n; j++) push(k++, val); } }
      else if (Array.isArray(d.data)) d.data.forEach((val: number, k: number) => push(k, val));
      let dataArr: number[] = [];
      if (Array.isArray(d.rle)) { for (const [val, n] of d.rle) for (let j = 0; j < n; j++) dataArr.push(val); }
      else if (Array.isArray(d.data)) dataArr = d.data;
      const mw = extractManhattan({ w: d.w, h: d.h, res: d.res, ox: d.ox, oy: d.oy, data: dataArr });
      maps.push({ t: d.t - t0, pts, walls: mw.walls, doorways: mw.doorways, pose: Array.isArray(d.pose) ? d.pose : null });
    }
  }
  if (!maps.length && scans.length) { // 无 map 帧（如 pose 冻结组）：scan+最近 pose 累积重建
    const acc: number[][] = []; let pi = 0;
    scans.forEach((s, si) => {
      while (pi + 1 < traj.length && traj[pi + 1].t + t0 <= s.t) pi++;
      const p = traj[pi]; const yaw = 0;
      s.ranges.forEach((r: number, i: number) => { if (r > 0.15 && r < CFG.maxRange) { const a = s.angle_min + i * s.angle_increment + yaw; acc.push([(p?.x || 0) + r * Math.cos(a), (p?.y || 0) + r * Math.sin(a)]); } });
      if (si % 10 === 9 || si === scans.length - 1) maps.push({ t: s.t - t0, pts: [...acc], walls: [], pose: p ? [p.x, p.y, 0] : null, rebuilt: true });
    });
  }
  rawAll = [];
  const rawCum: { t: number; n: number }[] = [];
  for (const sc of scans) {
    const pose = Array.isArray(sc.pose) ? sc.pose : [0, 0, 0];
    sc.ranges.forEach((r: any, i: number) => {
      if (r == null || !(r > 0)) return;
      const a = sc.angle_min + i * sc.angle_increment + (pose[2] || 0);
      rawAll.push(pose[0] + r * Math.cos(a), pose[1] + r * Math.sin(a));
    });
    rawCum.push({ t: sc.rt, n: rawAll.length / 2 });
  }
  let si2 = 0, oi = 0, ri = 0;
  for (const m of maps) {
    while (si2 + 1 < scans.length && scans[si2 + 1].rt <= m.t) si2++;
    while (oi + 1 < odoms.length && odoms[oi + 1].t <= m.t) oi++;
    const sc = scans[si2], od = odoms[oi];
    m.meta = { valid: sc?.valid ?? 0, total: sc?.total ?? 0, ratio: sc?.total ? sc.valid / sc.total : 0,
      yaw: m.pose?.[2] ?? od?.yaw ?? 0, wz: od?.wz ?? 0 };
    m.warn = Math.abs(m.meta.wz) > 0.8 || (m.meta.total > 0 && m.meta.ratio < 0.5);
    while (ri + 1 < rawCum.length && rawCum[ri + 1].t <= m.t) ri++;
    m.rawN = rawCum.length && rawCum[0].t <= m.t ? rawCum[ri].n : 0;
  }
  scanRows = scans.map((sc) => {
    let od: any = null;
    for (const o of odoms) { if (o.t <= sc.rt) od = o; else break; }
    const pose = Array.isArray(sc.pose) ? sc.pose : [0, 0, 0];
    return { t: sc.rt, total: sc.total, nulls: sc.nulls ?? 0, rmin: sc.rmin, rmax: sc.rmax,
      x: pose[0], y: pose[1], yaw: pose[2] || 0, wz: od?.wz ?? 0 };
  });
  droppedStale = 0;
  while (maps.length > 2 && maps[0].pts.length > maps[1].pts.length * 3 && maps[0].pts.length > 1000) { maps.shift(); droppedStale++; }
  return { maps, traj };
}

function parseImu(text: string) {
  const d = JSON.parse(text);
  let fusedFrames: any[] = [], trajArr: any[] = [], rawFrames: any[] = [];
  if (d.kind === 'imu-fused') { fusedFrames = d.frames; trajArr = d.traj; rawFrames = d.raw; (window as any).__v4 = d.v4 || null; }
  else if (Array.isArray(d.imu) && Array.isArray(d.a1)) {
    // IMU融合 v4: 重力投影yaw + 零偏限幅 + 网格ICP平移
    let yaw = 0, px = 0, py = 0, lastMono = 0; const grid: any = {}; const ptsAll: any[] = [];
    let ai = 0;
    for (const r of d.imu) {
      if (lastMono) { const dt = (r.mono - lastMono) / 1000;
        if (dt > 0 && dt < 0.1) { const [ax, ay, az] = r.acc; const g = Math.hypot(ax, ay, az) || 9.8;
          const om = -(r.gyro[0] * ax + r.gyro[1] * ay + r.gyro[2] * az) / g; yaw += (om - 0.2) * Math.PI / 180 * dt; } }
      lastMono = r.mono;
      while (ai < d.a1.length && d.a1[ai].phone_mono <= r.mono) {
        const ranges = d.a1[ai].frame?.data?.ranges || []; ai++;
        const raw: any[] = [], world: any[] = [];
        ranges.forEach((v: number, k: number) => { if (v && v > 0.12 && v < 12) {
          raw.push([Math.sin(k * Math.PI / 180) * v, Math.cos(k * Math.PI / 180) * v]);
          const a = yaw + k * Math.PI / 180; world.push([px + Math.sin(a) * v, py + Math.cos(a) * v]); } });
        if (ptsAll.length > 500) for (let it = 0; it < 5; it++) { let sx = 0, sy = 0, n = 0;
          for (let k = 0; k < world.length; k += 3) { const [wx, wy] = world[k]; let best: any = null, bd = 0.09;
            for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) { const cell = grid[Math.round(wx / 0.05 + gx) + ',' + Math.round(wy / 0.05 + gy)]; if (!cell) continue;
              for (const c of cell) { const dx = c[0] - wx, dy = c[1] - wy, d2 = dx * dx + dy * dy; if (d2 < bd) { bd = d2; best = [dx, dy]; } } }
            if (best) { sx += best[0]; sy += best[1]; n++; } }
          if (n < 30) break; let mx = sx / n, my = sy / n; const ml = Math.hypot(mx, my);
          if (ml > 0.1) { mx *= 0.1 / ml; my *= 0.1 / ml; } px += mx; py += my;
          world.forEach((w: any) => { w[0] += mx; w[1] += my; }); if (ml < 0.005) break; }
        world.forEach((w: any) => { ptsAll.push(w); const gk = Math.round(w[0] / 0.05) + ',' + Math.round(w[1] / 0.05); (grid[gk] = grid[gk] || []).push(w); });
        fusedFrames.push(world.filter((_: any, i: number) => i % 2 === 0));
        rawFrames.push(raw.filter((_: any, i: number) => i % 2 === 0));
        trajArr.push([px, py]);
      }
    }
  } else throw new Error('不是 IMU 数据格式');
  const maps: any[] = []; rawAll = []; const rawCum: any[] = [];
  fusedFrames.forEach((fr: any, i: number) => {
    (rawFrames[i] || []).forEach((p: any) => rawAll.push(p[0], p[1]));
    rawCum.push(rawAll.length / 2);
    if (true) {
      const pts = fusedFrames.slice(0, i + 1).flat();
      maps.push({ t: i * 0.2, pts, walls: [], doorways: [], pose: trajArr[i] ? [trajArr[i][0], trajArr[i][1], 0] : null, rawN: rawCum[i], imu: true, meta: {}, warn: false });
    }
  });
  scanRows = fusedFrames.map((fr: any, i: number) => ({ t: i * 0.2, total: (rawFrames[i] || []).length * 2, nulls: 0, rmin: 0.12, rmax: 12, x: trajArr[i]?.[0] || 0, y: trajArr[i]?.[1] || 0, yaw: 0, wz: 0 }));
  droppedStale = 0;
  return { maps, traj: trajArr.map((t: any, i: number) => ({ t: i * 0.2, x: t[0], y: t[1] })) };
}

async function preview(f: any, open = true) { if (open) showPreview.value = true;
  cur.value = f; stop(); info.value = '加载中…';
  try {
    let buf = await fetchBuf(f);
    if (/\.zip$/i.test(f.name)) buf = await unzipFirst(buf);
    const text = /\.gz$/i.test(f.name) || new Uint8Array(buf)[0] === 0x1f ? await inflate(buf, 'gzip') : new TextDecoder().decode(buf);
    const { maps, traj } = (f.imu || /\.json$/i.test(f.name)) ? parseImu(text) : parse(text);
    if (!maps.length) throw new Error('没解析到 map/scan 帧');
    frames.value = maps.map((m) => ({ ...m, traj: traj.filter((p) => p.t <= m.t) }));
    scanList.value = scanRows;
    const last = frames.value.at(-1);
    const xs = last.pts.map((p: any) => p[0]).sort((a: number, b: number) => a - b);
    const ys = last.pts.map((p: any) => p[1]).sort((a: number, b: number) => a - b);
    const q = (a: number[], f: number) => a[Math.min(a.length - 1, Math.max(0, Math.floor(a.length * f)))] ?? 0;
    let mnx = q(xs, 0.01), mxx = q(xs, 0.99), mny = q(ys, 0.01), mxy = q(ys, 0.99);
    baseB = mnx <= mxx ? { mnx, mxx, mny, mxy } : { mnx: -5, mxx: 5, mny: -5, mxy: 5 };
    view.zoom = 1; view.panX = 0; view.panY = 0;
    idx.value = frames.value.length - 1; playT.value = frames.value[idx.value].t; draw();
  } catch (e: any) { info.value = '预览失败：' + (e.message || e); message.error(info.value); }
}


function drawGyro(ctx: any, W: number, H: number, yaw: number) {
  yaw = isFinite(yaw) ? yaw : 0; const cx = W - 54, cy = H - 54, r = 30;
  ctx.save(); ctx.fillStyle = 'rgba(13,20,36,.88)'; ctx.beginPath(); ctx.arc(cx, cy, r + 14, 0, 7); ctx.fill();
  ctx.strokeStyle = '#2a3a5f'; ctx.stroke();
  const V: number[][] = [];
  for (const x of [-1,1]) for (const y of [-1,1]) for (const z of [-1,1]) V.push([x,y,z]);
  const cyaw = Math.cos(yaw), syaw = Math.sin(yaw), tilt = 0.65, ct = Math.cos(tilt), st = Math.sin(tilt);
  const P = V.map(([x,y,z]) => { const x1 = x*cyaw - y*syaw, y1 = x*syaw + y*cyaw;
    const y2 = y1*ct - z*st, z2 = y1*st + z*ct; return [cx + x1*r*0.62, cy - z2*r*0.62 + y2*r*0.18, y2]; });
  const E = [[0,1],[0,2],[0,4],[1,3],[1,5],[2,3],[2,6],[3,7],[4,5],[4,6],[5,7],[6,7]];
  const cols = ['#58a6ff','#2ea043','#e3b341'];
  E.forEach(([a,b],i) => { ctx.strokeStyle = cols[i%3]; ctx.lineWidth = 1.6; ctx.beginPath();
    ctx.moveTo(P[a][0],P[a][1]); ctx.lineTo(P[b][0],P[b][1]); ctx.stroke(); });
  // gravity ball on cube top direction
  const bx = cx + Math.sin(yaw)*r*0.5, by = cy - r*0.72;
  const g = ctx.createRadialGradient(bx-3,by-3,1,bx,by,9); g.addColorStop(0,'#fff'); g.addColorStop(1,'#58a6ff');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx,by,7,0,7); ctx.fill();
  ctx.fillStyle = '#8d9cbd'; ctx.font = '10px sans-serif'; ctx.fillText('IMU', cx-10, cy+r+20); ctx.restore();
}


function draw() { if (!cv.value || !cvRaw.value) return; if (showVersions.value) drawVersions();
  if (!frames.value.length) return;
  const fr = frames.value[idx.value];
  const { mnx: minX, mxx: maxX, mny: minY, mxy: maxY } = baseB || { mnx: -5, mxx: 5, mny: -5, mxy: 5 };
  const paint = (c: HTMLCanvasElement | undefined, raw: boolean) => {
    if (!c) return;
    const W = c.clientWidth, H = c.clientHeight; c.width = W; c.height = H;
    const ctx = c.getContext('2d')!; ctx.fillStyle = CFG.colors.bg; ctx.fillRect(0, 0, W, H);
    const s = fr.imu ? (W / 900 * 80) * view.zoom : Math.min(W / Math.max(1, maxX - minX), H / Math.max(1, maxY - minY)) * 0.82 * view.zoom;
    const cx = fr.imu ? view.panX : (minX + maxX) / 2 + view.panX, cy = fr.imu ? view.panY : (minY + maxY) / 2 + view.panY;
    const X = (x: number) => W / 2 + (x - cx) * s, Y = (y: number) => H / 2 - (y - cy) * s;
    if (raw) {
      ctx.fillStyle = '#e3b341';
      const n = fr.rawN || 0;
      for (let i = 0; i < n; i++) ctx.fillRect(X(rawAll[i * 2]), Y(rawAll[i * 2 + 1]), 1, 1);
    } else {
      ctx.fillStyle = CFG.colors.pts; for (const [x, y] of fr.pts) ctx.fillRect(X(x), Y(y), 1, 1);
      ctx.strokeStyle = CFG.colors.wall; ctx.lineWidth = 2; ctx.beginPath();
      for (const w of fr.walls) { ctx.moveTo(X(w[0]), Y(w[1])); ctx.lineTo(X(w[2]), Y(w[3])); } ctx.stroke();
      ctx.strokeStyle = '#f85149'; ctx.beginPath();
      for (const w of fr.doorways || []) { ctx.moveTo(X(w[0]), Y(w[1])); ctx.lineTo(X(w[2]), Y(w[3])); } ctx.stroke();
    }
    ctx.strokeStyle = CFG.colors.traj; ctx.lineWidth = 1.5; ctx.beginPath();
    fr.traj.forEach((p: any, i: number) => i ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y))); ctx.stroke();
    if (fr.pose) { ctx.fillStyle = CFG.colors.pose; ctx.beginPath(); ctx.arc(X(fr.pose[0]), Y(fr.pose[1]), 5, 0, 7); ctx.fill(); }
  };
  paint(cvRaw.value, true); paint(cv.value, false); if (fr.imu && cv.value && cvRaw.value) { drawGyro(cv.value.getContext('2d'), cv.value.clientWidth, cv.value.clientHeight, (fr.traj?.length>1?Math.atan2(fr.traj.at(-1).y-fr.traj[0].y,fr.traj.at(-1).x-fr.traj[0].x)+playT*0.0:0)); drawGyro(cvRaw.value.getContext('2d'), cvRaw.value.clientWidth, cvRaw.value.clientHeight, (fr.traj?.length>1?Math.atan2(fr.traj.at(-1).y-fr.traj[0].y,fr.traj.at(-1).x-fr.traj[0].x)+playT*0.0:0)); }
  let si3 = 0; while (si3 + 1 < scanList.value.length && scanList.value[si3 + 1].t <= playT.value) si3++;
  scanIdx.value = si3;
  
  info.value = `${cur.value?.name} · ${fr.t.toFixed(1)}s · 原始点${fr.rawN || 0} · 优化点${fr.pts.length} 墙${fr.walls.length}${fr.rebuilt ? ' · scan重建' : ''} · 地图帧 ${idx.value + 1}/${frames.value.length} · scan帧 ${scanIdx.value + 1}/${scanList.value.length}${droppedStale ? ` · 已剔除开头旧地图帧×${droppedStale}` : ''}`;
}

function straighten(pts: number[][]) {
  // 主方向直方图 -> 旋转到曼哈顿 -> 坐标吸附5cm网格 -> 墙面拉直
  const hist = new Array(90).fill(0);
  for (let i = 0; i + 1 < pts.length; i += 7) { const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1];
    if (Math.hypot(dx, dy) > 0.01 && Math.hypot(dx, dy) < 0.3) { let a = Math.atan2(dy, dx) * 180 / Math.PI; a = ((a % 90) + 90) % 90; hist[Math.floor(a)]++; } }
  const best = hist.indexOf(Math.max(...hist)) * Math.PI / 180;
  const c = Math.cos(-best), sn = Math.sin(-best), c2 = Math.cos(best), s2 = Math.sin(best);
  return pts.map(([x, y]) => { const rx = Math.round((x * c - y * sn) / 0.05) * 0.05, ry = Math.round((x * sn + y * c) / 0.05) * 0.05;
    return [rx * c2 - ry * s2, rx * s2 + ry * c2]; });
}
function drawVersions() {
  const fr = frames.value[verIdx.value]; if (!fr) return;
  const versions = [
    { name: 'v1 原始', pts: rawAll.length ? Array.from({ length: Math.min(fr.rawN || 0, 20000) }, (_, i) => [rawAll[i * 2], rawAll[i * 2 + 1]]) : fr.pts, color: '#e3b341' },
    { name: 'v2 IMU融合/优化', pts: fr.pts, color: '#2ea043' },
    { name: 'v3 墙面拉直', pts: (window as any).__stCache?.i===verIdx.value ? (window as any).__stCache.pts : ((window as any).__stCache={i:verIdx.value,pts:straighten(fr.pts)}).pts, color: '#58a6ff' },
    { name: 'v4 三维Deskew', pts: ((window as any).__v4?.frames || []).slice(0, Math.ceil((verIdx.value + 1) / Math.max(1, frames.value.length) * ((window as any).__v4?.frames?.length || 0))).flat(), color: '#bc8cff' },
  ];
  versions.forEach((v, vi) => {
    const c = document.getElementById('vercv' + vi) as HTMLCanvasElement; if (!c) return;
    const W = c.clientWidth, H = c.clientHeight; c.width = W; c.height = H;
    const x = c.getContext('2d')!; x.fillStyle = '#050a14'; x.fillRect(0, 0, W, H);
    const sc = W / 900 * 80;
    x.fillStyle = v.color;
    for (const [px, py] of v.pts) x.fillRect(W / 2 + px * sc, H / 2 - py * sc, 1, 1);
    x.strokeStyle = '#e3b341'; x.beginPath();
    (fr.traj || []).forEach((t: any, i: number) => i ? x.lineTo(W / 2 + t.x * sc, H / 2 - t.y * sc) : x.moveTo(W / 2 + t.x * sc, H / 2 - t.y * sc)); x.stroke(); if (fr.imu) drawGyro(x, W, H, (fr.traj?.length>1?Math.atan2(fr.traj.at(-1).y-fr.traj[0].y,fr.traj.at(-1).x-fr.traj[0].x)+playT*0.0:0));
  });
}
function openVersions() { showVersions.value = true; verIdx.value = frames.value.length - 1; verT.value = frames.value[verIdx.value]?.t || 0; setTimeout(drawVersions, 50); }
function verSeek(t: number) { verT.value = t; verIdx.value = frameAt(t); drawVersions(); }
function verStep(d: number) { verPlaying.value = false; cancelAnimationFrame(verRaf); verIdx.value = Math.min(frames.value.length - 1, Math.max(0, verIdx.value + d)); verT.value = frames.value[verIdx.value].t; drawVersions(); }
function verPlay() { if (verPlaying.value) { verPlaying.value = false; cancelAnimationFrame(verRaf); return; }
  const dur = frames.value.at(-1)?.t || 0; if (verT.value >= dur) verSeek(0);
  verPlaying.value = true; verLast = performance.now();
  const tick = (ts: number) => { if (!verPlaying.value) return; verT.value += (ts - verLast) / 1000 * verSpeed.value; verLast = ts;
    if (verT.value >= dur) { verSeek(dur); verPlaying.value = false; return; }
    verIdx.value = frameAt(verT.value); drawVersions(); verRaf = requestAnimationFrame(tick); };
  verRaf = requestAnimationFrame(tick); }

function stop() { playing.value = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
function frameAt(t: number) { let i = 0; while (i + 1 < frames.value.length && frames.value[i + 1].t <= t) i++; return i; }
function seek(t: number) { playT.value = t; idx.value = frameAt(t); draw(); }
function step(d: number) { stop(); idx.value = Math.min(frames.value.length - 1, Math.max(0, idx.value + d)); playT.value = frames.value[idx.value].t; draw(); }
function play() {
  if (playing.value) return stop();
  const dur = frames.value.at(-1)?.t || 0;
  if (playT.value >= dur) seek(0);
  playing.value = true; lastTs = performance.now();
  const tick = (ts: number) => {
    if (!playing.value) return;
    playT.value += (ts - lastTs) / 1000 * speed.value; lastTs = ts;
    if (playT.value >= dur) { seek(dur); return stop(); }
    const i = frameAt(playT.value);
    let si4 = 0; while (si4 + 1 < scanList.value.length && scanList.value[si4 + 1].t <= playT.value) si4++;
    if (i !== idx.value || si4 !== scanIdx.value) { idx.value = i; draw(); }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}
function fitScale(W: number, H: number) {
  const b = baseB || { mnx: -5, mxx: 5, mny: -5, mxy: 5 };
  return Math.min(W / Math.max(1, b.mxx - b.mnx), H / Math.max(1, b.mxy - b.mny)) * 0.82;
}
function onWheel(e: WheelEvent) {
  e.preventDefault();
  const c = e.currentTarget as HTMLCanvasElement;
  const W = c.clientWidth, H = c.clientHeight, b = baseB; if (!b) return;
  const s0 = fitScale(W, H) * view.zoom;
  const cx = (b.mnx + b.mxx) / 2 + view.panX, cy = (b.mny + b.mxy) / 2 + view.panY;
  const wx = cx + (e.offsetX - W / 2) / s0, wy = cy - (e.offsetY - H / 2) / s0;
  view.zoom = Math.min(20, Math.max(0.5, view.zoom * Math.exp(-e.deltaY * 0.0012)));
  const s1 = fitScale(W, H) * view.zoom;
  view.panX = wx - (e.offsetX - W / 2) / s1 - (b.mnx + b.mxx) / 2;
  view.panY = wy + (e.offsetY - H / 2) / s1 - (b.mny + b.mxy) / 2;
  draw();
}
let drag: any = null;
function onDown(e: PointerEvent) { drag = { x: e.clientX, y: e.clientY, panX: view.panX, panY: view.panY, c: e.currentTarget }; }
function onMove(e: PointerEvent) {
  if (!drag) return;
  const c = drag.c as HTMLCanvasElement;
  const s = fitScale(c.clientWidth, c.clientHeight) * view.zoom;
  view.panX = drag.panX - (e.clientX - drag.x) / s;
  view.panY = drag.panY + (e.clientY - drag.y) / s;
  draw();
}
function onUp() { drag = null; }
function resetView() { view.zoom = 1; view.panX = 0; view.panY = 0; draw(); }
async function share(f: any) {
  // 单文件免登录分享：生成自包含 HTML（预览+导出原始数据）上传，走现有 /f/<token> 分享链接
  try {
    message.loading({ content: '生成分享页…', key: 'share', duration: 0 });
    const buf = await fetchBuf(f);
    const u8 = new Uint8Array(buf); let bin = '';
    for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode(...u8.subarray(i, i + 32768));
    const html = buildShareHtml(f.name, btoa(bin));
    const file = new File([html], f.name.replace(/\.(gz|zip|json)$/i, '') + '-预览.html', { type: 'text/html' });
    const fd = new FormData(); fd.append('file', file);
    const r = await api('/api/upload', { method: 'POST', body: fd });
    const d = await r.json();
    if (!d.token) throw new Error(d.error || '分享失败');
    const link = API + '/f/' + d.token;
    await navigator.clipboard.writeText(link).catch(() => {});
    message.success({ content: '免登录分享链接已复制（3天过期）：' + link, key: 'share', duration: 8 });
  } catch (e: any) { message.error({ content: e.message || '分享失败', key: 'share' }); }
}
async function exportData(f: any) {
  const buf = await fetchBuf(f); const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf])); a.download = f.name; a.click(); URL.revokeObjectURL(a.href);
}
onMounted(async () => { await load(); if (files.value.length) preview(files.value[1] || files.value[0], false); });
</script>
<template>
  <div class="a1page">
    <div style="display:flex;justify-content:flex-end"><Button size="small" :danger="errLog.length>0" @click="showErr=!showErr">控制台{{ errLog.length ? ` (${errLog.length})` : '' }}</Button></div>
    <div v-if="showErr" style="background:#0d1424;color:#f85149;font:12px monospace;padding:8px;border-radius:6px;max-height:160px;overflow:auto;white-space:pre-wrap">{{ errLog.length ? errLog.join('\n') : '无报错' }}</div>
    <Card title="A1 数据" :body-style="{ padding: '8px 12px' }" class="a1top">
      <Upload.Dragger :custom-request="upload" accept=".gz,.zip,.json" multiple class="a1up">
        <p style="margin:4px">点击或拖拽上传采集文件（.gz/.zip 旧数据 / .json IMU数据），上传完自动预览</p>
      </Upload.Dragger>
      <div class="a1tbl"><Table :data-source="files" :columns="cols" row-key="id" size="small" :pagination="false" style="margin-top:6px"
        :custom-row="(r:any)=>({ onClick:()=>preview(r,false), style:{cursor:'pointer', background:cur?.id===r.id?'#e6f4ff':''} })">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'size'">{{ (record.size / 1024).toFixed(0) }} KB</template>
          <template v-if="column.key === 'src'">{{ record.src }}</template>
          <template v-if="column.key === 'op'">
            <Button size="small" @click.stop="preview(record)">预览</Button>
            <Button size="small" @click.stop="exportData(record)">导出</Button>
            <Button size="small" @click.stop="share(record)">分享</Button>
            <Button size="small" type="primary" ghost @click.stop="preview(record,false).then(openVersions)">版本对比</Button>
          </template>
        </template>
      </Table></div>
    </Card>
    <div v-if="showPreview" class="vermask" @click.self="showPreview = false"><div class="verbox"><div class="verhead"><b>预览 · {{ cur?.name }}</b><Button size="small" @click="showPreview = false">关闭</Button></div><Card :body-style="{ padding: '8px', height: '100%' }" class="a1prev">
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <Button size="small" type="primary" @click="openVersions">版本对比</Button>
        <Button size="small" @click="play">{{ playing ? '暂停' : '播放' }}</Button>
        <Button size="small" @click="step(-1)">上一帧</Button>
        <Button size="small" @click="step(1)">下一帧</Button>
        <Button v-for="sp in SPEEDS" :key="sp" size="small" :type="speed === sp ? 'primary' : 'default'" @click="speed = sp">{{ sp }}x</Button>
        <input type="range" min="0" step="0.1" :max="frames.at(-1)?.t || 0" :value="playT" style="flex:1;min-width:120px" @input="seek(Number(($event.target as HTMLInputElement).value))" />
        <span style="font-size:13px;color:#666">{{ info }}</span>
      </div>
      <div class="a1wrap">
        <div class="a1col"><div class="a1lab">原始建图 · 什么都不过滤</div><canvas ref="cvRaw" class="a1cv" @wheel="onWheel" @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @dblclick="resetView"></canvas></div>
        <div class="a1col"><div class="a1lab">优化建图 · 曼哈顿提墙 / IMU融合</div><canvas ref="cv" class="a1cv" @wheel="onWheel" @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @dblclick="resetView"></canvas></div>
        <div class="a1panel">
          <div class="a1cur" v-if="frames[idx]">
            <b>{{ playT.toFixed(1) }}s · scan帧 {{ scanIdx + 1 }}/{{ scanList.length }} · 地图帧 {{ idx + 1 }}/{{ frames.length }}</b>
            <div>位姿 x {{ scanList[scanIdx]?.x?.toFixed(2) ?? '-' }} · y {{ scanList[scanIdx]?.y?.toFixed(2) ?? '-' }} · yaw {{ ((scanList[scanIdx]?.yaw || 0) * 57.3).toFixed(0) }}°</div>
            <div>原始测距 {{ scanList[scanIdx]?.total }} 点 · 空值 {{ scanList[scanIdx]?.nulls }} · 最近 {{ scanList[scanIdx]?.rmin?.toFixed(2) }}m · 最远 {{ scanList[scanIdx]?.rmax?.toFixed(2) }}m · 转速 {{ (scanList[scanIdx]?.wz || 0).toFixed(2) }} rad/s</div>
            <div>原始点 {{ frames[idx].rawN || 0 }} · 优化点云 {{ frames[idx].pts.length }} · 墙 {{ frames[idx].walls.length }}</div>
          </div>
          <div class="a1rows" ref="rowsEl">
            <template v-for="(f, i) in scanList" :key="i">
              <div v-if="i <= scanIdx && (i === 0 || Math.floor(f.t) !== Math.floor(scanList[i - 1].t))" class="a1sec">第 {{ Math.floor(f.t) + 1 }} 秒</div>
              <div v-if="i <= scanIdx" class="a1row" :class="{ cur: i === scanIdx }" @click="seek(f.t)">
                <span>#{{ i + 1 }} {{ f.t.toFixed(1) }}s</span><span>{{ f.total }}点 空{{ f.nulls }}</span>
                <span>{{ f.rmin?.toFixed(2) }}~{{ f.rmax?.toFixed(2) }}m</span><span>yaw {{ (f.yaw * 57.3).toFixed(0) }}°</span>
              </div>
            </template>
          </div>
        </div>
      </div>
    </Card></div></div>

    <div v-if="showVersions" class="vermask" @click.self="showVersions = false">
      <div class="verbox">
        <div class="verhead"><b>建图版本对比 · {{ cur?.name }}</b><Button size="small" @click="showVersions = false">关闭</Button></div><div style="display:flex;gap:8px;align-items:center;padding:6px 2px">
          <Button size="small" @click="verPlay">{{ verPlaying ? '暂停' : '播放' }}</Button>
          <Button size="small" @click="verStep(-1)">上一帧</Button><Button size="small" @click="verStep(1)">下一帧</Button>
          <Button v-for="sp in SPEEDS" :key="sp" size="small" :type="verSpeed === sp ? 'primary' : 'default'" @click="verSpeed = sp">{{ sp }}x</Button>
          <input type="range" min="0" step="0.1" :max="frames.at(-1)?.t || 0" :value="verT" style="flex:1" @input="verSeek(Number(($event.target as HTMLInputElement).value))" />
          <span style="font-size:13px">{{ verT.toFixed(1) }}s · 帧 {{ verIdx + 1 }}/{{ frames.length }}</span></div>
        
        <table style="width:100%;font-size:12px;color:#9fb0c3;border-collapse:collapse;margin:4px 0"><tr><th align="left">版本记录表</th><th align="left">修复内容</th><th align="left">已知缺陷</th></tr>
<tr><td>v1 原始点云</td><td>传感器系未旋转</td><td>多层拖影</td></tr>
<tr><td>v2 IMU融合</td><td>重力投影Yaw+零偏限幅+ICP</td><td>acc含线加速度、单帧单Yaw</td></tr>
<tr><td>v3 墙面拉直</td><td>曼哈顿旋转+5cm吸附</td><td>整云拉直、墙数0</td></tr>
<tr><td>v4 三维Deskew</td><td>Mahony姿态+逐点SLERP补偿+RANSAC墙</td><td>墙段待合并、Z未估计</td></tr></table>
        <div class="verbody">
          <div class="vergrid" @wheel="($event.currentTarget as HTMLElement).scrollLeft += $event.deltaY">
            <div v-for="(n, i) in ['v1 原始点云','v2 IMU融合·重力投影Yaw','v3 墙面拉直·曼哈顿吸附','v4 三维Deskew·Mahony姿态+逐点补偿']" :key="n" class="vercell">
              <div class="a1lab">{{ n }}</div><canvas :id="'vercv' + i" class="vercv"></canvas>
            </div>
          </div>
          <div class="a1panel verpanel">
            <div class="a1cur" v-if="frames[verIdx]"><b>{{ verT.toFixed(1) }}s · 帧 {{ verIdx + 1 }}/{{ frames.length }}</b><div>原始点 {{ frames[verIdx].rawN || 0 }} · 优化点云 {{ frames[verIdx].pts.length }}</div></div>
            <div class="a1rows">
              <template v-for="(f, i) in scanList" :key="i">
                <div v-if="i <= scanIdx" class="a1row"><span>#{{ i + 1 }} {{ f.t.toFixed(1) }}s</span><span>{{ f.total }}点 空{{ f.nulls }}</span><span>yaw {{ (f.yaw * 57.3).toFixed(0) }}°</span></div>
              </template>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.a1page{padding:10px;display:flex;flex-direction:column;gap:10px;height:calc(100vh - 96px);box-sizing:border-box;overflow:hidden}
.a1top{flex:none}.a1up :deep(.ant-upload-drag){padding:2px 0}.a1up p{margin:2px!important}
.a1tbl{max-height:70vh;overflow-y:auto}.a1tbl td{white-space:nowrap}
.a1prev{flex:1;min-height:0}
.a1wrap{display:flex;gap:8px;margin-top:8px;flex-wrap:nowrap}
.a1col{flex:1;min-width:300px;min-height:0}.a1lab{font-size:13px;color:#666;padding:2px 2px 6px}.a1cv{cursor:grab;touch-action:none;width:100%;height:auto;aspect-ratio:3/2;display:block;border-radius:6px}
.a1panel{width:330px;max-width:100%;height:56vh;background:#0b1220;color:#e6edf3;border-radius:6px;display:flex;flex-direction:column;font-size:13px}
.a1cur{padding:10px 12px;border-bottom:1px solid #30405e;line-height:1.7}
.a1rows{overflow-y:auto;flex:1}
.a1row{display:flex;gap:10px;padding:5px 12px;cursor:pointer;white-space:nowrap;border-left:3px solid transparent}
.a1sec{padding:4px 12px;color:#7d8590;background:#111a2e;font-size:12px}.a1row.future{opacity:.38}.a1row.warn{color:#e3b341}
.a1row.cur{background:#1b2947;border-left-color:#2ea043;opacity:1}
@media (max-width:760px){
.a1page{height:auto;overflow:visible;padding:6px;gap:6px}
.a1col{min-width:100%}
.a1panel{width:100%;height:38vh}
.a1cv{height:46vh}
.a1wrap{height:auto}
.a1tbl{max-height:30vh}
.a1tbl :deep(.ant-table){font-size:12px}
.a1tbl :deep(.ant-table-cell){padding:4px 6px!important;word-break:break-all}
.a1tbl :deep(.ant-btn){padding:0 6px;margin:1px}
.a1prev input[type=range]{flex-basis:100%;order:10}
}

.vermask{position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:2000;display:flex;align-items:center;justify-content:center}
.verbox{background:#0d1424;color:#e6edf3;width:96vw;height:auto;max-height:94vh;overflow:auto;border-radius:8px;padding:10px;display:flex;flex-direction:column}
.verhead{display:flex;justify-content:space-between;align-items:center;padding:4px 2px 8px}
.verbody{display:flex;gap:8px;min-height:0;align-items:start}
.vergrid{flex:1;display:grid;grid-template-rows:auto auto;grid-template-columns:repeat(3,1fr);grid-auto-flow:row;gap:8px;overflow-x:auto;overflow-y:hidden}
.vercell{min-width:0;align-self:start}.vercv{width:100%;height:auto;aspect-ratio:4/3;display:block;border-radius:6px;background:#050a14}
.verpanel{height:60vh}
</style>
