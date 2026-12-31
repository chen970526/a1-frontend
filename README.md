# a1-frontend
A1 室内扫描前端：Personal Cloud Hub 的 A1 页面 + ESP32 实时录制页 JS。
- src/views/：a1-imu-data.vue（IMU 数据列表/预览/版本对比）、a1-3d.ts（2D/3D 共享组件）、a1-imu-share.ts（分享页生成）、a1-data.vue、a1-share.ts、manhattan.js
- realtime/：v7-live.js（V7 实时建图）、a1-view.js（录制页左右布局视图）
本地启动：本仓为页面源码，完整工程为 Vben（Vue3+Vite+Ant Design Vue）；在 vben/apps/web-antd 下 pnpm install 后 pnpm dev，代理 target 在 vite.config.ts 指向后端 Worker。国内镜像：pnpm config set registry https://registry.npmmirror.com；外置硬盘 exFAT 需 .npmrc 写 node-linker=hoisted。
配置：API 地址走工程内 #/api/hub，不在本仓硬编码密钥。
