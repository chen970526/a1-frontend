// A1 V7 realtime: V6 core + incremental occupancy set (perf) + motion-prior ICP,
// lost-freeze and global relocalization (hand-swap 180deg / scan-gap anti-crossover).
// Config-driven, reusable: createV7Live(cfg) -> {reset, feedImu, feedFrame, flush, state}
// cfg.reloc=false / cfg.motionPrior=false degrade to V6 behaviour for comparison.
(function (root) {
  'use strict';
  var DEF = {
    res: 0.03, ox: -9, oy: -9, W: 600, H: 600,
    alpha: 0.015, deskewReverse: true, deskewOffsetMs: 60, scanPeriodMs: 163,
    zFlat: 0.35, zTilt: 0.22, tiltSkipDeg: 50, minRange: 0.15, maxRange: 8,
    occThr: 1.8, mapThr: 1.2, sensorZ: 1.7, wallEveryMs: 2000,
    reloc: true, motionPrior: true, maxDyawStepDeg: 18, maxPosStep: 0.45,
    lostInl: 0.45, relocInl: 0.80, relocRad: 1.6, gyroFreezeDeg: 150, wallScorePts: 2000
  };
  function qmul(a, b) {
    return [
      a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3],
      a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2],
      a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1],
      a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0]];
  }
  function qnorm(q) { var n = Math.hypot(q[0],q[1],q[2],q[3]) || 1; return [q[0]/n,q[1]/n,q[2]/n,q[3]/n]; }
  function qmat(q) {
    var w=q[0],x=q[1],y=q[2],z=q[3];
    return [
      [1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
      [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
      [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]];
  }
  function qAlign(vFrom, vTo) {
    var d = vFrom[0]*vTo[0]+vFrom[1]*vTo[1]+vFrom[2]*vTo[2];
    if (d > 0.999999) return [1,0,0,0];
    if (d < -0.999999) return [0,1,0,0];
    var c = [vFrom[1]*vTo[2]-vFrom[2]*vTo[1], vFrom[2]*vTo[0]-vFrom[0]*vTo[2], vFrom[0]*vTo[1]-vFrom[1]*vTo[0]];
    return qnorm([1+d, c[0], c[1], c[2]]);
  }
  function slerp(a, b, t) {
    var d = a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];
    if (d < 0) { b = [-b[0],-b[1],-b[2],-b[3]]; d = -d; }
    if (d > 0.9995) return qnorm([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2]),a[3]+t*(b[3]-a[3])]);
    var th = Math.acos(Math.min(1,d)), s = Math.sin(th);
    var wa = Math.sin((1-t)*th)/s, wb = Math.sin(t*th)/s;
    return [wa*a[0]+wb*b[0], wa*a[1]+wb*b[1], wa*a[2]+wb*b[2], wa*a[3]+wb*b[3]];
  }

  function createV7Live(cfgIn) {
    var cfg = {}; for (var k in DEF) cfg[k] = DEF[k];
    if (cfgIn) for (var k2 in cfgIn) cfg[k2] = cfgIn[k2];
    var S;
    function reset() {
      S = {
        q: null, upSign: 0, gRef: 9.8, bias: [0,0,0], biasN: 0, stillMs: 0,
        lastMono: 0, imuBuf: [], // {mono,q}
        x: 0, y: 0, dyaw: 0, traj: [], framePts: [], walls: [], doorways: [], theta0: 0,
        grid: new Float32Array(cfg.W * cfg.H),
        used: 0, skipped: {tilt:0, few:0, icp:0}, gaps: 0, lastEsp: 0, espOffset: null,
        pending: [], lastInl: 0, lastMed: 0, tiltDeg: 0, yawDisp: 0, pitch: 0, roll: 0,
        lastWallAt: 0, framesSeen: 0, procMs: 0,
        occSet: new Set(), lost: false, lostN: 0, lastRelocFrame: -99, relocCount: 0, relocLog: [], gyroRate: 0
      };
    }
    reset();

    function feedImu(list) {
      for (var i = 0; i < list.length; i++) {
        var r = list[i], gyro = r.gyro, acc = r.acc;
        var an = Math.hypot(acc[0], acc[1], acc[2]) || 9.8;
        if (!S.q) {
          S.upSign = acc[2] < 0 ? -1 : 1;
          var up0 = [S.upSign*acc[0]/an, S.upSign*acc[1]/an, S.upSign*acc[2]/an];
          S.q = qAlign(up0, [0,0,1]); S.gRef = an; S.lastMono = r.mono;
          S.imuBuf.push({mono: r.mono, q: S.q.slice()});
          continue;
        }
        var dt = (r.mono - S.lastMono) / 1000;
        // still-detection bias (replaces offline quietest window)
        var gn0 = Math.hypot(gyro[0]-S.bias[0], gyro[1]-S.bias[1], gyro[2]-S.bias[2]);
        S.gyroRate = S.gyroRate*0.85 + gn0*0.15;
        if (gn0 < 4 && Math.abs(an - S.gRef) < 0.35 && dt > 0 && dt < 0.1) {
          S.stillMs += dt * 1000;
          if (S.stillMs > 300) {
            var w = S.biasN < 60 ? 1/(S.biasN+1) : 0.02;
            for (var a = 0; a < 3; a++) S.bias[a] += (gyro[a] - S.bias[a]) * w;
            S.biasN++;
          }
        } else S.stillMs = 0;
        if (dt > 0 && dt < 0.1) {
          var om = [(gyro[0]-S.bias[0])*Math.PI/180, (gyro[1]-S.bias[1])*Math.PI/180, (gyro[2]-S.bias[2])*Math.PI/180];
          var omn = Math.hypot(om[0], om[1], om[2]), ang = omn * dt;
          if (ang > 1e-9) {
            var s = Math.sin(ang/2) / omn;
            S.q = qnorm(qmul(S.q, [Math.cos(ang/2), om[0]*s, om[1]*s, om[2]*s]));
          }
          if (cfg.alpha > 0 && an > 1) {
            var upMeas = [S.upSign*acc[0]/an, S.upSign*acc[1]/an, S.upSign*acc[2]/an];
            var R = qmat(S.q);
            var upPred = [R[2][0], R[2][1], R[2][2]]; // R^T @ [0,0,1]
            var gn = Math.hypot(gyro[0]-S.bias[0], gyro[1]-S.bias[1], gyro[2]-S.bias[2]);
            var wgt = cfg.alpha * Math.exp(-Math.pow((an - S.gRef)/0.45, 2)) / (1 + Math.pow(gn/60, 2));
            var delta = [
              wgt*(upMeas[1]*upPred[2]-upMeas[2]*upPred[1]),
              wgt*(upMeas[2]*upPred[0]-upMeas[0]*upPred[2]),
              wgt*(upMeas[0]*upPred[1]-upMeas[1]*upPred[0])];
            var da = Math.hypot(delta[0], delta[1], delta[2]);
            if (da > 1e-12) {
              var s2 = Math.sin(da/2) / da;
              S.q = qnorm(qmul(S.q, [Math.cos(da/2), delta[0]*s2, delta[1]*s2, delta[2]*s2]));
            }
          }
        }
        S.lastMono = r.mono;
        S.imuBuf.push({mono: r.mono, q: S.q.slice()});
      }
      // keep last 6s of attitude history
      var cut = S.lastMono - 6000;
      var drop = 0; while (drop < S.imuBuf.length && S.imuBuf[drop].mono < cut) drop++;
      if (drop > 0) S.imuBuf.splice(0, drop);
      drainPending(false);
    }

    function quatAt(t) {
      var buf = S.imuBuf;
      if (!buf.length) return [1,0,0,0];
      if (t <= buf[0].mono) return buf[0].q;
      if (t >= buf[buf.length-1].mono) return buf[buf.length-1].q;
      var lo = 0, hi = buf.length - 1;
      while (lo < hi) { var mid = (lo+hi)>>1; if (buf[mid].mono < t) lo = mid+1; else hi = mid; }
      var b = buf[lo], a = buf[lo-1];
      var f = (t - a.mono) / Math.max(1e-6, b.mono - a.mono);
      return slerp(a.q, b.q, Math.min(1, Math.max(0, f)));
    }

    function feedFrame(f) { S.pending.push(f); drainPending(false); }
    function flush() { drainPending(true); extractWalls(); }
    function drainPending(force) {
      while (S.pending.length) {
        var f = S.pending[0];
        var pm = f.phone_mono, esp = f.frame && f.frame.esp_ms;
        // ESP clock lower-envelope sync (realtime version of sync_esp_clock)
        var pmClean = pm;
        if (typeof esp === 'number') {
          var off = pm - esp;
          if (S.espOffset === null || off < S.espOffset) S.espOffset = off;
          else S.espOffset += 0.02; // slow decay so envelope can rise
          pmClean = esp + S.espOffset;
        }
        var tEnd = pmClean + cfg.deskewOffsetMs;
        if (!force && S.lastMono && S.lastMono < tEnd && S.pending.length < 4) break; // wait IMU catch up
        S.pending.shift();
        processFrame(f, pmClean, esp);
      }
    }

    function deskew(f, pmClean) {
      var ranges = (f.frame && f.frame.data && f.frame.data.ranges) || [];
      var n = ranges.length, tEnd = pmClean + cfg.deskewOffsetMs;
      var Rref = qmat(quatAt(tEnd));
      var tilt = Math.acos(Math.min(1, Math.abs(Rref[2][2]))) * 180/Math.PI;
      var pts = [];
      for (var k = 0; k < n; k++) {
        var v = ranges[k];
        if (!v || !(v > cfg.minRange && v < cfg.maxRange)) continue;
        var kk = cfg.deskewReverse ? (n - 1 - k) : k;
        var ti = tEnd - cfg.scanPeriodMs + (kk / Math.max(1, n)) * cfg.scanPeriodMs;
        var R = qmat(quatAt(ti));
        var ang = k * 2*Math.PI / Math.max(1, n);
        var lx = Math.sin(ang)*v, ly = Math.cos(ang)*v;
        pts.push([
          R[0][0]*lx + R[0][1]*ly,
          R[1][0]*lx + R[1][1]*ly,
          R[2][0]*lx + R[2][1]*ly]);
      }
      // display heading from forward vector
      var fw = [Rref[0][1], Rref[1][1], Rref[2][1]];
      var rt = [Rref[0][0], Rref[1][0], Rref[2][0]];
      var c = Math.cos(S.dyaw), s = Math.sin(S.dyaw);
      var fwx = c*fw[0]-s*fw[1], fwy = s*fw[0]+c*fw[1];
      S.yawDisp = Math.atan2(fwx, fwy);
      S.pitch = Math.asin(Math.max(-1, Math.min(1, fw[2]))) * 180/Math.PI;
      S.roll = Math.asin(Math.max(-1, Math.min(1, rt[2]))) * 180/Math.PI;
      return {pts: pts, tilt: tilt};
    }

    function mapHash() {
      var cell = 0.12, hash = {}, pts = [];
      S.occSet.forEach(function (idx) {
        if (S.grid[idx] <= cfg.mapThr) return;
        var ix = idx % cfg.W, iy = (idx / cfg.W) | 0;
        var px = cfg.ox + (ix+0.5)*cfg.res, py = cfg.oy + (iy+0.5)*cfg.res;
        pts.push([px, py]);
        var key = Math.floor(px/cell) + ',' + Math.floor(py/cell);
        (hash[key] = hash[key] || []).push(pts.length-1);
      });
      return {pts: pts, hash: hash, cell: cell};
    }
    function nn(map, x, y, maxD) {
      var cell = map.cell, cx = Math.floor(x/cell), cy = Math.floor(y/cell);
      var best = -1, bestD2 = maxD*maxD, ringMax = Math.ceil(maxD/cell);
      for (var ring = 0; ring <= ringMax; ring++) {
        for (var dx = -ring; dx <= ring; dx++) for (var dy = -ring; dy <= ring; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          var arr = map.hash[(cx+dx)+','+(cy+dy)]; if (!arr) continue;
          for (var i = 0; i < arr.length; i++) {
            var p = map.pts[arr[i]], ddx = p[0]-x, ddy = p[1]-y, d2 = ddx*ddx+ddy*ddy;
            if (d2 < bestD2) { bestD2 = d2; best = arr[i]; }
          }
        }
        if (best >= 0 && ring*cell > Math.sqrt(bestD2)) break;
      }
      return best < 0 ? null : {idx: best, dist: Math.sqrt(bestD2)};
    }

    function icp(pts, map, x, y, dyaw, maxDt, maxDa) {
      maxDt = maxDt || 0.35;
      var tx = x, ty = y, ta = dyaw;
      var sub = pts.filter(function (_, i) { return i % 2 === 0; });
      var daTot = 0;
      for (var it = 0; it < 10; it++) {
        var c = Math.cos(ta), s = Math.sin(ta), thr = it < 6 ? 0.25 : 0.10;
        var A = [], B = [];
        for (var i = 0; i < sub.length; i++) {
          var px = c*sub[i][0]-s*sub[i][1]+tx, py = s*sub[i][0]+c*sub[i][1]+ty;
          var m = nn(map, px, py, thr);
          if (m) { A.push([px, py]); B.push(map.pts[m.idx]); }
        }
        if (A.length < 25) break;
        var cax=0,cay=0,cbx=0,cby=0;
        A.forEach(function(p){cax+=p[0];cay+=p[1];}); B.forEach(function(p){cbx+=p[0];cby+=p[1];});
        cax/=A.length; cay/=A.length; cbx/=B.length; cby/=B.length;
        var cross=0, dot=0;
        for (var j = 0; j < A.length; j++) {
          var ax=A[j][0]-cax, ay=A[j][1]-cay, bx=B[j][0]-cbx, by=B[j][1]-cby;
          cross += ax*by-ay*bx; dot += ax*bx+ay*by;
        }
        var da = Math.max(-0.12, Math.min(0.12, Math.atan2(cross, dot)));
        if (maxDa != null) { // motion prior: total dyaw correction change per frame is bounded
          var room = maxDa - Math.abs(daTot);
          if (room <= 0) da = 0; else da = Math.max(-room, Math.min(room, da));
          daTot += da;
        }
        ta += da;
        var c2=Math.cos(da), s2=Math.sin(da);
        var tnx = c2*tx - s2*ty + (cbx - (c2*cax - s2*cay));
        var tny = s2*tx + c2*ty + (cby - (s2*cax + c2*cay));
        var dx = tnx-tx, dy = tny-ty, step = Math.hypot(dx, dy);
        if (step > maxDt) { dx *= maxDt/step; dy *= maxDt/step; }
        tx += dx; ty += dy;
      }
      var cc = Math.cos(ta), ss = Math.sin(ta), wpts = [], dists = [], inl = 0;
      for (var k = 0; k < pts.length; k++) {
        var wx = cc*pts[k][0]-ss*pts[k][1]+tx, wy = ss*pts[k][0]+cc*pts[k][1]+ty;
        wpts.push([wx, wy, pts[k][2]]);
        var mm = nn(map, wx, wy, 1.0);
        var d = mm ? mm.dist : 1.0; dists.push(d); if (d < 0.08) inl++;
      }
      dists.sort(function(a,b){return a-b;});
      return {x:tx, y:ty, dyaw:ta, med: dists.length?dists[dists.length>>1]:0,
              inl: pts.length?inl/pts.length:0, wpts:wpts};
    }

    function dilatedSet() {
      var dil = new Set();
      S.occSet.forEach(function (idx) {
        if (S.grid[idx] <= cfg.mapThr) return;
        var ix = idx % cfg.W, iy = (idx / cfg.W) | 0;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var jx = ix+dx, jy = iy+dy;
          if (jx>=0 && jx<cfg.W && jy>=0 && jy<cfg.H) dil.add(jy*cfg.W+jx);
        }
      });
      return dil;
    }
    function gridScore(dil, rp, tx, ty) {
      var hit = 0;
      for (var i = 0; i < rp.length; i++) {
        var gx = Math.floor((rp[i][0]+tx-cfg.ox)/cfg.res);
        var gy = Math.floor((rp[i][1]+ty-cfg.oy)/cfg.res);
        if (gx>=0 && gx<cfg.W && gy>=0 && gy<cfg.H && dil.has(gy*cfg.W+gx)) hit++;
      }
      return rp.length ? hit/rp.length : 0;
    }
    function coarse(pts, map, x, y, dyaw, rad) {
      var dil = dilatedSet();
      var sub = pts.filter(function (_, i) { return i % 5 === 0; });
      var best = {sc:-1, x:x, y:y, a:dyaw};
      for (var ddeg = -25; ddeg <= 25; ddeg += 5) {
        var a = dyaw + ddeg*Math.PI/180, c = Math.cos(a), sn = Math.sin(a);
        var rp = sub.map(function(p){return [c*p[0]-sn*p[1], sn*p[0]+c*p[1]];});
        for (var ddx = -rad; ddx <= rad+1e-6; ddx += 0.2)
          for (var ddy = -rad; ddy <= rad+1e-6; ddy += 0.2) {
            var sc = gridScore(dil, rp, x+ddx, y+ddy);
            if (sc > best.sc) best = {sc:sc, x:x+ddx, y:y+ddy, a:a};
          }
      }
      return best;
    }

    function normAng(a) { while (a > Math.PI) a -= 2*Math.PI; while (a < -Math.PI) a += 2*Math.PI; return a; }
    // Global relocalization: dyaw full +-180 search + translation grid around current pose,
    // scored on dilated occupancy grid, top candidates refined by ICP.
    function globalReloc(pts, map) {
      var dil = dilatedSet();
      var sub = pts.filter(function (_, i) { return i % 8 === 0; });
      var cands = [];
      for (var ddeg = -180; ddeg < 180; ddeg += 15) {
        var a = S.dyaw + ddeg*Math.PI/180, c = Math.cos(a), sn = Math.sin(a);
        var rp = sub.map(function(p){ return [c*p[0]-sn*p[1], sn*p[0]+c*p[1]]; });
        for (var ddx = -cfg.relocRad; ddx <= cfg.relocRad+1e-6; ddx += 0.5)
          for (var ddy = -cfg.relocRad; ddy <= cfg.relocRad+1e-6; ddy += 0.5)
            cands.push({sc: gridScore(dil, rp, S.x+ddx, S.y+ddy), x: S.x+ddx, y: S.y+ddy, a: a});
      }
      cands.sort(function (p, q) { return q.sc - p.sc; });
      var best = null, tried = [];
      for (var ci = 0; ci < cands.length && tried.length < 4; ci++) {
        var cd = cands[ci];
        var dup = tried.some(function (t) {
          return Math.abs(normAng(t.a-cd.a)) < 0.35 && Math.hypot(t.x-cd.x, t.y-cd.y) < 0.6;
        });
        if (dup) continue;
        tried.push(cd);
        var r = icp(pts, map, cd.x, cd.y, cd.a, 0.5, 16*Math.PI/180);
        if (!best || r.inl > best.inl) best = r;
      }
      return best;
    }

    function rayUpdate(x0, y0, wpts, wHit, wMiss) {
      var cx = Math.floor((x0-cfg.ox)/cfg.res), cy = Math.floor((y0-cfg.oy)/cfg.res);
      if (!(cx>=0 && cx<cfg.W && cy>=0 && cy<cfg.H)) return;
      var miss = {}, hits = [];
      wpts.forEach(function(p){
        var ex = Math.floor((p[0]-cfg.ox)/cfg.res), ey = Math.floor((p[1]-cfg.oy)/cfg.res);
        var dx = ex-cx, dy = ey-cy, ln = Math.hypot(dx, dy);
        if (ln > 2) {
          var ex2 = Math.round(cx + dx*(ln-1.5)/ln), ey2 = Math.round(cy + dy*(ln-1.5)/ln);
          var steps = Math.max(Math.abs(ex2-cx), Math.abs(ey2-cy));
          for (var i = 0; i <= steps; i++) {
            var mx = Math.round(cx + (ex2-cx)*i/steps), my = Math.round(cy + (ey2-cy)*i/steps);
            if (mx>=0 && mx<cfg.W && my>=0 && my<cfg.H) miss[my*cfg.W+mx] = 1;
          }
        }
        if (ex>=0 && ex<cfg.W && ey>=0 && ey<cfg.H) hits.push(ey*cfg.W+ex);
      });
      var touched = {};
      for (var key in miss) { S.grid[key] -= wMiss; touched[key] = 1; }
      hits.forEach(function(idx){ S.grid[idx] += wHit; touched[idx] = 1; });
      for (var t in touched) {
        var ti = +t;
        if (S.grid[ti] > 8) S.grid[ti] = 8; else if (S.grid[ti] < -4) S.grid[ti] = -4;
        if (S.grid[ti] > cfg.mapThr) S.occSet.add(ti); else S.occSet.delete(ti);
      }
    }

    function processFrame(f, pmClean, esp) {
      var t0 = Date.now();
      S.framesSeen++;
      var fr = deskew(f, pmClean);
      S.tiltDeg = fr.tilt;
      var espDt = (typeof esp === 'number' && S.lastEsp) ? esp - S.lastEsp : 0;
      if (typeof esp === 'number') S.lastEsp = esp;
      if (fr.tilt > cfg.tiltSkipDeg) { S.skipped.tilt++; S.traj.push([S.x,S.y,S.dyaw]); return; }
      var zb = fr.tilt < 15 ? cfg.zFlat : cfg.zTilt;
      var use = fr.pts.filter(function(p){ return Math.abs(p[2]) <= zb; });
      if (use.length < 40) { S.skipped.few++; S.traj.push([S.x,S.y,S.dyaw]); return; }
      var map = mapHash(), wpts;
      if (map.pts.length >= 80) {
        var dtSec = espDt > 0 ? Math.min(3, Math.max(0.05, espDt/1000)) : 0.163;
        if (espDt > 400) S.gaps++;
        var allowYaw = cfg.motionPrior ? 30*Math.PI/180 : null;
        var r = icp(use, map, S.x, S.y, S.dyaw, 0.35, allowYaw);
        if (r.inl < 0.55 || espDt > 400) {
          var co = coarse(use, map, S.x, S.y, S.dyaw, espDt > 400 ? 0.8 : 0.35);
          var cr = icp(use, map, co.x, co.y, co.a, 0.60, 16*Math.PI/180);
          if (cr.inl > r.inl) r = cr;
        }
        var jumpPos = Math.hypot(r.x-S.x, r.y-S.y);
        var jumpYaw = Math.abs(normAng(r.dyaw - S.dyaw));
        var suspect = r.inl < cfg.lostInl ||
          (cfg.motionPrior && jumpYaw > 30*Math.PI/180 && r.inl < 0.90) ||
          (cfg.motionPrior && jumpPos > 1.2 && r.inl < 0.90);
        if (suspect && cfg.reloc && S.used >= 8 && (S.lostN >= 1 || r.inl < 0.40) &&
            S.framesSeen - S.lastRelocFrame >= 5) {
          S.lastRelocFrame = S.framesSeen;
          var gr = globalReloc(use, map);
          if (gr && gr.inl >= cfg.relocInl && gr.inl > r.inl + 0.20) {
            S.relocLog.push({frame: S.framesSeen, fromInl: +r.inl.toFixed(2), toInl: +gr.inl.toFixed(2),
              dYawDeg: +(normAng(gr.dyaw-S.dyaw)*180/Math.PI).toFixed(0),
              dx: +(gr.x-S.x).toFixed(2), dy: +(gr.y-S.y).toFixed(2)});
            S.relocCount++; r = gr; suspect = false;
          }
        }
        var gyroBad = S.gyroRate > cfg.gyroFreezeDeg && r.inl < 0.85;
        if ((suspect || gyroBad) && S.used >= 8) {
          S.lostN++; S.lost = S.lostN >= 2 || r.inl < 0.45;
          S.skipped.icp++; S.lastInl = r.inl; S.lastMed = r.med;
          S.traj.push([S.x,S.y,S.dyaw]); return;
        }
        S.lost = false; S.lostN = 0;
        S.x = r.x; S.y = r.y; S.dyaw = r.dyaw; S.lastInl = r.inl; S.lastMed = r.med; wpts = r.wpts;
      } else {
        var c = Math.cos(S.dyaw), s = Math.sin(S.dyaw);
        wpts = use.map(function(p){ return [c*p[0]-s*p[1]+S.x, s*p[0]+c*p[1]+S.y, p[2]]; });
      }
      var wsc = fr.tilt <= 18 ? 1.0 : 0.45;
      rayUpdate(S.x, S.y, wpts, 0.90*wsc, 0.20*wsc);
      S.used++;
      S.framePts.push(wpts.map(function(p){ return [p[0], p[1], p[2]+cfg.sensorZ]; }));
      if (S.framePts.length > 400) S.framePts.splice(0, S.framePts.length-400);
      S.traj.push([S.x, S.y, S.dyaw]);
      S.procMs = S.procMs*0.8 + (Date.now()-t0)*0.2;
      if (Date.now() - S.lastWallAt > cfg.wallEveryMs) { S.lastWallAt = Date.now(); extractWalls(); }
    }

    function extractWalls() {
      var res = cfg.res, occ = [];
      S.occSet.forEach(function (idx) {
        if (S.grid[idx] <= cfg.occThr) return;
        var ix = idx % cfg.W, iy = (idx / cfg.W) | 0, nb = 0;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var jx = ix+dx, jy = iy+dy;
          if (jx>=0 && jx<cfg.W && jy>=0 && jy<cfg.H && S.grid[jy*cfg.W+jx] > cfg.occThr) nb++;
        }
        if (nb >= 2) occ.push([(ix+0.5)*res, (iy+0.5)*res]);
      });
      if (occ.length < 50) { S.walls = []; return; }
      var sub = occ.filter(function(_,i){ return i % Math.max(1, Math.floor(occ.length/cfg.wallScorePts)) === 0; });
      function score(th) {
        var c = Math.cos(th), s = Math.sin(th), b0 = {}, b1 = {}, sc = 0, k;
        sub.forEach(function(p){
          var i0 = Math.floor((p[0]*c+p[1]*s)/res), i1 = Math.floor((-p[0]*s+p[1]*c)/res);
          b0[i0] = (b0[i0]||0)+1; b1[i1] = (b1[i1]||0)+1;
        });
        for (k in b0) sc += b0[k]*b0[k];
        for (k in b1) sc += b1[k]*b1[k];
        return sc;
      }
      var bestSc = -1, bestTh = 0, deg;
      for (deg = -45; deg < 45; deg += 1) {
        var sc1 = score(deg*Math.PI/180);
        if (sc1 > bestSc) { bestSc = sc1; bestTh = deg*Math.PI/180; }
      }
      for (deg = -1; deg <= 1.01; deg += 0.2) {
        var th = bestTh + deg*Math.PI/180, sc2 = score(th);
        if (sc2 > bestSc) { bestSc = sc2; bestTh = th; }
      }
      S.theta0 = bestTh*180/Math.PI;
      var c = Math.cos(-bestTh), s = Math.sin(-bestTh);
      var rot = occ.map(function(p){ return [p[0]*c-p[1]*s, p[0]*s+p[1]*c]; });
      var minx = Math.min.apply(null, rot.map(function(p){return p[0];}));
      var miny = Math.min.apply(null, rot.map(function(p){return p[1];}));
      var cellSet = {};
      rot.forEach(function(p){
        cellSet[Math.floor((p[1]-miny)/res)+','+Math.floor((p[0]-minx)/res)] = 1;
      });
      function bandRuns(transpose) {
        var bridge = Math.max(1, Math.round(0.28/res)), rows = {};
        Object.keys(cellSet).forEach(function(key){
          var parts = key.split(','), yv = +parts[0], xv = +parts[1];
          var r = transpose ? xv : yv, col = transpose ? yv : xv;
          (rows[r] = rows[r] || []).push(col);
        });
        var rowRuns = [];
        Object.keys(rows).forEach(function(r){
          var cols = rows[r].sort(function(a,b){return a-b;}), st = 0;
          for (var i = 1; i <= cols.length; i++) {
            if (i === cols.length || cols[i]-cols[i-1] > bridge+1) {
              var lo = cols[st], hi = cols[i-1], n = i-st;
              if (hi-lo+1 >= 5 && n >= 0.35*(hi-lo+1)) rowRuns.push([+r, lo, hi, n]);
              st = i;
            }
          }
        });
        rowRuns.sort(function(a,b){return b[3]-a[3];});
        var mrows = Math.max(1, Math.round(0.18/res));
        var used = rowRuns.map(function(){return false;}), out = [];
        for (var i = 0; i < rowRuns.length; i++) {
          if (used[i]) continue;
          var grp = [rowRuns[i]]; used[i] = true;
          var changed = true;
          while (changed) {
            changed = false;
            var lo2 = Math.min.apply(null, grp.map(function(z){return z[1];}));
            var hi2 = Math.max.apply(null, grp.map(function(z){return z[2];}));
            var tot0 = grp.reduce(function(a,z){return a+z[3];},0);
            var cy = grp.reduce(function(a,z){return a+z[0]*z[3];},0)/tot0;
            for (var j = 0; j < rowRuns.length; j++) {
              if (used[j] || Math.abs(rowRuns[j][0]-cy) > mrows) continue;
              var ov = Math.min(hi2, rowRuns[j][2]) - Math.max(lo2, rowRuns[j][1]);
              if (ov >= -bridge) { grp.push(rowRuns[j]); used[j] = true; changed = true; }
            }
          }
          var colHits = {};
          grp.forEach(function(g){
            (rows[g[0]]||[]).forEach(function(col){
              if (col >= g[1] && col <= g[2]) colHits[col] = (colHits[col]||0)+1;
            });
          });
          var tot = grp.reduce(function(a,z){return a+z[3];},0);
          var cy2 = grp.reduce(function(a,z){return a+z[0]*z[3];},0)/tot;
          var rms = Math.sqrt(grp.reduce(function(a,z){return a+Math.pow(z[0]-cy2,2)*z[3];},0)/tot)*res*100;
          var scols = Object.keys(colHits).map(Number).sort(function(a,b){return a-b;});
          var st2 = 0;
          for (var k = 1; k <= scols.length; k++) {
            if (k === scols.length || scols[k]-scols[k-1] > bridge+1) {
              var lo3 = scols[st2], hi3 = scols[k-1], len = (hi3-lo3+1)*res;
              if (len >= 0.45) {
                var sup = 0; for (var m = st2; m < k; m++) sup += colHits[scols[m]];
                out.push([(cy2+0.5)*res, lo3*res, (hi3+1)*res, rms, sup]);
              }
              st2 = k;
            }
          }
        }
        return out;
      }
      var segs = [];
      bandRuns(false).forEach(function(r){ segs.push([minx+r[1], miny+r[0], minx+r[2], miny+r[0], true, r[3], r[4]]); });
      bandRuns(true).forEach(function(r){ segs.push([minx+r[0], miny+r[1], minx+r[0], miny+r[2], false, r[3], r[4]]); });
      // corner snap / overhang trim
      segs.forEach(function(a){
        segs.forEach(function(b){
          if (a[4] === b[4]) return;
          var ix = b[0] && a[4] ? b[0] : a[0]; ix = a[4] ? b[0] : a[0];
          var iy = a[4] ? a[1] : b[1];
          var along = a[4] ? ix : iy;
          var lo = a[4] ? a[0] : a[1], hi = a[4] ? a[2] : a[3];
          var blo = b[4] ? b[0] : b[1], bhi = b[4] ? b[2] : b[3];
          var cross = a[4] ? iy : ix;
          if (!(blo-0.30 <= cross && cross <= bhi+0.30)) return;
          if (lo-0.30 <= along && along <= lo+0.30 && along < hi-0.27) { if (a[4]) a[0]=ix; else a[1]=iy; }
          else if (hi-0.30 <= along && along <= hi+0.30 && along > lo+0.27) { if (a[4]) a[2]=ix; else a[3]=iy; }
        });
      });
      segs = segs.filter(function(z){ return Math.hypot(z[2]-z[0], z[3]-z[1]) >= 0.45; });
      var c2 = Math.cos(bestTh), s2 = Math.sin(bestTh);
      function back(x, y) { return [cfg.ox + x*c2 - y*s2, cfg.oy + x*s2 + y*c2]; }
      S.walls = segs.map(function(z){
        var p1 = back(z[0], z[1]), p2 = back(z[2], z[3]);
        return {start:p1, end:p2, length_m: Math.hypot(p2[0]-p1[0], p2[1]-p1[1]),
                rms_cm: z[5], support_pts: z[6]};
      }).sort(function(a,b){return b.length_m-a.length_m;});
      S.walls.forEach(function(w,i){ w.id = 'W'+(i+1); });
    }

    function occupiedPts() {
      var pts = [];
      S.occSet.forEach(function (idx) {
        if (S.grid[idx] > cfg.occThr) {
          var ix = idx % cfg.W, iy = (idx / cfg.W) | 0;
          pts.push([cfg.ox+(ix+0.5)*cfg.res, cfg.oy+(iy+0.5)*cfg.res]);
        }
      });
      return pts;
    }

    return {
      reset: reset, feedImu: feedImu, feedFrame: feedFrame, flush: flush,
      extractWalls: extractWalls, occupiedPts: occupiedPts,
      state: function(){ return S; }, cfg: cfg
    };
  }
  root.createV7Live = createV7Live;
  if (typeof module !== 'undefined' && module.exports) module.exports = {createV7Live: createV7Live};
})(typeof window !== 'undefined' ? window : globalThis);
