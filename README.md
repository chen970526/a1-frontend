# A1 前端（Personal Cloud Hub + A1 建图预览）

完整 vben 工程（Vue3 + Vite + Ant Design Vue），A1 页面在 `apps/web-antd/src/views/hub/`，实时录制页 JS 在 `realtime/`。

## 本地启动
环境：Node 24（见 .node-version）、pnpm。`.npmrc` 已配 npmmirror 镜像 + `node-linker=hoisted`（外置硬盘 exFAT 不支持 symlink，必须 hoisted）。

```powershell
corepack enable
pnpm install
pnpm dev
```
浏览器打开终端输出的地址（默认 http://localhost:5173）。

## 数据走向
- 登录/查询走线上：`apps/web-antd/.env` 的 `VITE_API_BASE` 指向线上 Worker，vite 代理 `/api` 同样指向线上。
- 算法走本地：vite 代理 `/fuse` → `http://127.0.0.1:8000`，需先启动 a1-algorithm 仓的 local_api。
- 内置示例数据 `public/a1-imu/*.json.gz` 未入仓（二进制），线上站有；本地预览上传自己的 {imu,a1}.json 即可。

提交规范见 docs/commit-convention.md。
