<script lang="ts" setup>
import { onMounted, ref } from 'vue';
import { Button, Card, Select, Table, Tag } from 'ant-design-vue';
import { api } from '#/api/hub';
const items=ref<any[]>([]),total=ref(0),page=ref(1),action=ref('');
const names:any={login_success:'登录成功',login_fail:'登录失败',logout:'退出',change_password:'改密',upload:'上传',delete:'删除',share:'分享',cron_cleanup:'定时清理'};
async function load(){const r=await api(`/api/logs/audit?page=${page.value}&size=20&action=${action.value}`);if(r.ok){const d=await r.json();items.value=d.items;total.value=d.total}}
onMounted(load);
</script>
<template><div style="padding:12px"><Card size="small" title="操作日志">
<template #extra><Select v-model:value="action" style="width:140px" @change="page=1;load()" :options="[{value:'',label:'全部动作'},...Object.entries(names).map(([value,label])=>({value,label}))]"/></template>
<Table :data-source="items" size="small" row-key="id" :scroll="{x:760}"
 :pagination="{current:page,total,pageSize:20,showTotal:(t:number)=>`共 ${t} 条`,onChange:(p:number)=>{page=p;load()}}"
 :columns="[{title:'时间',key:'t',width:170},{title:'用户',dataIndex:'username',width:90},{title:'动作',key:'a',width:110},{title:'详情',dataIndex:'detail',ellipsis:true},{title:'IP哈希',dataIndex:'ip_hash',ellipsis:true,width:180}]">
<template #bodyCell="{column,record}">
<template v-if="column.key==='t'">{{new Date(record.created_at*1000).toLocaleString()}}</template>
<template v-if="column.key==='a'"><Tag :color="record.action==='login_fail'?'red':record.action==='delete'?'orange':'blue'">{{names[record.action]||record.action}}</Tag></template>
</template></Table></Card></div></template>
