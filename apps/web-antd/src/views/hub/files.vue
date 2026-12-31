<script lang="ts" setup>
import { onMounted, ref } from 'vue';
import { Button, Card, Input, message, Modal, Table, Upload } from 'ant-design-vue';
import { API, api, getToken } from '#/api/hub';
const files = ref<any[]>([]);
const busy = ref<Record<string,string>>({}); // id -> 'share'|'del'，按钮转圈防重复点
const shareOpen = ref(false);
const shareUrl = ref('');
const shareName = ref('');
const cols=[{title:'文件名',dataIndex:'name'},{title:'大小',key:'size'},{title:'过期',key:'expires'},{title:'下载',dataIndex:'downloads'},{title:'操作',key:'op',fixed:'right' as const,width:170}];
async function load(){ const r=await api('/api/files'); if(r.ok) files.value=(await r.json()).files; }
async function copyLink(url:string){ try{ await navigator.clipboard.writeText(url); message.success('分享链接已复制'); }catch{ message.warning('复制失败，请手动选中链接复制'); } }
function showShare(url:string,name=''){ shareUrl.value=url; shareName.value=name; shareOpen.value=true; }
async function share(f:any){ if(busy.value[f.id])return; busy.value={...busy.value,[f.id]:'share'}; try{ const r=await api('/api/share/'+f.id,{method:'POST'}); const d=await r.json(); if(d.token) showShare(API+'/f/'+d.token,f.name); else message.error(d.error||'分享失败'); }finally{ const b={...busy.value}; delete b[f.id]; busy.value=b; } }
async function del(f:any){ if(busy.value[f.id])return; busy.value={...busy.value,[f.id]:'del'}; try{ const r=await api('/api/files/'+f.id,{method:'DELETE'}); if(r.ok){ message.success('已删除'); await load(); } else message.error('删除失败'); }finally{ const b={...busy.value}; delete b[f.id]; busy.value=b; } }
async function upload({file,onProgress,onSuccess,onError}:any){
  try{
    const CH=10*1024*1024,total=Math.ceil(file.size/CH)||1;
    const init=await (await api('/api/upload/init',{loading:false,method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:file.name,size:file.size})})).json();
    if(init.error) throw new Error(init.error);
    const parts:any[]=[];
    for(let i=0;i<total;i++){
      const blob=file.slice(i*CH,(i+1)*CH);
      const part=await new Promise<any>((res,rej)=>{ const xhr=new XMLHttpRequest();
        xhr.open('POST',API+'/api/upload/part?key='+encodeURIComponent(init.key)+'&upload_id='+encodeURIComponent(init.upload_id)+'&part='+(i+1));
        xhr.setRequestHeader('Authorization','Bearer '+getToken());
        xhr.upload.onprogress=(e:any)=>{ if(e.lengthComputable) onProgress({percent:Math.round((i*CH+e.loaded)/file.size*100)}); };
        xhr.onload=()=>xhr.status<300?res(JSON.parse(xhr.responseText)):rej(new Error(xhr.responseText));
        xhr.onerror=rej; xhr.send(blob); });
      parts.push(part);
    }
    const done=await (await api('/api/upload/complete',{loading:false,method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:init.id,key:init.key,upload_id:init.upload_id,name:file.name,size:file.size,mime:file.type,parts})})).json();
    if(done.error) throw new Error(done.error);
    onProgress({percent:100}); onSuccess(done); showShare(API+'/f/'+done.token,file.name); load();
  }catch(e:any){ message.error(e.message||'上传失败'); onError(e); }
}
onMounted(load);
</script>
<template>
  <div style="padding:16px">
    <Card title="上传文件">
      <Upload.Dragger :custom-request="upload" multiple>
        <p>点击或拖拽文件到这里上传</p><p>md/html 分享链接预览渲染，zip 等下载，默认3天过期</p>
      </Upload.Dragger>
    </Card>
    <Card title="文件列表" style="margin-top:12px">
      <Table :data-source="files" :columns="cols" row-key="id" size="small" :pagination="false" :scroll="{x:720}">
        <template #bodyCell="{column,record}">
          <template v-if="column.key==='size'">{{(record.size/1024).toFixed(1)}} KB</template>
          <template v-if="column.key==='expires'">{{new Date(record.expires_at*1000).toLocaleString()}}</template>
          <template v-if="column.key==='op'"><Button size="small" :loading="busy[record.id]==='share'" :disabled="!!busy[record.id]" @click="share(record)">分享链接</Button> <Button size="small" danger :loading="busy[record.id]==='del'" :disabled="!!busy[record.id]" @click="del(record)">删除</Button></template>
        </template>
      </Table>
    </Card>
    <Modal v-model:open="shareOpen" title="分享链接" :footer="null" :width="560">
      <p v-if="shareName" style="margin:0 0 8px;word-break:break-all">{{shareName}}</p>
      <Input :value="shareUrl" readonly @focus="(e:any)=>e.target.select()" />
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
        <Button @click="shareOpen=false">关闭</Button>
        <Button :href="shareUrl" target="_blank">打开链接</Button>
        <Button type="primary" @click="copyLink(shareUrl)">复制链接</Button>
      </div>
      <p style="margin:8px 0 0;color:#888;font-size:12px">链接默认 3 天过期；每次点击「分享链接」会生成新链接，旧链接失效。</p>
    </Modal>
  </div>
</template>
