<script lang="ts" setup>
import { onMounted, ref } from 'vue';
import { Alert, Card, Col, Row, Table, Tag } from 'ant-design-vue';
import { api } from '#/api/hub';
const d=ref<any>({items:[],login_locks:[],cron:[]}),page=ref(1);
async function load(){const r=await api(`/api/logs/system?page=${page.value}&size=20`);if(r.ok)d.value=await r.json()}
onMounted(load);
</script>
<template><div style="padding:12px">
<Row :gutter="[12,12]">
<Col :xs="24" :md="12"><Card size="small" title="登录失败 / 锁定">
<Alert v-if="(d.login_locks||[]).some((x:any)=>x.locked_until*1000>Date.now())" type="warning" message="有 IP 处于锁定中" show-icon style="margin-bottom:8px"/>
<Table :data-source="d.login_locks||[]" size="small" :pagination="false" :scroll="{x:420}"
 :columns="[{title:'IP哈希',dataIndex:'ip_hash',ellipsis:true},{title:'失败次数',dataIndex:'fails'},{title:'锁定至',key:'l'}]">
<template #bodyCell="{column,record}"><template v-if="column.key==='l'"><Tag v-if="record.locked_until*1000>Date.now()" color="red">{{new Date(record.locked_until*1000).toLocaleTimeString()}}</Tag><span v-else>-</span></template></template>
</Table></Card></Col>
<Col :xs="24" :md="12"><Card size="small" title="Cron 清理记录">
<Table :data-source="d.cron||[]" size="small" :pagination="false" :columns="[{title:'时间',key:'t'},{title:'详情',dataIndex:'detail'}]">
<template #bodyCell="{column,record}"><template v-if="column.key==='t'">{{new Date(record.created_at*1000).toLocaleString()}}</template></template>
</Table></Card></Col></Row>
<Card size="small" title="访问日志" style="margin-top:12px">
<Table :data-source="d.items||[]" size="small" :scroll="{x:760}"
 :pagination="{current:page,total:d.total||0,pageSize:20,showTotal:(t:number)=>`共 ${t} 条`,onChange:(p:number)=>{page=p;load()}}"
 :columns="[{title:'时间',key:'t',width:170},{title:'文件',dataIndex:'path',ellipsis:true},{title:'来源',dataIndex:'referer',ellipsis:true},{title:'国家',dataIndex:'country',width:80},{title:'IP哈希',dataIndex:'ip_hash',ellipsis:true,width:160}]">
<template #bodyCell="{column,record}"><template v-if="column.key==='t'">{{new Date(record.created_at*1000).toLocaleString()}}</template></template>
</Table></Card></div></template>
