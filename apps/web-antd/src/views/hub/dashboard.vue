<script lang="ts" setup>
import { computed, nextTick, onMounted, ref } from 'vue';
import { Alert, Badge, Card, Col, Progress, Row, Statistic, Table } from 'ant-design-vue';
import { api } from '#/api/hub';
const s=ref<any>({}); const info=ref<any>({}); const filter=ref('all');
const fmt=(b:number)=>b>1073741824?(b/1073741824).toFixed(2)+' GB':(b/1048576).toFixed(1)+' MB';
const time=(t:number)=>t?new Date(t*1000).toLocaleString():'-';
// merge duplicates
const hot=computed(()=>{const m=new Map();for(const f of s.value.hot_files||[]){const e=m.get(f.name)||{name:f.name,downloads:0,size:f.size,n:0};e.downloads+=f.downloads||0;e.n++;m.set(f.name,e)}return [...m.values()].sort((a,b)=>b.downloads-a.downloads)});
const ranking=computed(()=>{const m=new Map();for(const x of s.value.visit_ranking||[]){const k=x.city?`${x.city}|${x.region||''}|${x.country||''}`:'未知';const e=m.get(k)||{city:x.city||'',region:x.region||'',country:x.country||'',c:0,uv:0};e.c+=x.c||0;e.uv+=x.uv||0;m.set(k,e)}return [...m.values()].sort((a,b)=>b.c-a.c)});
const countries=computed(()=>{const m=new Map();for(const x of s.value.countries||[]){const k=x.country||'未知';m.set(k,(m.get(k)||0)+(x.c||0))}return [...m].map(([country,c])=>({country,c})).sort((a,b)=>b.c-a.c)});
const detail=computed(()=>{const a=(s.value.visit_recent||[]).map((x:any)=>({...x,src:'分享'}));const b=(s.value.recent||[]).map((x:any)=>({...x,src:'访问'}));const seen=new Set();const all=[...a,...b].sort((x,y)=>y.created_at-x.created_at).filter(x=>{const k=x.created_at+'|'+x.path;if(seen.has(k))return false;seen.add(k);return true});return filter.value==='geo'?all.filter(x=>x.city):filter.value==='unknown'?all.filter(x=>!x.city):all});
function setRem(){const w=window.innerWidth;document.documentElement.style.fontSize=Math.min(18,Math.max(12,w/90))+'px'}
const fs=(r=0.75)=>Math.round(parseFloat(getComputedStyle(document.documentElement).fontSize||'16')*r);
function loadScript(src:string){return new Promise(res=>{const sc=document.createElement('script');sc.src=src;sc.onload=()=>res(true);sc.onerror=()=>res(false);document.head.appendChild(sc)})}
async function loadEcharts():Promise<any>{if(!(window as any).echarts)await loadScript('/echarts.min.js');if((window as any).echarts&&!(window as any).__world)await loadScript('/world.js?v=1').then(()=>{(window as any).__world=1});return (window as any).echarts}
function bar(el:string,data:any[],color='#1677ff'){const d=document.getElementById(el);if(!d||!(window as any).echarts)return;const c=(window as any).echarts.init(d);c.setOption({tooltip:{textStyle:{fontSize:fs()},formatter:(p:any)=>data[p.dataIndex][0]+': '+p.value},grid:{left:8,right:44,top:10,bottom:28,containLabel:true},xAxis:{type:'value',axisLabel:{margin:8,fontSize:fs()}},yAxis:{type:'category',inverse:true,data:data.map(x=>x[0]),axisLabel:{width:fs(7),overflow:'truncate',ellipsis:'…',fontSize:fs()}},series:[{type:'bar',data:data.map(x=>x[1]),itemStyle:{color,borderRadius:4},label:{show:true,position:'right',fontSize:fs()}}]})}

