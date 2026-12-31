<template>
<a-card title="A1 室内空间扫描 · Demo（静态演示）">
<p style="color:#888;margin-top:0">手持 360° 2D LiDAR 走一圈，实时生成二维户型图。当前为静态演示数据，后续接入真实扫描。</p>
<div style="overflow-x:auto"><canvas ref="cv" width="900" height="560" style="width:100%;min-width:320px;background:#0b1220;border-radius:12px"></canvas></div>
<div style="margin-top:12px;display:flex;gap:16px;flex-wrap:wrap">
<a-statistic title="扫描点" :value="points"/><a-statistic title="墙线段" :value="walls"/>
<a-statistic title="覆盖面积" value="约 86 ㎡"/><a-statistic title="状态" value="演示中"/></div>
</a-card></template>
<script setup>
import {ref,onMounted,onUnmounted} from 'vue';import {Card as ACard,Statistic as AStatistic} from 'ant-design-vue';
const cv=ref(null),points=ref(0),walls=ref(24);let raf,angle=0;
// room outline (static demo floorplan)
const outline=[[120,90],[520,90],[520,260],[760,260],[760,470],[120,470],[120,90]];
const inner=[[[520,90],[520,260]],[[300,260],[520,260]],[[300,90],[300,260]],[[120,330],[380,330]]];
const pose=[330,300];
function draw(){
 const c=cv.value;if(!c)return;const x=c.getContext('2d');
 x.fillStyle='#0b1220';x.fillRect(0,0,900,560);
 x.strokeStyle='rgba(56,189,248,.12)';for(let i=0;i<900;i+=40){x.beginPath();x.moveTo(i,0);x.lineTo(i,560);x.stroke()}for(let i=0;i<560;i+=40){x.beginPath();x.moveTo(0,i);x.lineTo(900,i);x.stroke()}
 // sweep
 const g=x.createConicGradient?null:null;
 x.save();x.translate(pose[0],pose[1]);x.rotate(angle);
 const grad=x.createLinearGradient(0,0,420,0);grad.addColorStop(0,'rgba(56,189,248,.35)');grad.addColorStop(1,'rgba(56,189,248,0)');
 x.fillStyle=grad;x.beginPath();x.moveTo(0,0);x.arc(0,0,420,-0.18,0.18);x.closePath();x.fill();x.restore();
 // walls
 x.strokeStyle='#38bdf8';x.lineWidth=3;x.shadowColor='#38bdf8';x.shadowBlur=8;
 x.beginPath();outline.forEach((p,i)=>i?x.lineTo(p[0],p[1]):x.moveTo(p[0],p[1]));x.stroke();
 inner.forEach(([a,b])=>{x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(b[0],b[1]);x.stroke()});
 x.shadowBlur=0;
 // points along walls
 let n=0;x.fillStyle='#7dd3fc';
 const seg=(a,b)=>{for(let t=0;t<=1;t+=0.02){const px=a[0]+(b[0]-a[0])*t,py=a[1]+(b[1]-a[1])*t;
   const d=Math.atan2(py-pose[1],px-pose[0]);let diff=Math.abs(((d-angle)%(Math.PI*2)+Math.PI*3)%(Math.PI*2)-Math.PI);
   if(diff<2.6){x.fillRect(px-1.5,py-1.5,3,3);n++}}};
 for(let i=0;i<outline.length-1;i++)seg(outline[i],outline[i+1]);inner.forEach(([a,b])=>seg(a,b));
 points.value=n;
 // pose
 x.fillStyle='#f59e0b';x.beginPath();x.arc(pose[0],pose[1],7,0,7);x.fill();
 x.strokeStyle='#f59e0b';x.beginPath();x.moveTo(pose[0],pose[1]);x.lineTo(pose[0]+Math.cos(angle)*34,pose[1]+Math.sin(angle)*34);x.stroke();
 x.fillStyle='#e2e8f0';x.font='14px system-ui';x.fillText('客厅',180,200);x.fillText('卧室',600,380);x.fillText('厨房',380,160);
 angle+=0.02;raf=requestAnimationFrame(draw);
}
onMounted(draw);onUnmounted(()=>cancelAnimationFrame(raf));
</script>
