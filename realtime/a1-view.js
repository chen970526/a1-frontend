// A1 四画布视图组件（录制页即时 / 预览页回放共用同一布局逻辑）
// 配置化、与项目解耦：createA1View(cfg) -> {reset, setOptions, resetView, draw, bind}
// cfg.ids: {raw2,raw3,ver2,ver3} canvas id；其余颜色/阈值/缩放全走 cfg，换项目只改配置。
// draw(state): state = {
//   rawFrames: [[[x,y,z],...],...] 传感器系逐帧点, verFrames: 同上世界系,
//   occ: [[x,y]...] 占据栅格点, walls: [{id,start:[x,y],end:[x,y],length_m}],
//   traj: [[x,y]...], pose: {x,y,yaw(rad),pitch(deg),roll(deg)} }
(function (root) {
  'use strict';
  var DEF = {
    ids: { raw2: 'raw2', raw3: 'raw3', ver2: 'ver2', ver3: 'ver3' },
    sensorZ: 1.7, bg: '#050a14', grid: '#1d2947',
    rawColor: '#e3b341', verColor: '#2ea043', occColor: '#1d5c38',
    wallColor: '#c084fc', trajColor: '#e3b341', sweepColor: '#00e5ff',
    northColor: '#ff3b30', northLabel: '2D上', imuLabel: 'IMU',
    defaultRot: { a: 0, e: 0.9 }, minE: 0.35, maxE: 1.35,
    pad: 0.35, minSpan: 2.2, smooth: 0.3, maxScale: 400,
    minWallLabelLen: 1.0, maxWallLabels: 6, wallLabelOn: true,
    sweepOn: true, trajOn: true, overlayOn: true, overlayFrames: 3,
    sweepTrail: 12, minAlpha: 0.06, drawStride: 1, maxDrawPts: 10000, maxOccPts: 8000,
    recentFrames2D: 15, dprCap: 1.25
  };

  function createA1View(cfgIn) {
    var cfg = {}, k;
    for (k in DEF) cfg[k] = DEF[k];
    if (cfgIn) for (k in cfgIn) cfg[k] = cfgIn[k];
    var opt = { sweepOn: cfg.sweepOn, trajOn: cfg.trajOn, overlayOn: cfg.overlayOn,
                overlayFrames: cfg.overlayFrames, wallLabelOn: cfg.wallLabelOn };
    var rot = { a: cfg.defaultRot.a, e: cfg.defaultRot.e };
    var zoom2 = 1, z3 = 1, fit = {}; // 每画布平滑后的 {cx,cy,sc}

    function el(id) { return typeof document !== 'undefined' ? document.getElementById(id) : null; }
    function reset() { fit = {}; }
    function setOptions(o) { if (o) for (var k2 in o) opt[k2] = o[k2]; }
    function resetView() { rot.a = cfg.defaultRot.a; rot.e = cfg.defaultRot.e; } // 只回视角，不动数据/缩放/开关
    function clampRot() { rot.e = Math.min(cfg.maxE, Math.max(cfg.minE, rot.e)); }

    // 自适应 bounds：目标中心/比例由点集算，平滑趋近防抖；首次或跳变过大直接吸附
    function fitTo(key, W, H, bounds, zoom) {
      var spanX = Math.max(cfg.minSpan, bounds[2] - bounds[0] + cfg.pad * 2);
      var spanY = Math.max(cfg.minSpan, bounds[3] - bounds[1] + cfg.pad * 2);
      var tcx = (bounds[0] + bounds[2]) / 2, tcy = (bounds[1] + bounds[3]) / 2;
      var tsc = Math.min(cfg.maxScale, Math.min(W / spanX, H / spanY)) * zoom;
      var f = fit[key];
      if (!f || Math.abs(tcx - f.cx) > spanX * 0.5 || Math.abs(tcy - f.cy) > spanY * 0.5 || tsc > f.sc * 1.8 || tsc < f.sc / 1.8) {
        fit[key] = { cx: tcx, cy: tcy, sc: tsc };
      } else {
        var s = cfg.smooth;
        f.cx += (tcx - f.cx) * s; f.cy += (tcy - f.cy) * s;
        f.sc += (tsc - f.sc) * s;
      }
      return fit[key];
    }
    function boundsOf(groups, extra) {
      var mnx = 1e9, mny = 1e9, mxx = -1e9, mxy = -1e9, any = false;
      function eat(x, y) { any = true; if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (y < mny) mny = y; if (y > mxy) mxy = y; }
      (groups || []).forEach(function (pts) {
        if (!pts) return;
        var st = Math.max(1, Math.floor(pts.length / 800));
        for (var i = 0; i < pts.length; i += st) eat(pts[i][0], pts[i][1]);
      });
      (extra || []).forEach(function (p) { if (p) eat(p[0], p[1]); });
      return any ? [mnx, mny, mxx, mxy] : [-1, -1, 1, 1];
    }
    function prep(id) {
      if (!id) return null;
      var c = el(id); if (!c) return null;
      // canvas 像素严格按容器实际尺寸×DPR 设置，禁止固定宽高被 CSS 拉伸变形
      var W = c.clientWidth || 600, H = c.clientHeight || 400;
      var dpr = Math.min(cfg.dprCap, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
      var pw = Math.round(W * dpr), ph = Math.round(H * dpr);
      if (c.width !== pw) c.width = pw;
      if (c.height !== ph) c.height = ph;
      var x = c.getContext('2d');
      if (x.setTransform) x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.fillStyle = cfg.bg; x.fillRect(0, 0, W, H);
      x.globalAlpha = 1;
      return { c: c, x: x, W: W, H: H };
    }
    // IMU 立方体+重力小球（与预览页 drawGyro 同款），画在画布右下角
    function drawGyro(x, W, H, yawDeg, pitch, roll) {
      var yaw = (yawDeg || 0) * Math.PI / 180, cx = W - 54, cy = H - 54, r = 30;
      x.save();
      x.fillStyle = 'rgba(13,20,36,.88)'; x.beginPath(); x.arc(cx, cy, r + 14, 0, 7); x.fill();
      x.strokeStyle = '#2a3a5f'; x.lineWidth = 1; x.stroke();
      var V = [], i, j, l;
      for (i = -1; i <= 1; i += 2) for (j = -1; j <= 1; j += 2) for (l = -1; l <= 1; l += 2) V.push([i, j, l]);
      var cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
      var tilt = 0.65 + (pitch || 0) * 0.005, ct = Math.cos(tilt), st = Math.sin(tilt);
      var P = V.map(function (v) {
        var x1 = v[0] * cyaw - v[1] * syaw, y1 = v[0] * syaw + v[1] * cyaw;
        var y2 = y1 * ct - v[2] * st, z2 = y1 * st + v[2] * ct;
        return [cx + x1 * r * 0.62, cy - z2 * r * 0.62 + y2 * r * 0.18];
      });
      var E = [[0,1],[0,2],[0,4],[1,3],[1,5],[2,3],[2,6],[3,7],[4,5],[4,6],[5,7],[6,7]];
      var cols = ['#58a6ff', '#2ea043', '#e3b341'];
      E.forEach(function (e, ei) {
        x.strokeStyle = cols[ei % 3]; x.lineWidth = 1.6;
        x.beginPath(); x.moveTo(P[e[0]][0], P[e[0]][1]); x.lineTo(P[e[1]][0], P[e[1]][1]); x.stroke();
      });
      var bx = cx + Math.sin(yaw + (roll || 0) * 0.01) * r * 0.5, by = cy - r * 0.72;
      if (x.createRadialGradient) {
        var g = x.createRadialGradient(bx - 3, by - 3, 1, bx, by, 9);
        g.addColorStop(0, '#fff'); g.addColorStop(1, '#58a6ff'); x.fillStyle = g;
      } else x.fillStyle = '#58a6ff';
      x.beginPath(); x.arc(bx, by, 7, 0, 7); x.fill();
      x.fillStyle = '#8d9cbd'; x.font = '10px sans-serif';
      x.fillText(cfg.imuLabel, cx - 10, cy + r + 20);
      x.restore();
    }
    function strideFor(total, cap) { return Math.max(cfg.drawStride, Math.ceil(total / (cap || cfg.maxDrawPts))); }

    function draw2(key, id, frames, color, st, isVer) {
      var p = prep(id); if (!p) return;
      var x = p.x, W = p.W, H = p.H;
      var extra = isVer ? (st.traj || []).concat([[st.pose.x, st.pose.y]]) : [[0, 0]];
      if (isVer && st.walls) st.walls.forEach(function (w) { extra.push(w.start, w.end); });
      var groups = (frames || []).slice();
      if (isVer && st.occ && st.occ.length) groups.push(st.occ);
      var f = fitTo(key, W, H, boundsOf(groups, extra), zoom2);
      function SX(wx) { return W / 2 + (wx - f.cx) * f.sc; }
      function SY(wy) { return H / 2 - (wy - f.cy) * f.sc; }
      // 1m 网格（随 bounds，不写死范围）
      x.strokeStyle = cfg.grid; x.lineWidth = 1;
      var gx0 = Math.floor(f.cx - W / 2 / f.sc), gx1 = Math.ceil(f.cx + W / 2 / f.sc);
      var gy0 = Math.floor(f.cy - H / 2 / f.sc), gy1 = Math.ceil(f.cy + H / 2 / f.sc);
      x.beginPath();
      for (var g = gx0; g <= gx1; g++) { x.moveTo(SX(g), 0); x.lineTo(SX(g), H); }
      for (g = gy0; g <= gy1; g++) { x.moveTo(0, SY(g)); x.lineTo(W, SY(g)); }
      x.stroke();
      if (isVer && st.occ && st.occ.length) {
        x.fillStyle = cfg.occColor;
        var oStride = strideFor(st.occ.length, cfg.maxOccPts);
        for (var i = 0; i < st.occ.length; i += oStride) x.fillRect(SX(st.occ[i][0]) - 1, SY(st.occ[i][1]) - 1, 3, 3);
      }
      // 2D 叠加:地图完整性靠 occ 栅格,逐帧点只画最近帧(当前扫描),不全量重复画
      var drawFrames = frames || [];
      if (isVer && st.occ && st.occ.length > 50 && drawFrames.length > cfg.recentFrames2D)
        drawFrames = drawFrames.slice(-cfg.recentFrames2D);
      var total = 0; drawFrames.forEach(function (fr) { total += fr.length; });
      var stride = strideFor(total);
      x.fillStyle = color;
      drawFrames.forEach(function (fr) {
        for (var j = 0; j < fr.length; j += stride) x.fillRect(SX(fr[j][0]), SY(fr[j][1]), 1.6, 1.6);
      });
      if (isVer && opt.trajOn && st.traj && st.traj.length > 1) {
        x.strokeStyle = cfg.trajColor; x.lineWidth = 1.8; x.beginPath();
        st.traj.forEach(function (t, ti) { if (ti) x.lineTo(SX(t[0]), SY(t[1])); else x.moveTo(SX(t[0]), SY(t[1])); });
        x.stroke(); x.lineWidth = 1;
      }
      if (isVer && st.walls && st.walls.length) {
        x.strokeStyle = cfg.wallColor; x.lineWidth = 3; x.beginPath();
        st.walls.forEach(function (w) { x.moveTo(SX(w.start[0]), SY(w.start[1])); x.lineTo(SX(w.end[0]), SY(w.end[1])); });
        x.stroke(); x.lineWidth = 1;
        if (opt.wallLabelOn) drawWallLabels(x, W, H, SX, SY, st.walls);
      }
      var ox = isVer ? st.pose.x : 0, oy = isVer ? st.pose.y : 0;
      x.fillStyle = '#f44'; x.beginPath(); x.arc(SX(ox), SY(oy), 5, 0, 7); x.fill();
      if (isVer) { // 朝向线
        x.strokeStyle = cfg.sweepColor; x.lineWidth = 2; x.beginPath();
        x.moveTo(SX(ox), SY(oy));
        x.lineTo(SX(ox + Math.sin(st.pose.yaw) * 0.6), SY(oy + Math.cos(st.pose.yaw) * 0.6));
        x.stroke(); x.lineWidth = 1;
      }
      drawGyro(x, W, H, st.pose.yaw * 180 / Math.PI, st.pose.pitch, st.pose.roll);
    }
    // 墙标签：只标长墙、底色 pill、沿法向错开、重叠时下移避让
    function drawWallLabels(x, W, H, SX, SY, walls) {
      var list = walls.filter(function (w) { return (w.length_m || 0) >= cfg.minWallLabelLen; })
        .sort(function (a, b) { return b.length_m - a.length_m; })
        .slice(0, cfg.maxWallLabels);
      x.font = 'bold 11px sans-serif';
      var placed = [];
      list.forEach(function (w, i) {
        var mx = (w.start[0] + w.end[0]) / 2, my = (w.start[1] + w.end[1]) / 2;
        var dx = w.end[0] - w.start[0], dy = w.end[1] - w.start[1], L = Math.hypot(dx, dy) || 1;
        var side = i % 2 ? 1 : -1; // 相邻标签分居墙两侧
        var px = SX(mx) + (-dy / L) * side * 12, py = SY(my) - (dx / L) * side * 12;
        var txt = (w.id || '') + ' ' + (w.length_m || 0).toFixed(2) + 'm';
        var tw = (x.measureText ? x.measureText(txt).width : txt.length * 7) + 10, th = 16;
        var bx = Math.max(2, Math.min(W - tw - 2, px - tw / 2));
        var by = Math.max(2, Math.min(H - th - 2, py - th / 2));
        for (var t = 0; t < 8; t++) {
          var hit = placed.some(function (r) { return bx < r[0] + r[2] && bx + tw > r[0] && by < r[1] + r[3] && by + th > r[1]; });
          if (!hit) break;
          by += th + 2; if (by > H - th - 2) { by = 2; bx = Math.min(W - tw - 2, bx + tw / 2); }
        }
        placed.push([bx, by, tw, th]);
        x.fillStyle = 'rgba(46,16,101,.88)';
        if (x.roundRect) { x.beginPath(); x.roundRect(bx, by, tw, th, 8); x.fill(); }
        else x.fillRect(bx, by, tw, th);
        x.strokeStyle = cfg.wallColor; x.lineWidth = 1; x.strokeRect(bx, by, tw, th);
        x.fillStyle = '#e9d5ff'; x.fillText(txt, bx + 5, by + 12);
      });
    }

    // 3D 投影与预览 a1-3d 同口径：rot.a=0 时 +X 右、+Y 正上(与2D一致不镜像)，-Y*sin(e) 为俯视
    // 三角函数每 draw3 只算一次(缓存进闭包),禁止每点重算 cos/sin
    function projFactory() {
      var ca = Math.cos(rot.a), sa = Math.sin(rot.a), ce = Math.cos(rot.e), se = Math.sin(rot.e);
      return function (p, out) {
        var X = p[0] * ca - p[1] * sa, Y = p[0] * sa + p[1] * ca;
        out[0] = X; out[1] = Y * se + ((p[2] == null ? cfg.sensorZ : p[2])) * ce;
        return out;
      };
    }
    function draw3(key, id, frames, st, isVer) {
      var p = prep(id); if (!p) return;
      var x = p.x, W = p.W, H = p.H;
      frames = frames || [];
      var origin = isVer ? [st.pose.x, st.pose.y, cfg.sensorZ] : [0, 0, cfg.sensorZ];
      var projU = projFactory(), tmp = [0, 0];
      // 分组：叠加开=全累积(抽稀到 maxDrawPts)；关=最近 overlayFrames 帧按帧龄淡出
      var start = opt.overlayOn ? 0 : Math.max(0, frames.length - Math.max(1, opt.overlayFrames));
      var shown = frames.slice(start);
      // bounds 单遍采样计算,不构建全量 projGroups
      var mnx = 1e9, mny = 1e9, mxx = -1e9, mxy = -1e9;
      function eatU(pt) { projU(pt, tmp);
        if (tmp[0] < mnx) mnx = tmp[0]; if (tmp[0] > mxx) mxx = tmp[0];
        if (tmp[1] < mny) mny = tmp[1]; if (tmp[1] > mxy) mxy = tmp[1]; }
      var total = 0;
      shown.forEach(function (fr) {
        total += fr.length;
        var stp = Math.max(1, Math.floor(fr.length / 200));
        for (var i = 0; i < fr.length; i += stp) eatU(fr[i]);
      });
      eatU(origin);
      if (isVer && st.traj) { var tst = Math.max(1, Math.floor(st.traj.length / 200));
        for (var ti = 0; ti < st.traj.length; ti += tst) eatU([st.traj[ti][0], st.traj[ti][1], cfg.sensorZ]); }
      var b = mnx > mxx ? [-1, -1, 1, 1] : [mnx, mny, mxx, mxy];
      var f = fitTo(key, W, H, b, z3);
      var q = [0, 0];
      function P(pt) { projU(pt, q); return [W / 2 + (q[0] - f.cx) * f.sc, H / 2 - (q[1] - f.cy) * f.sc]; }
      // 地面网格按当前 bounds 铺
      x.strokeStyle = cfg.grid; x.lineWidth = 1;
      var g0 = Math.floor(Math.min(b[0], b[1]) - 1), g1 = Math.ceil(Math.max(b[2], b[3]) + 1);
      if (g1 - g0 > 40) { g0 = -20; g1 = 20; }
      x.beginPath();
      for (var g = g0; g <= g1; g++) {
        var a1 = P([g, g0, 0]), a2 = P([g, g1, 0]), a3 = P([g0, g, 0]), a4 = P([g1, g, 0]);
        x.moveTo(a1[0], a1[1]); x.lineTo(a2[0], a2[1]); x.moveTo(a3[0], a3[1]); x.lineTo(a4[0], a4[1]);
      }
      x.stroke();
      var stride = strideFor(total);
      var lastColor = null;
      shown.forEach(function (fr, gi) {
        var age = shown.length <= 1 ? 1 : gi / (shown.length - 1);
        var isCur = gi === shown.length - 1 && shown.length > 1;
        x.globalAlpha = opt.overlayOn ? 1 : cfg.minAlpha + (1 - cfg.minAlpha) * Math.pow(age, 1.4);
        var sz = opt.overlayOn ? 1.6 : 1.1 + age * 1.3;
        var s2 = (opt.sweepOn && isCur) ? 2.6 : sz;
        for (var j = 0; j < fr.length; j += stride) {
          var pt = fr[j], z = pt[2] == null ? cfg.sensorZ : pt[2];
          var col = (opt.sweepOn && isCur) ? cfg.sweepColor
            : z < 0.6 ? '#888' : z < 1.4 ? '#58a6ff' : z < 2.1 ? '#2ea043' : '#f85149';
          if (col !== lastColor) { x.fillStyle = col; lastColor = col; } // 色带不变不改 fillStyle
          projU(pt, q);
          x.fillRect(W / 2 + (q[0] - f.cx) * f.sc, H / 2 - (q[1] - f.cy) * f.sc, s2, s2);
        }
      });
      x.globalAlpha = 1;
      if (isVer && opt.trajOn && st.traj && st.traj.length > 1) {
        x.strokeStyle = cfg.trajColor; x.lineWidth = 1.8; x.beginPath();
        var tStep = Math.max(1, Math.floor(st.traj.length / 1000));
        for (var tj = 0; tj < st.traj.length; tj += tStep) {
          var tq = P([st.traj[tj][0], st.traj[tj][1], cfg.sensorZ]);
          if (tj) x.lineTo(tq[0], tq[1]); else x.moveTo(tq[0], tq[1]);
        }
        x.stroke(); x.lineWidth = 1;
      }
      // 扫掠：光束端点=最新帧最新生成点（同源同坐标），带尾迹
      var sweepTxt = '';
      var cur = frames.length ? frames[frames.length - 1] : null;
      if (opt.sweepOn && cur && cur.length) {
        var k = cur.length - 1, endPt = cur[k], qo = P(origin), qe = P(endPt);
        x.fillStyle = cfg.sweepColor;
        for (var j2 = 0; j2 <= k; j2++) { var qc = P(cur[j2]); x.fillRect(qc[0] - 1, qc[1] - 1, 2.4, 2.4); }
        for (var j3 = Math.max(0, k - cfg.sweepTrail); j3 < k; j3++) {
          var q2 = P(cur[j3]);
          var al = 0.04 + 0.16 * (j3 - Math.max(0, k - cfg.sweepTrail) + 1) / cfg.sweepTrail;
          x.strokeStyle = 'rgba(0,229,255,' + al.toFixed(3) + ')'; x.lineWidth = 1;
          x.beginPath(); x.moveTo(qo[0], qo[1]); x.lineTo(q2[0], q2[1]); x.stroke();
        }
        x.strokeStyle = cfg.sweepColor; x.lineWidth = 2.5;
        x.beginPath(); x.moveTo(qo[0], qo[1]); x.lineTo(qe[0], qe[1]); x.stroke(); x.lineWidth = 1;
        x.fillStyle = '#fff'; x.beginPath(); x.arc(qe[0], qe[1], 4, 0, 7); x.fill();
        x.strokeStyle = cfg.sweepColor; x.beginPath(); x.arc(qe[0], qe[1], 6.5, 0, 7); x.stroke();
        x.fillStyle = '#f44'; x.beginPath(); x.arc(qo[0], qo[1], 5, 0, 7); x.fill();
        var deg = ((Math.atan2(endPt[0] - origin[0], endPt[1] - origin[1]) * 57.3) % 360 + 360) % 360;
        var dist = Math.hypot(endPt[0] - origin[0], endPt[1] - origin[1],
          (endPt[2] == null ? cfg.sensorZ : endPt[2]) - origin[2]);
        sweepTxt = ' · 扫掠 ' + deg.toFixed(0) + '° 点' + (k + 1) + '/' + cur.length + ' 距' + dist.toFixed(2) + 'm';
      }
      // 右上 2D上 罗盘
      (function () {
        var dx = -Math.sin(rot.a), dy = -Math.cos(rot.a) * Math.sin(rot.e);
        var dl = Math.hypot(dx, dy) || 1, ang = Math.atan2(dy, dx);
        var cx = W - 46, cy = 46, cl = 26, ex = cx + dx / dl * cl, ey = cy + dy / dl * cl;
        x.save();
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
      var shownN = opt.overlayOn ? 0 : Math.min(Math.max(1, opt.overlayFrames), frames.length);
      x.fillText('3D ' + (opt.overlayOn ? '叠加全累积·抽稀' : '最近' + shownN + '帧·旧淡新明') + sweepTxt +
        ((isVer && opt.trajOn && st.traj) ? ' · 轨迹开' : ''), 8, 16);
      drawGyro(x, W, H, st.pose.yaw * 180 / Math.PI, st.pose.pitch, st.pose.roll);
    }

    function draw(st) {
      st = st || {};
      st.pose = st.pose || { x: 0, y: 0, yaw: 0, pitch: 0, roll: 0 };
      if (cfg.ids.raw2) draw2('raw2', cfg.ids.raw2, st.rawFrames, cfg.rawColor, st, false);
      if (cfg.ids.raw3) draw3('raw3', cfg.ids.raw3, st.rawFrames, st, false);
      draw2('ver2', cfg.ids.ver2, st.verFrames, cfg.verColor, st, true);
      draw3('ver3', cfg.ids.ver3, st.verFrames, st, true);
    }
    // 交互：3D 拖动旋转(pointer capture 防丢)、2D/3D 滚轮缩放；onChange 回调重绘
    function bind(onChange) {
      [cfg.ids.raw2, cfg.ids.ver2].filter(Boolean).forEach(function (id) {
        var c = el(id); if (!c || !c.addEventListener) return;
        c.addEventListener('wheel', function (e) {
          e.preventDefault();
          zoom2 = Math.min(8, Math.max(0.3, zoom2 * Math.exp(-e.deltaY * 0.0012)));
          if (onChange) onChange();
        }, { passive: false });
      });
      [cfg.ids.raw3, cfg.ids.ver3].filter(Boolean).forEach(function (id) {
        var c = el(id); if (!c || !c.addEventListener) return;
        var drag = null;
        c.addEventListener('wheel', function (e) {
          e.preventDefault();
          z3 = Math.min(8, Math.max(0.3, z3 * Math.exp(-e.deltaY * 0.0012)));
          if (onChange) onChange();
        }, { passive: false });
        c.addEventListener('pointerdown', function (e) {
          drag = { x: e.clientX, y: e.clientY };
          if (c.setPointerCapture) try { c.setPointerCapture(e.pointerId); } catch (err) {}
        });
        c.addEventListener('pointermove', function (e) {
          if (!drag) return;
          rot.a += (e.clientX - drag.x) * 0.01;
          rot.e += (e.clientY - drag.y) * 0.01;
          clampRot();
          drag = { x: e.clientX, y: e.clientY };
          if (onChange) onChange();
        });
        ['pointerup', 'pointercancel'].forEach(function (ev) {
          c.addEventListener(ev, function () { drag = null; });
        });
      });
    }
    return { cfg: cfg, reset: reset, setOptions: setOptions, resetView: resetView, draw: draw, bind: bind,
             state: function () { return { rot: rot, zoom2: zoom2, z3: z3, opt: opt, fit: fit }; } };
  }
  root.createA1View = createA1View;
  if (typeof module !== 'undefined' && module.exports) module.exports = { createA1View: createA1View };
})(typeof window !== 'undefined' ? window : globalThis);
