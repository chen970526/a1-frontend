// A1 3D 共享组件：预览页(a1-imu-data.vue)与免登录分享页(a1-imu-share.ts)共用同一份逻辑，
// 避免两边各写一份导致功能/坐标系不一致（曾出现分享页未同步、2D/3D 镜像）。
// 用法：预览页直接 import { CFG3D, A1_3D }；分享页是自包含 HTML，把 createA1_3D.toString()
// 与 CFG3D 的 JSON 一起内嵌进页面脚本，运行时重建同一组件。改 3D 只改这里。
// 注意：createA1_3D 必须自包含（只用参数/局部变量/Math，不引用模块级变量、不写模板字符串），
// 否则 toString 内嵌到分享页后会断引用。所有可调参数走 cfg 配置对象，换项目只改配置。

export const CFG3D = {
  frameOptions: [1, 2, 3, 5, 10, 20], defaultFrames: 3, maxFrames: 999, minAlpha: 0.06, sweepTrail: 12,
  // 初始视角(复位只回到这里)：a=0 时 +X 向右、+Y(2D平面上方)投影正指屏幕上方，与 2D 朝向一致、不镜像
  // sensorZ: 点云 z 是绝对高度(水平扫描≈1.7,raw/v4/v5 同口径);传感器原点/轨迹同高,差了光束会成一根杆
  // minE/maxE: 俯仰角限幅,e 太小地面网格压成一条线(视频问题),e 太大高度压扁
  defaultRot: { a: 0, e: 0.9 }, sensorZ: 1.7, wallBand: 0.08, wallMinLen: 0.15, minE: 0.35, maxE: 1.35, northLen: 3.6, northColor: '#ff3b30', northLabel: '2D上',
};

