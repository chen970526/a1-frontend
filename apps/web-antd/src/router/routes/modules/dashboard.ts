import type { RouteRecordRaw } from 'vue-router';
const routes: RouteRecordRaw[] = [
  { name:'Dashboard', path:'/dashboard', component:()=>import('#/views/hub/dashboard.vue'),
    meta:{ icon:'lucide:layout-dashboard', order:1, title:'仪表盘', affixTab:true } },
  { name:'Files', path:'/files', component:()=>import('#/views/hub/files.vue'),
    meta:{ icon:'lucide:upload', order:2, title:'上传文件' } },
  { name:'A1Data', path:'/a1-data', component:()=>import('#/views/hub/a1-data.vue'),
    meta:{ icon:'lucide:radar', order:3, title:'A1数据' } },
  { name:'A1ImuData', path:'/a1-imu-data', component:()=>import('#/views/hub/a1-imu-data.vue'),
    meta:{ icon:'lucide:compass', order:4, title:'A1 IMU数据' } },
  { name:'A1Demo', path:'/a1-demo', component:()=>import('#/views/hub/A1Demo.vue'),
    meta:{ icon:'lucide:radar', order:5, title:'A1 Demo' } },
  { name:'AuditLog', path:'/audit-log', component:()=>import('#/views/hub/audit-log.vue'),
    meta:{ icon:'lucide:scroll-text', order:6, title:'操作日志' } },
  { name:'SystemLog', path:'/system-log', component:()=>import('#/views/hub/system-log.vue'),
    meta:{ icon:'lucide:activity', order:7, title:'系统日志' } },
];
export default routes;