const COORDS:any={'洛杉矶':[-118.24,34.05],'Los Angeles':[-118.24,34.05],'加州':[-119.42,37.2],'California':[-119.42,37.2],'US':[-98.58,39.83],'CN':[104.2,35.86],'中国':[104.2,35.86],'佛山':[113.12,23.02],'广州':[113.26,23.13],'深圳':[114.06,22.55],'北京':[116.4,39.9],'上海':[121.47,31.23],'香港':[114.17,22.32],'HK':[114.17,22.32],'JP':[138.25,36.2],'日本':[138.25,36.2],'SG':[103.82,1.35],'新加坡':[103.82,1.35]};
function mapChart(ec:any){const d=document.getElementById('worldmap');if(!d||!ec.getMap||!ec.getMap('world'))return;const pts=ranking.value.filter((x:any)=>x.city).map((x:any)=>{const c=COORDS[x.city]||COORDS[x.region]||COORDS[x.country];return c?{name:x.city,value:[...c,x.c]}:null}).filter(Boolean);ec.init(d).setOption({tooltip:{formatter:(p:any)=>p.name+': '+(p.value?p.value[2]:'')},geo:{map:'world',roam:false,aspectScale:0.75,layoutCenter:['50%','50%'],layoutSize:'100%',itemStyle:{areaColor:'#eef1f6',borderColor:'#c9d2e0'},emphasis:{itemStyle:{areaColor:'#dbe7ff'},label:{show:false}}},series:[{type:'effectScatter',coordinateSystem:'geo',data:pts,symbolSize:(v:any)=>Math.min(46,18+Math.log10(v[2]+1)*14),rippleEffect:{brushType:'stroke'},itemStyle:{color:'rgba(235,47,150,.88)'},label:{show:true,formatter:(p:any)=>p.name+'\n'+p.value[2],color:'#fff',fontSize:fs(),fontWeight:'bold',backgroundColor:'rgba(235,47,150,.88)',borderRadius:8,padding:[4,8],position:'top'}}]})}
async function draw(){setRem();await nextTick();const ec=await loadEcharts();if(!ec)return;
 const t=document.getElementById('trend');if(t){ec.init(t).setOption({tooltip:{trigger:'axis',textStyle:{fontSize:fs()}},grid:{left:40,right:20,top:30,bottom:30},xAxis:{type:'category',axisLabel:{fontSize:fs()},data:(s.value.trend||[]).map((x:any)=>x.date)},yAxis:{type:'value',axisLabel:{fontSize:fs()}},series:[{type:'line',smooth:true,data:(s.value.trend||[]).map((x:any)=>x.views),label:{show:true,fontSize:fs()},itemStyle:{color:'#1677ff'},areaStyle:{color:'rgba(22,119,255,.12)'}}]})}
 const st=document.getElementById('storage');if(st){const used=s.value.storage_bytes||0,lim=s.value.storage_limit||10737418240;ec.init(st).setOption({title:{text:fmt(used),left:'center',top:'42%',textStyle:{fontSize:fs(0.95)}},series:[{type:'pie',radius:['58%','82%'],center:['50%','50%'],label:{show:false},data:[{value:used,name:'已用',itemStyle:{color:'#1677ff'}},{value:Math.max(0,lim-used),name:'剩余',itemStyle:{color:'#f0f0f0'}}]}]})}
 bar('types',(s.value.file_types||[]).map((x:any)=>['.'+x.type+' ×'+x.count,+(x.size/1048576).toFixed(1)]),'#52c41a');
 mapChart(ec);
 bar('rank',ranking.value.map(x=>[x.city?`${x.city}·${x.region||''}·${x.country||''}`:'未知城市',x.c]),'#eb2f96');
 bar('country',countries.value.map(x=>[x.country,x.c]));
 bar('referer',(s.value.referers||[]).map((x:any)=>[String(x.referer||'').replace(/^https?:\/\//,'').replace(/\/$/,'').replace('personal-cloud-hub.pages.dev','本站').replace('l.meta.ai','Meta'),x.c]),'#722ed1');
}
onMounted(async()=>{const [r,r2]=await Promise.all([api('/api/stats'),api('/api/system/info')]);if(r.ok)s.value=await r.json();if(r2.ok)info.value=await r2.json();draw();window.addEventListener('resize',draw)});
</script>
<template>
<div style="padding:12px">
<Alert v-if="s.warn" type="warning" message="存储超过8GB预警线" show-icon style="margin-bottom:12px"/>
<Row :gutter="[12,12]">
<Col :xs="12" :md="4"><Card size="small"><Statistic title="今日访问" :value="s.today_views||0"/></Card></Col>
<Col :xs="12" :md="4"><Card size="small"><Statistic title="今日UV" :value="s.today_uv||0"/></Card></Col>
<Col :xs="12" :md="4"><Card size="small"><Statistic title="文件数" :value="s.file_count||0"/></Card></Col>
<Col :xs="12" :md="4"><Card size="small"><Statistic title="已用存储" :value="fmt(s.storage_bytes||0)"/></Card></Col>
<Col :xs="12" :md="4"><Card size="small"><Statistic title="总下载" :value="s.total_downloads||0"/></Card></Col>
<Col :xs="12" :md="4"><Card size="small"><Statistic title="今日登录失败" :value="s.login_fails_today||0"/></Card></Col>
</Row>
<Row :gutter="[12,12]" style="margin-top:12px">
<Col :xs="24" :md="14"><Card size="small" title="近14天访问趋势" style="height:100%"><div id="trend" style="height:260px"></div></Card></Col>
<Col :xs="24" :md="10"><Card size="small" title="服务状态" style="height:100%">
<div v-for="v in (info.services||[])" :key="v.name" style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f0f0f0"><span><Badge :status="v.status==='ok'?'success':'error'"/> {{v.name}}</span><span style="color:#888;font-size:12px">{{v.detail}}<template v-if="v.latency_ms"> · {{v.latency_ms}}ms</template></span></div>
<div style="margin-top:8px;color:#888;font-size:12px">版本 v{{info.version||'-'}} · 节点 {{info.colo||'-'}} {{info.city||''}} {{info.country||''}} · 部署 {{time(info.deployed_at)}}</div>
</Card></Col></Row>
<Row :gutter="[12,12]" style="margin-top:12px">
<Col :xs="24"><Card size="small" title="访问地域分布（IP定位）">
<div id="worldmap" style="height:420px;width:100%"></div><Row :gutter="[12,12]"><Col :xs="24" :md="8"><div style="font-size:12px;color:#888">城市排名（未知已合并）</div><div id="rank" style="height:220px"></div></Col>
<Col :xs="24" :md="8"><div style="font-size:12px;color:#888">国家/地区</div><div id="country" style="height:220px"></div></Col>
<Col :xs="24" :md="8"><div style="font-size:12px;color:#888">访问来源</div><div id="referer" style="height:220px"></div></Col></Row>
<div style="color:#888;font-size:12px">注：地图粉色气泡为 IP 定位城市（坐标按城市/国家中心近似）；新访问带省市，旧数据合并为未知。</div>
</Card></Col></Row>
<Row :gutter="[12,12]" style="margin-top:12px">
<Col :xs="24" :md="12"><Card size="small" title="热门文件（同名已合并）" style="height:100%">
<Table :data-source="hot" size="small" :pagination="false" row-key="name" :columns="[{title:'文件',dataIndex:'name',ellipsis:true},{title:'下载',dataIndex:'downloads'},{title:'链接数',dataIndex:'n'},{title:'大小',key:'s'}]"><template #bodyCell="{column,record}"><template v-if="column.key==='s'">{{fmt(record.size)}}</template></template></Table>
</Card></Col>
<Col :xs="24" :md="12"><Card size="small" title="存储 / 文件类型 / 即将过期" style="height:100%">
<Row><Col :span="8"><div id="storage" style="height:180px"></div><div style="text-align:center;font-size:12px;color:#888">免费10GB · {{info.quota?.note||''}}</div></Col>
<Col :span="16"><div id="types" style="height:180px"></div></Col></Row>
<div style="font-size:12px;margin-top:8px">即将过期（24h）：<template v-if="(s.expiring||[]).length"><span v-for="f in s.expiring" :key="f.name">{{f.name}}（{{time(f.expires_at)}}） </span></template><span v-else style="color:#888">无</span></div>
<div style="color:#888;font-size:12px">R2 A类 100万/月 · B类 1000万/月 · Workers 10万请求/天</div>
</Card></Col></Row>
<Card size="small" title="访问明细（分享+最近已合并去重）" style="margin-top:12px">
<div style="margin-bottom:8px"><a @click="filter='all'">全部</a> · <a @click="filter='geo'">带定位</a> · <a @click="filter='unknown'">未知位置</a></div>
<Table :data-source="detail" size="small" :pagination="{pageSize:15}" :scroll="{x:760}" :columns="[{title:'时间',key:'t'},{title:'文件',dataIndex:'path',ellipsis:true},{title:'城市',dataIndex:'city'},{title:'地区',dataIndex:'region'},{title:'国家',dataIndex:'country'},{title:'来源',dataIndex:'referer',ellipsis:true}]"><template #bodyCell="{column,record}"><template v-if="column.key==='t'">{{time(record.created_at)}}</template></template></Table>
</Card>
</div>
</template>