export function createA1_3D(cfg: any) {
  function frameKeyPts(key: string, f: any) {
    return key === 'v1' ? f.raw : (key === 'v2' || key === 'v3') ? f.v2 : key === 'v8' ? (f.v8 || f.v7 || f.v6 || f.v5 || f.v4) : key === 'v7' ? (f.v7 || f.v6 || f.v5 || f.v4) : key === 'v6' ? (f.v6 || f.v5 || f.v4) : key === 'v5' ? (f.v5 || f.v4) : f.v4;
  }
  function cum(key: string, frames: any[], idx: number) {
    const out: any[] = [];
    for (let i = 0; i <= idx; i++) { const pts = frameKeyPts(key, frames[i]); for (let j = 0; j < pts.length; j++) out.push(pts[j]); }
    return out;
  }
  function voxel(pts: any[]) {
    const seen: any = {}; const out: any[] = [];
    for (let i = 0; i < pts.length; i++) { const p = pts[i]; const k = Math.round(p[0] / 0.03) + ',' + Math.round(p[1] / 0.03); if (!seen[k]) { seen[k] = 1; out.push(p); } }
    return out;
  }
  function straightenAngle(pts: any[]) {
    const hist = new Array(90).fill(0);
    for (let i = 0; i + 1 < pts.length; i += 7) {
      const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1];
      if (Math.hypot(dx, dy) > 0.01 && Math.hypot(dx, dy) < 0.3) { let a = Math.atan2(dy, dx) * 57.3; a = ((a % 90) + 90) % 90; hist[Math.floor(a)]++; }
    }
    return hist.indexOf(Math.max.apply(null, hist)) * Math.PI / 180;
  }
  function straightenApply(pts: any[], best: number) {
    const c = Math.cos(-best), sn = Math.sin(-best), c2 = Math.cos(best), s2 = Math.sin(best);
    return pts.map(function (p: any) {
      const rx = Math.round((p[0] * c - p[1] * sn) / 0.05) * 0.05, ry = Math.round((p[0] * sn + p[1] * c) / 0.05) * 0.05;
      return [rx * c2 - ry * s2, rx * s2 + ry * c2, p[2]];
    });
  }
  function straighten(pts: any[]) { return straightenApply(pts, straightenAngle(pts)); }
  // 扫掠生成进度：帧内点按扫描序(角度序)，播放中按 playT 在本帧区间内的比例逐点推进；
  // 暂停/单步停在帧时刻=整帧已生成。返回最新生成点下标。
  function sweepK(n: number, frames: any[], idx: number, playing: boolean, playT: number) {
    if (!n) return -1;
    const f = frames[idx]; const next = frames[idx + 1];
    if (!playing || !next) return n - 1;
    const span = next.t - f.t; if (!(span > 0)) return n - 1;
    const frac = Math.min(1, Math.max(0, (playT - f.t) / span));
    return Math.min(n - 1, Math.floor(frac * n));
  }
  // 3D 分组：叠加开=0..当前帧全累积；关=只取最近 overlayFrames 帧(一帧=一圈360点)按帧龄淡出。
  // 返回数组挂 .sweep={pts:当前帧全部点(扫描序),k:最新生成点下标}，供 draw3 画旋转光束。
  // state: {sweepOn, overlayOn, overlayFrames, playing, playT}
  function groups3(key: string, frames: any[], idx: number, state: any) {
    const end = idx;
    let angle: any = null;
    if (key === 'v3') angle = straightenAngle(cum('v2', frames, idx)); // 拉直角用全累积算，避免逐帧抖动
    function framePtsAll(i: number) {
      const pts = frameKeyPts(key, frames[i]);
      return angle !== null ? straightenApply(pts, angle) : pts;
    }
    const curAll = framePtsAll(end);
    const k = state.sweepOn ? sweepK(curAll.length, frames, idx, state.playing, state.playT) : curAll.length - 1;
    const curPts = curAll.slice(0, k + 1); // 未生成的点不进云图，光束扫到哪、点生成到哪
    function framePts(i: number) { return i === end ? curPts : framePtsAll(i); }
    const sweep = { pts: curAll, k: k };
    const out: any = [];
    if (!state.overlayOn) {
      // 关叠加不做体素去重，否则旧点占格、新点被吞；帧数不足时取全部已有帧
      const start = Math.max(0, end - state.overlayFrames + 1);
      const span = Math.max(1, end - start);
      for (let i = start; i <= end; i++) out.push({ i: i, age: end === start ? 1 : (i - start) / span, pts: framePts(i) });
      out.sweep = sweep; return out;
    }
    for (let i = 0; i <= end; i++) out.push({ i: i, age: 1, pts: framePts(i) });
    // V5/V5旧版 叠加时保持体素去重（单组）；光束端点仍取未去重的最新生成点并单独打点，不被体素吞掉
    if (key === 'v5' || key === 'v6' || key === 'v7' || key === 'v8') {
      const all: any[] = [];
      out.forEach(function (g: any) { g.pts.forEach(function (p: any) { all.push(p); }); });
      const v: any = [{ i: end, age: 1, pts: voxel(all) }]; v.sweep = sweep; return v;
    }
    out.sweep = sweep; return out;
  }
  // 3D 投影：世界系 +X 向右、+Y 为 2D 平面上方、+Z 向上。
  // 屏幕 y 必须取 -Y*sin(e)：这是从上方俯视，与 2D 同手性；写成 +Y*sin(e) 等于从地面下方看，
  // 左右镜像（2D/3D 镜像 bug 根因）。默认 rot.a=0 时 +X 正右、+Y 正上，与 2D 完全对应。
  function proj(p: any, rot: any, W: number, H: number, sc: number) {
    const ca = Math.cos(rot.a), sa = Math.sin(rot.a), ce = Math.cos(rot.e), se = Math.sin(rot.e);
    const X = p[0] * ca - p[1] * sa, Y = p[0] * sa + p[1] * ca;
    return [W / 2 + X * sc, H / 2 + (-Y * se - (p[2] || 0) * ce) * sc];
  }
  // 2D 平面上方(+Y)在屏幕上的方向，供右上角罗盘箭头
  function clampRot(rot: any) { rot.e = Math.min(cfg.maxE, Math.max(cfg.minE, rot.e)); return rot; }
  function dragRot(rot: any, dx: number, dy: number) { rot.a += dx * 0.01; rot.e += dy * 0.01; return clampRot(rot); }
  function northDir(rot: any) {
    return { dx: -Math.sin(rot.a), dy: -Math.cos(rot.a) * Math.sin(rot.e) };
  }
  // 画一个 3D 视图。opts: {rot,z3,idx,frames,version,raw,traj,sweepOn,trajOn,overlayOn,overlayFrames,after}
  // after(ctx,W,H) 可选回调（预览页画 IMU 立方体用），分享页不传。
  function draw3(x: any, W: number, H: number, groups: any, opts: any) {
    const rot = opts.rot;
    x.fillStyle = '#050a14'; x.fillRect(0, 0, W, H);
    const sc = Math.min(W, H) / 11 * opts.z3;
    function P(p: any) { return proj(p, rot, W, H, sc); }
    x.strokeStyle = '#1d2947';
    for (let g = -4; g <= 4; g++) {
      x.beginPath(); [[g, -4, 0], [g, 4, 0]].forEach(function (p: any, i: number) { const q = P(p); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); }); x.stroke();
      x.beginPath(); [[-4, g, 0], [4, g, 0]].forEach(function (p: any, i: number) { const q = P(p); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); }); x.stroke();
    }
    const f = opts.frames[opts.idx];
    const pose = (opts.version === 'v8' && f.pose8) ? f.pose8 : (opts.version === 'v7' && f.pose7) ? f.pose7 : (opts.version === 'v6' && f.pose6) ? f.pose6 : (opts.version === 'v5' && f.pose5) ? f.pose5 : f.pose;
    const origin = opts.raw ? [0, 0, cfg.sensorZ] : [pose[0], pose[1], cfg.sensorZ];
    // 点云：叠加开全不透明；关叠加越旧越淡、越小，最新最清晰
    groups.forEach(function (gr: any) {
      const isCur = gr.i === opts.idx && groups.length > 1;
      x.globalAlpha = opts.overlayOn ? 1 : cfg.minAlpha + (1 - cfg.minAlpha) * Math.pow(gr.age, 1.4);
      const sz = opts.overlayOn ? 1.6 : 1.1 + gr.age * 1.3;
      gr.pts.forEach(function (p: any) {
        const q = P(p); const z = p[2] == null ? cfg.sensorZ : p[2];
        x.fillStyle = (opts.sweepOn && isCur) ? '#00e5ff' : z < 0.6 ? '#888' : z < 1.4 ? '#58a6ff' : z < 2.1 ? '#2ea043' : '#f85149';
        const s2 = (opts.sweepOn && isCur) ? 2.6 : sz; x.fillRect(q[0], q[1], s2, s2);
      });
    });
    x.globalAlpha = 1;
    // 轨迹：世界系位姿线（原始系点云未变换，画轨迹会错位，故 opts.traj 只给世界系版本）
    if (opts.trajOn && opts.traj) {
      const start = opts.overlayOn ? 0 : (groups.length ? groups[0].i : opts.idx);
      x.strokeStyle = '#e3b341'; x.lineWidth = 1.8; x.beginPath();
      for (let i = start; i <= opts.idx; i++) {
        const fr = opts.frames[i];
        const pp = (opts.version === 'v8' && fr.pose8) ? fr.pose8 : (opts.version === 'v7' && fr.pose7) ? fr.pose7 : (opts.version === 'v6' && fr.pose6) ? fr.pose6 : (opts.version === 'v5' && fr.pose5) ? fr.pose5 : fr.pose;
        const q = P([pp[0], pp[1], cfg.sensorZ]); if (i === start) x.moveTo(q[0], q[1]); else x.lineTo(q[0], q[1]);
      }
      x.stroke(); x.lineWidth = 1;
    }
    // 扫掠：旋转光束逐点对齐点生成，端点=云图最新生成点(同源同坐标，含测距与补偿后高度)
    let sweepTxt = '';
    if (opts.sweepOn && groups.sweep && groups.sweep.k >= 0) {
      const pts = groups.sweep.pts, k = groups.sweep.k, endPt = pts[k], qo = P(origin);
      x.fillStyle = '#00e5ff';
      for (let j = 0; j <= k; j++) { const q = P(pts[j]); x.fillRect(q[0] - 1, q[1] - 1, 2.4, 2.4); }
      // 光束尾迹：前 sweepTrail 个生成位置残影，越旧越淡，看得出旋转方向
      for (let j2 = Math.max(0, k - cfg.sweepTrail); j2 < k; j2++) {
        const q2 = P(pts[j2]);
        const a = 0.04 + 0.16 * (j2 - Math.max(0, k - cfg.sweepTrail) + 1) / cfg.sweepTrail;
        x.strokeStyle = 'rgba(0,229,255,' + a.toFixed(3) + ')'; x.lineWidth = 1;
        x.beginPath(); x.moveTo(qo[0], qo[1]); x.lineTo(q2[0], q2[1]); x.stroke();
      }
      const qe = P(endPt);
      x.strokeStyle = '#00e5ff'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(qo[0], qo[1]); x.lineTo(qe[0], qe[1]); x.stroke(); x.lineWidth = 1;
      x.fillStyle = '#fff'; x.beginPath(); x.arc(qe[0], qe[1], 4, 0, 7); x.fill();
      x.strokeStyle = '#00e5ff'; x.beginPath(); x.arc(qe[0], qe[1], 6.5, 0, 7); x.stroke();
      x.fillStyle = '#f44'; x.beginPath(); x.arc(qo[0], qo[1], 5, 0, 7); x.fill();
      const deg = ((Math.atan2(endPt[0] - origin[0], endPt[1] - origin[1]) * 57.3) % 360 + 360) % 360;
      const dist = Math.hypot(endPt[0] - origin[0], endPt[1] - origin[1], (endPt[2] || 0) - origin[2]);
      sweepTxt = ' · 扫掠 ' + deg.toFixed(0) + '° 点' + (k + 1) + '/' + pts.length + ' 距' + dist.toFixed(2) + 'm';
    }
    // 北向箭头：2D 平面上方=+Y，只在右上角小罗盘显示，不画中间地面箭头(影响预览)
    (function () {
      x.save();
      const nd = northDir(rot), dx = nd.dx, dy = nd.dy, dl = Math.hypot(dx, dy) || 1, ang = Math.atan2(dy, dx);
      const cx = W - 46, cy = 46, cl = 26, ex = cx + dx / dl * cl, ey = cy + dy / dl * cl;
      x.fillStyle = 'rgba(13,20,36,.88)'; x.beginPath(); x.arc(cx, cy, 36, 0, 7); x.fill();
      x.strokeStyle = '#2a3a5f'; x.lineWidth = 1; x.stroke();
      x.strokeStyle = cfg.northColor; x.fillStyle = cfg.northColor; x.lineWidth = 3;
      x.beginPath(); x.moveTo(cx - dx / dl * 10, cy - dy / dl * 10); x.lineTo(ex, ey); x.stroke();
      x.beginPath(); x.moveTo(ex + dx / dl * 7, ey + dy / dl * 7);
      x.lineTo(ex - 9 * Math.cos(ang - 0.45), ey - 9 * Math.sin(ang - 0.45));
      x.lineTo(ex - 9 * Math.cos(ang + 0.45), ey - 9 * Math.sin(ang + 0.45));
      x.closePath(); x.fill();
      x.font = 'bold 11px sans-serif'; x.fillText(cfg.northLabel, cx - 13, cy + 34);
      x.restore();
    })();
    x.fillStyle = '#9fb0c3'; x.font = '12px sans-serif';
    const shownFrames = opts.overlayOn ? 0 : Math.min(opts.overlayFrames, opts.idx + 1);
    x.fillText('3D ' + (opts.overlayOn ? '叠加全累积' : '最近' + shownFrames + '帧·旧淡新明') + sweepTxt + ((opts.trajOn && opts.traj) ? ' · 轨迹开' : ''), 8, 16);
    if (opts.after) opts.after(x, W, H);
  }

  // 2D墙逐帧生长:最终墙线不变,按来源帧<=当前帧的近墙点投影范围截取当前已观测段
  var wallCache=null;
  function progWalls(walls, frames, idx, key){
    if(!walls||!walls.length) return [];
    if(!wallCache||wallCache.walls!==walls||wallCache.key!==key||wallCache.frames!==frames){
      var per=walls.map(function(w){
        var dx=w.end[0]-w.start[0],dy=w.end[1]-w.start[1],L=Math.hypot(dx,dy)||1,ux=dx/L,uy=dy/L;
        var mn=1e9,mx=-1e9,arr=[],src=(w.source_frames||[]).slice().sort(function(a,b){return a-b}),si=0,prev=0,first=-1;
        for(var fi=0;fi<frames.length;fi++){
          while(si<src.length&&src[si]<=fi){
            var pts=frameKeyPts(key,frames[src[si]])||[];
            for(var j=0;j<pts.length;j++){var px=pts[j][0]-w.start[0],py=pts[j][1]-w.start[1];var t=px*ux+py*uy;var d=Math.abs(-px*uy+py*ux);
              if(d<cfg.wallBand&&t>=-0.1&&t<=L+0.1){if(t<mn)mn=t;if(t>mx)mx=t;}}
            si++;
          }
          var len=(mx>=mn)?Math.max(0,Math.min(L,mx)-Math.max(0,mn)):0;
          if(len>=cfg.wallMinLen&&first<0)first=fi;
          arr.push({mn:mn,mx:mx,len:len,delta:len-prev,first:first});prev=len;
        }
        return arr;
      });
      wallCache={walls:walls,key:key,frames:frames,per:per};
    }
    var out=[];
    walls.forEach(function(w,wi){
      var a=wallCache.per[wi][Math.min(idx,frames.length-1)];if(!a||a.len<cfg.wallMinLen)return;
      var dx=w.end[0]-w.start[0],dy=w.end[1]-w.start[1],L=Math.hypot(dx,dy)||1,ux=dx/L,uy=dy/L;
      var c={};for(var k in w)c[k]=w[k];
      c.start=[w.start[0]+ux*Math.max(0,a.mn),w.start[1]+uy*Math.max(0,a.mn)];
      c.end=[w.start[0]+ux*Math.min(L,a.mx),w.start[1]+uy*Math.min(L,a.mx)];
      c.lengthNow=+a.len.toFixed(2);c.delta=+a.delta.toFixed(2);c.firstFrame=a.first;
      c.seen=(w.source_frames||[]).filter(function(fi){return fi<=idx}).length;
      out.push(c);
    });
    return out;
  }
  return {
    cfg: cfg, progWalls: progWalls, frameKeyPts: frameKeyPts, cum: cum, voxel: voxel,
    straightenAngle: straightenAngle, straightenApply: straightenApply, straighten: straighten,
    sweepK: sweepK, groups3: groups3, proj: proj, clampRot: clampRot, dragRot: dragRot, northDir: northDir, draw3: draw3,
  };
}

// 预览页直接用的实例；分享页用 createA1_3D.toString() + CFG3D JSON 在页面内重建同一实例
export const A1_3D = createA1_3D(CFG3D);
