// 生成单文件免登录分享 HTML：数据 base64 内嵌，预览绘制 + 同步数据时间轴 + 导出原始数据。
// @ts-ignore raw JS source embedded into share page
import manhattanSrc from './manhattan.js?raw';
export function buildShareHtml(name: string, b64: string): string {
  const safe = name.replace(/[<>&"]/g, '');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>A1 数据预览 · ${safe}</title>
<style>body{font-family:system-ui,sans-serif;margin:0;background:#0b1220;color:#e6edf3}header{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 12px;background:#111a2e}button{padding:5px 12px;border-radius:6px;border:1px solid #30405e;background:#1b2947;color:#e6edf3;cursor:pointer}button.on{background:#1f6feb;border-color:#1f6feb}input[type=range]{flex:1;min-width:120px}#wrap{display:flex;gap:8px;padding:8px;flex-wrap:wrap}.col{flex:1;min-width:300px}.lab{font-size:13px;color:#9fb0c3;padding:2px 2px 6px}canvas.map{cursor:grab;touch-action:none;width:100%;height:100%;display:block;border-radius:6px}#panel{width:330px;max-width:100%;height:auto;background:#0b1220;border:1px solid #30405e;border-radius:6px;display:flex;flex-direction:column;font-size:13px}#cur{padding:10px 12px;border-bottom:1px solid #30405e;line-height:1.7}#rows{overflow-y:auto;flex:1}.row{display:flex;gap:10px;padding:5px 12px;cursor:pointer;white-space:nowrap;border-left:3px solid transparent}.sec{padding:4px 12px;color:#7d8590;background:#111a2e;font-size:12px}.row.future{opacity:.38}.row.warn{color:#e3b341}.row.cur{background:#1b2947;border-left-color:#2ea043;opacity:1}#loading{position:fixed;inset:0;background:rgba(11,18,32,.85);display:flex;align-items:center;justify-content:center;font-size:18px;z-index:9}#seg{display:none}
@media(max-width:760px){
*{box-sizing:border-box}
body{display:flex;flex-direction:column;height:100dvh;overflow:hidden;background:#0a0f1c}
header{order:3;flex:none;display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 12px 4px;background:transparent}
header strong{display:none}
#exp{order:1;padding:5px 10px;font-size:12px;border-radius:999px}
#play{order:2;width:46px;height:46px;border-radius:50%;background:#2f6bff;border-color:#2f6bff;font-size:13px;padding:0}
#prev,#next{order:3;width:38px;height:38px;border-radius:10px;font-size:11px;padding:0}
#seek{order:4;flex:1;min-width:80px;height:36px}
#speeds{order:5;flex-basis:100%;display:flex;gap:6px}
#speeds button{flex:1;padding:6px 0;border-radius:999px;font-size:12.5px}
#info{order:6;flex-basis:100%;font-size:11.5px;color:#7d8aa8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
button{padding:6px 10px;border-radius:10px;background:#141c30;border:1px solid #232f4d;color:#e8edf7}
button.on{background:#2f6bff;border-color:#2f6bff;color:#fff}
#seg{order:1;flex:none;display:flex;margin:10px 12px 8px;background:#111a2e;border:1px solid #222e4c;border-radius:11px;padding:3px}
#seg button{flex:1;border:none;background:transparent;border-radius:8px;padding:9px;font-size:14px;font-weight:600;color:#8d9cbd}
#seg button.on{background:#2f6bff;color:#fff}
#wrap{order:2;flex:1;min-height:0;display:flex;flex-direction:column;padding:0 12px;gap:8px}
.col{min-width:100%;flex:1;min-height:0}
.lab{display:none}
canvas.map{height:100%;border-radius:16px;border:1px solid #1d2947;background:#070c17}
#panel{order:4;flex:none;width:100%;height:auto;max-height:64px;overflow:hidden;border:none;border-top:1px solid #1d2947;border-radius:0;background:#0d1424}
#panel.open{max-height:46dvh;overflow-y:auto}#panel:not(.open) #rows{display:none}
#cur{cursor:pointer;padding:8px 12px;font-size:12.5px;line-height:1.5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#cur div{display:none}
#panel.open #cur{white-space:normal}
#panel.open #cur div{display:block}
}@media (min-width:900px){#wrap{flex-direction:row}.col{min-width:0;flex:1}#panel{width:330px;flex:none;height:auto;max-height:none}#vers>div:last-child>div{min-width:32%!important}}
#panel{overflow:hidden;min-height:0}#rows{overflow-y:auto;min-height:0}.col{min-height:0;display:flex;flex-direction:column}.col canvas.map{height:52dvh;flex:none}#vers{flex:none}#wrap{height:58dvh;flex:none}#panel{height:58dvh;overflow:hidden}.col canvas.map{height:calc(58dvh - 28px)}header{flex:none;flex-wrap:nowrap;overflow:hidden}#vers{height:calc(42dvh - 52px)}#vers canvas{height:calc(42dvh - 110px)!important}
</style></head>
<body><div id="loading">加载中…</div>
<header><strong>${safe}</strong><button id="play">播放</button><button id="prev">上一帧</button><button id="next">下一帧</button>
<span id="speeds"></span>
<input type="range" id="seek" min="0" step="0.1" value="0"><span id="info">解析中…</span>
<button id="exp">导出原始数据</button></header>
<div id="seg"><button id="segRaw" class="on">原始建图</button><button id="segOpt">优化建图</button></div>
<div id="wrap"><div class="col"><div class="lab">原始建图 · 什么都不过滤</div><canvas id="cvRaw" class="map"></canvas></div><div class="col"><div class="lab">优化建图 · 曼哈顿提墙</div><canvas id="cv" class="map"></canvas></div><div id="panel"><div id="cur"></div><div id="rows"></div></div></div>
<script>
${manhattanSrc.replace('export { extractManhattan };', '')}
var NAME=${JSON.stringify(safe)}, B64="${b64}";
function b64buf(s){var bin=atob(s),u=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u.buffer}
var raw=b64buf(B64);
document.getElementById('exp').onclick=function(){var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([raw],{type:'application/octet-stream'}));a.download=NAME;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href)},4000)};
async function inflate(buf,fmt){var ds=new DecompressionStream(fmt);var rd=new Response(new Blob([buf]).stream().pipeThrough(ds)).body.getReader();var dec=new TextDecoder(),out='';try{for(;;){var r=await rd.read();if(r.done)break;out+=dec.decode(r.value,{stream:true})}}catch(e){}return out+dec.decode()}
async function unzipFirst(buf){var v=new DataView(buf),u=new Uint8Array(buf);for(var i=0;i+30<u.length;i++){if(v.getUint32(i,true)!==0x04034b50)continue;var m=v.getUint16(i+8,true),cs=v.getUint32(i+18,true),nl=v.getUint16(i+26,true),el=v.getUint16(i+28,true);var nm=new TextDecoder().decode(u.slice(i+30,i+30+nl));var st=i+30+nl+el;if(!/\\.(gz|jsonl)$/i.test(nm)||!cs){i=st+cs-1;continue}var comp=buf.slice(st,st+cs);if(m===0)return comp;return new Response(new Blob([comp]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()}throw new Error('zip内无数据')}
function parse(text){var maps=[],traj=[],scans=[],odoms=[],t0=0;
try{var j=JSON.parse(text);if(j&&j.kind==='imu-fused'){var acc=[],rawA=[];
var maps2=[];j.frames.forEach(function(pts,i){acc=acc.concat(pts);if(i%5===4||i===j.frames.length-1){var tr=j.traj[i]||{x:0,y:0};maps2.push({t:i*0.2,pts:acc.slice(),walls:[],pose:[tr.x,tr.y,0],rawN:acc.length})}});
(j.raw||[]).forEach(function(pts){pts.forEach(function(p){rawA.push(p[0],p[1])})});
window.__rawAll=rawA;
var rows=j.frames.map(function(pts,i){var tr=j.traj[i]||{x:0,y:0};return{t:i*0.2,total:360,nulls:0,rmin:0.12,rmax:12,x:tr.x,y:tr.y,yaw:0,wz:0}});
return{maps:maps2,traj:j.traj.map(function(p,i){return{t:i*0.2,x:p.x,y:p.y}}),scanRows:rows,droppedStale:0}}}catch(e){}
var lines=text.split('\\n');
for(var li=0;li<lines.length;li++){var line=lines[li];if(!line.trim())continue;var d;try{d=JSON.parse(line)}catch(e){continue}
if(!t0&&d.t)t0=d.t;
if(d.type==='pose'&&Array.isArray(d.pose))traj.push({t:d.t-t0,x:d.pose[0],y:d.pose[1]});
if(d.type==='odom')odoms.push({t:d.t-t0,yaw:d.yaw,wz:d.wz});
if(d.type==='scan'&&d.ranges){var valid=0,nulls=0,rmin=1e9,rmax=0;d.ranges.forEach(function(r){if(r==null){nulls++;return}if(r>0.15&&r<8)valid++;if(r<rmin)rmin=r;if(r>rmax)rmax=r});d.rt=d.t-t0;d.valid=valid;d.total=d.ranges.length;d.nulls=nulls;d.rmin=rmin;d.rmax=rmax;scans.push(d)}
if(d.type==='map'&&d.w>0&&d.h>0&&Math.abs(d.ox)<1e4){var pts=[];var push=function(k,val){if(val>49)pts.push([d.ox+(k%d.w)*d.res,d.oy+Math.floor(k/d.w)*d.res])};
if(Array.isArray(d.rle)){var k=0;for(var ri=0;ri<d.rle.length;ri++){for(var j=0;j<d.rle[ri][1];j++)push(k++,d.rle[ri][0])}}
else if(Array.isArray(d.data))d.data.forEach(function(val,kk){push(kk,val)});
var dataArr=[];if(Array.isArray(d.rle)){for(var ri2=0;ri2<d.rle.length;ri2++)for(var j2=0;j2<d.rle[ri2][1];j2++)dataArr.push(d.rle[ri2][0])}else if(Array.isArray(d.data))dataArr=d.data;
var mw=extractManhattan({w:d.w,h:d.h,res:d.res,ox:d.ox,oy:d.oy,data:dataArr});
maps.push({t:d.t-t0,pts:pts,walls:mw.walls,doorways:mw.doorways,pose:Array.isArray(d.pose)?d.pose:null})}}
if(!maps.length&&scans.length){var acc=[],pi=0;scans.forEach(function(s,si){while(pi+1<traj.length&&traj[pi+1].t+t0<=s.t)pi++;var p=traj[pi];
s.ranges.forEach(function(r,i){if(r!=null&&r>0.15&&r<8){var a=s.angle_min+i*s.angle_increment;acc.push([(p?p.x:0)+r*Math.cos(a),(p?p.y:0)+r*Math.sin(a)])}});
if(si%10===9||si===scans.length-1)maps.push({t:s.t-t0,pts:acc.slice(),walls:[],pose:p?[p.x,p.y,0]:null,rebuilt:true})})}
var rawAll=[],rawCum=[];
scans.forEach(function(sc){var pose=Array.isArray(sc.pose)?sc.pose:[0,0,0];
sc.ranges.forEach(function(r,i){if(r==null||!(r>0))return;var a=sc.angle_min+i*sc.angle_increment+(pose[2]||0);
rawAll.push(pose[0]+r*Math.cos(a),pose[1]+r*Math.sin(a))});
rawCum.push({t:sc.rt,n:rawAll.length/2})});
var si2=0,oi=0,ri=0;
maps.forEach(function(m){while(si2+1<scans.length&&scans[si2+1].rt<=m.t)si2++;while(oi+1<odoms.length&&odoms[oi+1].t<=m.t)oi++;
var sc=scans[si2],od=odoms[oi];
m.meta={valid:sc?sc.valid:0,total:sc?sc.total:0,ratio:sc&&sc.total?sc.valid/sc.total:0,yaw:m.pose?m.pose[2]:(od?od.yaw:0),wz:od?od.wz:0};
m.warn=Math.abs(m.meta.wz)>0.8||(m.meta.total>0&&m.meta.ratio<0.5);
while(ri+1<rawCum.length&&rawCum[ri+1].t<=m.t)ri++;
m.rawN=rawCum.length&&rawCum[0].t<=m.t?rawCum[ri].n:0});
window.__rawAll=rawAll;
var scanRows=scans.map(function(sc){var od=null;for(var oi2=0;oi2<odoms.length;oi2++){if(odoms[oi2].t<=sc.rt)od=odoms[oi2];else break}
var pose=Array.isArray(sc.pose)?sc.pose:[0,0,0];
return{t:sc.rt,total:sc.total,nulls:sc.nulls,rmin:sc.rmin,rmax:sc.rmax,x:pose[0],y:pose[1],yaw:pose[2]||0,wz:od?od.wz:0}});
var droppedStale=0;
while(maps.length>2&&maps[0].pts.length>maps[1].pts.length*3&&maps[0].pts.length>1000){maps.shift();droppedStale++}
return{maps:maps,traj:traj,scanRows:scanRows,droppedStale:droppedStale}}
var frames=[],idx=0,playT=0,speed=1,playing=false,raf=0,lastTs=0,scanRows=[],scanIdx=0,droppedStale=0,baseB=null,view={zoom:1,panX:0,panY:0};
var SPEEDS=[0.1,0.25,0.5,1,2];
SPEEDS.forEach(function(sp){var b=document.createElement('button');b.textContent=sp+'x';if(sp===1)b.className='on';
b.onclick=function(){speed=sp;document.querySelectorAll('#speeds button').forEach(function(x){x.className=''});b.className='on'};
document.getElementById('speeds').appendChild(b)});
function fmt(n,d){return n==null||isNaN(n)?'-':Number(n).toFixed(d)}


function drawGyro(ctx, W, H, yaw) {
  yaw = isFinite(yaw) ? yaw : 0; var cx = W - 54, cy = H - 54, r = 30;
  ctx.save(); ctx.fillStyle = 'rgba(13,20,36,.88)'; ctx.beginPath(); ctx.arc(cx, cy, r + 14, 0, 7); ctx.fill();
  ctx.strokeStyle = '#2a3a5f'; ctx.stroke();
  var V = [];
  for (var x of [-1,1]) for (var y of [-1,1]) for (var z of [-1,1]) V.push([x,y,z]);
  var cyaw = Math.cos(yaw), syaw = Math.sin(yaw), tilt = 0.65, ct = Math.cos(tilt), st = Math.sin(tilt);
  var P = V.map(([x,y,z]) => { var x1 = x*cyaw - y*syaw, y1 = x*syaw + y*cyaw;
    var y2 = y1*ct - z*st, z2 = y1*st + z*ct; return [cx + x1*r*0.62, cy - z2*r*0.62 + y2*r*0.18, y2]; });
  var E = [[0,1],[0,2],[0,4],[1,3],[1,5],[2,3],[2,6],[3,7],[4,5],[4,6],[5,7],[6,7]];
  var cols = ['#58a6ff','#2ea043','#e3b341'];
  E.forEach(([a,b],i) => { ctx.strokeStyle = cols[i%3]; ctx.lineWidth = 1.6; ctx.beginPath();
    ctx.moveTo(P[a][0],P[a][1]); ctx.lineTo(P[b][0],P[b][1]); ctx.stroke(); });
  // gravity ball on cube top direction
  var bx = cx + Math.sin(yaw)*r*0.5, by = cy - r*0.72;
  var g = ctx.createRadialGradient(bx-3,by-3,1,bx,by,9); g.addColorStop(0,'#fff'); g.addColorStop(1,'#58a6ff');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx,by,7,0,7); ctx.fill();
  ctx.fillStyle = '#8d9cbd'; ctx.font = '10px sans-serif'; ctx.fillText('IMU', cx-10, cy+r+20); ctx.restore();
}


function draw(){if(!frames.length)return;var fr=frames[idx];
var b=baseB||{mnx:-5,mxx:5,mny:-5,mxy:5};var minX=b.mnx,maxX=b.mxx,minY=b.mny,maxY=b.mxy;
var si3=0;while(si3+1<scanRows.length&&scanRows[si3+1].t<=playT)si3++;scanIdx=si3;
function paint(id,raw){var c=document.getElementById(id);var W=c.clientWidth,H=c.clientHeight;c.width=W;c.height=H;var ctx=c.getContext('2d');
ctx.fillStyle='#0b1220';ctx.fillRect(0,0,W,H);
var s=Math.min(W/Math.max(1,maxX-minX),H/Math.max(1,maxY-minY))*0.95*view.zoom;
var cx=(minX+maxX)/2+view.panX,cy=(minY+maxY)/2+view.panY;
var X=function(x){return W/2+(x-cx)*s},Y=function(y){return H/2-(y-cy)*s};
if(raw){ctx.fillStyle='#e3b341';var all=window.__rawAll||[];var n=fr.rawN||0;
for(var i=0;i<n;i++)ctx.fillRect(X(all[i*2]),Y(all[i*2+1]),1,1)}
else{ctx.fillStyle='#2ea043';fr.pts.forEach(function(p){ctx.fillRect(X(p[0]),Y(p[1]),1,1)});
ctx.strokeStyle='#f0f6fc';ctx.lineWidth=2;ctx.beginPath();fr.walls.forEach(function(w){ctx.moveTo(X(w[0]),Y(w[1]));ctx.lineTo(X(w[2]),Y(w[3]))});ctx.stroke();
ctx.strokeStyle='#f85149';ctx.beginPath();(fr.doorways||[]).forEach(function(w){ctx.moveTo(X(w[0]),Y(w[1]));ctx.lineTo(X(w[2]),Y(w[3]))});ctx.stroke()}
ctx.strokeStyle='#e3b341';ctx.lineWidth=1.5;ctx.beginPath();fr.traj.forEach(function(p,i){i?ctx.lineTo(X(p.x),Y(p.y)):ctx.moveTo(X(p.x),Y(p.y))});ctx.stroke();
if(fr.pose){ctx.fillStyle='#f85149';ctx.beginPath();ctx.arc(X(fr.pose[0]),Y(fr.pose[1]),5,0,7);ctx.fill()}}
paint('cvRaw',true);paint('cv',false);window.__drawVers&&window.__drawVers();var _c=document.getElementById('cv');drawGyro(_c.getContext('2d'),_c.clientWidth,_c.clientHeight,fr.pose?fr.pose[2]:0);var _r=document.getElementById('cvRaw');drawGyro(_r.getContext('2d'),_r.clientWidth,_r.clientHeight,fr.pose?fr.pose[2]:0);
document.getElementById('seek').value=playT;
document.getElementById('info').textContent=playT.toFixed(1)+'s · 原始点'+(fr.rawN||0)+' · 优化点'+fr.pts.length+' 墙'+fr.walls.length+(fr.rebuilt?' · scan重建':'')+' · 地图帧 '+(idx+1)+'/'+frames.length+' · scan帧 '+(scanIdx+1)+'/'+scanRows.length+(droppedStale?' · 已剔除开头旧地图帧×'+droppedStale:'');
var sr=scanRows[scanIdx]||{};
document.getElementById('cur').innerHTML='<b>'+playT.toFixed(1)+'s · scan帧 '+(scanIdx+1)+'/'+scanRows.length+' · 地图帧 '+(idx+1)+'/'+frames.length+'</b><div>位姿 x '+fmt(sr.x,2)+' · y '+fmt(sr.y,2)+' · yaw '+fmt((sr.yaw||0)*57.3,0)+'°</div><div>原始测距 '+sr.total+' 点 · 空值 '+sr.nulls+' · 最近 '+fmt(sr.rmin,2)+'m · 最远 '+fmt(sr.rmax,2)+'m · 转速 '+fmt(sr.wz,2)+' rad/s</div><div>原始点 '+(fr.rawN||0)+' · 优化点云 '+fr.pts.length+' · 墙 '+fr.walls.length+'</div>';
if(window.__builtIdx!==scanIdx){window.__builtIdx=scanIdx;buildRows()}
var box=document.getElementById('rows');box.scrollTop=box.scrollHeight}
function buildRows(){var box=document.getElementById('rows');box.innerHTML='';
scanRows.forEach(function(f,i){if(i>scanIdx)return;
if(i===0||Math.floor(f.t)!==Math.floor(scanRows[i-1].t)){var h=document.createElement('div');h.className='sec';h.textContent='第 '+(Math.floor(f.t)+1)+' 秒';box.appendChild(h)}
var d=document.createElement('div');d.className='row'+(i===scanIdx?' cur':'');
d.innerHTML='<span>#'+(i+1)+' '+f.t.toFixed(1)+'s</span><span>'+f.total+'点 空'+f.nulls+'</span><span>'+fmt(f.rmin,2)+'~'+fmt(f.rmax,2)+'m</span><span>yaw '+fmt(f.yaw*57.3,0)+'°</span>';
d.onclick=function(){seek(f.t)};box.appendChild(d)})}
function frameAt(t){var i=0;while(i+1<frames.length&&frames[i+1].t<=t)i++;return i}
function seek(t){playT=t;idx=frameAt(t);draw()}
function stop(){playing=false;if(raf)cancelAnimationFrame(raf);raf=0;document.getElementById('play').textContent='播放'}
function step(d){stop();idx=Math.min(frames.length-1,Math.max(0,idx+d));playT=frames[idx].t;draw()}
document.getElementById('prev').onclick=function(){step(-1)};
document.getElementById('next').onclick=function(){step(1)};
document.getElementById('play').onclick=function(){if(playing)return stop();
var dur=frames.length?frames[frames.length-1].t:0;
if(playT>=dur)seek(0);
playing=true;document.getElementById('play').textContent='暂停';lastTs=performance.now();
var tick=function(ts){if(!playing)return;playT+=(ts-lastTs)/1000*speed;lastTs=ts;
if(playT>=dur){seek(dur);return stop()}
var i=frameAt(playT);var si4=0;while(si4+1<scanRows.length&&scanRows[si4+1].t<=playT)si4++;if(i!==idx||si4!==scanIdx){idx=i;draw()}else{document.getElementById('seek').value=playT}
raf=requestAnimationFrame(tick)};raf=requestAnimationFrame(tick)};
var isMobile=function(){return window.innerWidth<=760};
function setSeg(opt){document.getElementById('segRaw').className=opt?'':'on';document.getElementById('segOpt').className=opt?'on':'';
var cols=document.querySelectorAll('.col');
cols[0].style.display=isMobile()&&opt?'none':'';
cols[1].style.display=isMobile()&&!opt?'none':'';
draw()}
document.getElementById('segRaw').onclick=function(){setSeg(false)};
document.getElementById('segOpt').onclick=function(){setSeg(true)};
document.getElementById('cur').onclick=function(){if(isMobile())document.getElementById('panel').classList.toggle('open')};
window.addEventListener('resize',function(){setSeg(document.getElementById('segOpt').className==='on')});
document.getElementById('seek').oninput=function(e){seek(Number(e.target.value))};
function fitScale(W,H){var b=baseB||{mnx:-5,mxx:5,mny:-5,mxy:5};return Math.min(W/Math.max(1,b.mxx-b.mnx),H/Math.max(1,b.mxy-b.mny))*0.95}
['cvRaw','cv'].forEach(function(id){var c=document.getElementById(id);
c.addEventListener('wheel',function(e){if(e.pointerType==='touch')return;e.preventDefault();if(!baseB)return;
var W=c.clientWidth,H=c.clientHeight,b=baseB,s0=fitScale(W,H)*view.zoom;
var cx=(b.mnx+b.mxx)/2+view.panX,cy=(b.mny+b.mxy)/2+view.panY;
var wx=cx+(e.offsetX-W/2)/s0,wy=cy-(e.offsetY-H/2)/s0;
view.zoom=Math.min(20,Math.max(0.5,view.zoom*Math.exp(-e.deltaY*0.0012)));
var s1=fitScale(W,H)*view.zoom;
view.panX=wx-(e.offsetX-W/2)/s1-(b.mnx+b.mxx)/2;
view.panY=wy+(e.offsetY-H/2)/s1-(b.mny+b.mxy)/2;draw()},{passive:false});
var drag=null,pointers={},pinch=null;
c.addEventListener('pointerdown',function(e){if(e.pointerType==='touch')return;c.setPointerCapture&&c.setPointerCapture(e.pointerId);pointers[e.pointerId]={x:e.clientX,y:e.clientY,type:e.pointerType};
var ps=Object.values(pointers);
if(ps.length===2){pinch={d:Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y)};drag=null}
else drag={x:e.clientX,y:e.clientY,panX:view.panX,panY:view.panY}});
c.addEventListener('pointermove',function(e){if(e.pointerType==='touch')return;if(!pointers[e.pointerId])return;pointers[e.pointerId]={x:e.clientX,y:e.clientY};
var ps=Object.values(pointers);
if(ps.length===2&&pinch){var d=Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y);
var rect=c.getBoundingClientRect(),mx=(ps[0].x+ps[1].x)/2-rect.left,my=(ps[0].y+ps[1].y)/2-rect.top;
var W=c.clientWidth,H=c.clientHeight,b=baseB||{mnx:-5,mxx:5,mny:-5,mxy:5};
var s0=fitScale(W,H)*view.zoom;
var cx=(b.mnx+b.mxx)/2+view.panX,cy=(b.mny+b.mxy)/2+view.panY;
var wx=cx+(mx-W/2)/s0,wy=cy-(my-H/2)/s0;
view.zoom=Math.min(20,Math.max(0.5,view.zoom*d/Math.max(1,pinch.d)));pinch.d=d;
var s1=fitScale(W,H)*view.zoom;
view.panX=wx-(mx-W/2)/s1-(b.mnx+b.mxx)/2;
view.panY=wy+(my-H/2)/s1-(b.mny+b.mxy)/2;draw();return}
if(!drag)return;var s=fitScale(c.clientWidth,c.clientHeight)*view.zoom;
view.panX=drag.panX-(e.clientX-drag.x)/s;view.panY=drag.panY+(e.clientY-drag.y)/s;draw()});
function endPointer(e){delete pointers[e.pointerId];if(Object.keys(pointers).length<2)pinch=null;drag=null}
c.addEventListener('pointerup',endPointer);
c.addEventListener('pointercancel',endPointer);

c.addEventListener('touchstart',function(e){e.preventDefault();
if(e.touches.length===2){pinch={d:Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY)};drag=null}
else if(e.touches.length===1){drag={x:e.touches[0].clientX,y:e.touches[0].clientY,panX:view.panX,panY:view.panY}}},{passive:false});
c.addEventListener('touchmove',function(e){e.preventDefault();
if(e.touches.length===2&&pinch){var d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
var rect=c.getBoundingClientRect(),mx=(e.touches[0].clientX+e.touches[1].clientX)/2-rect.left,my=(e.touches[0].clientY+e.touches[1].clientY)/2-rect.top;
var W=c.clientWidth,H=c.clientHeight,b=baseB||{mnx:-5,mxx:5,mny:-5,mxy:5};
var s0=fitScale(W,H)*view.zoom,cx=(b.mnx+b.mxx)/2+view.panX,cy=(b.mny+b.mxy)/2+view.panY;
var wx=cx+(mx-W/2)/s0,wy=cy-(my-H/2)/s0;
view.zoom=Math.min(20,Math.max(0.5,view.zoom*d/Math.max(1,pinch.d)));pinch.d=d;
var s1=fitScale(W,H)*view.zoom;
view.panX=wx-(mx-W/2)/s1-(b.mnx+b.mxx)/2;view.panY=wy+(my-H/2)/s1-(b.mny+b.mxy)/2;draw()}
else if(e.touches.length===1&&drag){var s=fitScale(c.clientWidth,c.clientHeight)*view.zoom;
view.panX=drag.panX-(e.touches[0].clientX-drag.x)/s;view.panY=drag.panY+(e.touches[0].clientY-drag.y)/s;draw()}},{passive:false});
c.addEventListener('touchend',function(e){if(e.touches.length<2&&pinch){pinch=null;window.__pinchEnd=Date.now()}if(!e.touches.length)drag=null});
var lastTap=0;
c.addEventListener('touchend',function(e){if(e.changedTouches.length===1&&e.touches.length===0&&Date.now()-(window.__pinchEnd||0)>500){var now=Date.now();if(now-lastTap<300){view.zoom=1;view.panX=0;view.panY=0;draw()}lastTap=now}});
c.addEventListener('dblclick',function(e){if(e.pointerType==='touch')return;view.zoom=1;view.panX=0;view.panY=0;draw()})});
(async function(){try{var buf=raw;if(/\\.zip$/i.test(NAME))buf=await unzipFirst(buf);
var text=(/\\.gz$/i.test(NAME)||new Uint8Array(buf)[0]===0x1f)?await inflate(buf,'gzip'):new TextDecoder().decode(buf);
var r=parse(text);if(!r.maps.length)throw new Error('没解析到帧');
frames=r.maps.map(function(m){m.traj=r.traj.filter(function(p){return p.t<=m.t});return m});
scanRows=r.scanRows;droppedStale=r.droppedStale;
var last=frames[frames.length-1],mnx=1e9,mxx=-1e9,mny=1e9,mxy=-1e9;
last.pts.forEach(function(p){mnx=Math.min(mnx,p[0]);mxx=Math.max(mxx,p[0]);mny=Math.min(mny,p[1]);mxy=Math.max(mxy,p[1])});
baseB=mnx<=mxx?{mnx:mnx,mxx:mxx,mny:mny,mxy:mxy}:{mnx:-5,mxx:5,mny:-5,mxy:5};
idx=frames.length-1;playT=frames[idx].t;document.getElementById('seek').max=frames[idx].t;buildRows();draw();window.__drawVers&&window.__drawVers();
}catch(e){document.getElementById('info').textContent='预览失败：'+e.message}
document.getElementById('loading').style.display='none'})();
</script>
<div id="vers" style="padding:8px 12px;background:#0d1424">
<div style="color:#8d9cbd;font-size:13px;margin:4px 0">建图版本对比（横向滚动）</div>
<div style="display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x mandatory">
<div style="min-width:min(78%,420px);flex:1;scroll-snap-align:start"><div style="color:#e3b341;font-size:12px">v1 原始</div><canvas id="ver0" style="width:100%;height:18dvh;background:#070c17;border-radius:8px"></canvas></div>
<div style="min-width:min(78%,420px);flex:1;scroll-snap-align:start"><div style="color:#2ea043;font-size:12px">v2 落地/融合</div><canvas id="ver1" style="width:100%;height:18dvh;background:#070c17;border-radius:8px"></canvas></div>
<div style="min-width:min(78%,420px);flex:1;scroll-snap-align:start"><div style="color:#58a6ff;font-size:12px">v3 墙面拉直</div><canvas id="ver2" style="width:100%;height:18dvh;background:#070c17;border-radius:8px"></canvas></div>
</div></div>
<script>
window.__drawVers=function(){if(!frames.length)return;var fr=frames[frames.length-1];
function st(pts){var hist=new Array(90).fill(0);for(var i=0;i+1<pts.length;i+=7){var dx=pts[i+1][0]-pts[i][0],dy=pts[i+1][1]-pts[i][1];if(Math.hypot(dx,dy)>0.01&&Math.hypot(dx,dy)<0.3){var a=Math.atan2(dy,dx)*180/Math.PI;a=((a%90)+90)%90;hist[Math.floor(a)]++}}
var best=hist.indexOf(Math.max.apply(null,hist))*Math.PI/180,c=Math.cos(-best),sn=Math.sin(-best),c2=Math.cos(best),s2=Math.sin(best);
return pts.map(function(p){var rx=Math.round((p[0]*c-p[1]*sn)/0.05)*0.05,ry=Math.round((p[0]*sn+p[1]*c)/0.05)*0.05;return[rx*c2-ry*s2,rx*s2+ry*c2]})}
var raw=[];var all=window.__rawAll||[];for(var i=0;i<(fr.rawN||0);i++)raw.push([all[i*2],all[i*2+1]]);
var vs=[raw,fr.pts,st(fr.pts)],cols=['#e3b341','#2ea043','#58a6ff'];
vs.forEach(function(pts,vi){var c=document.getElementById('ver'+vi);if(!c)return;var W=c.clientWidth,H=c.clientHeight;c.width=W;c.height=H;var x=c.getContext('2d');x.fillStyle='#070c17';x.fillRect(0,0,W,H);var sc=Math.min(W,H)/380*55*(window.view?view.zoom:1);x.fillStyle=cols[vi];pts.forEach(function(p){x.fillRect(W/2+(p[0]-(window.view?view.panX:0))*sc,H/2-(p[1]-(window.view?view.panY:0))*sc,1,1)})})};
</script>
</body></html>`;
}
