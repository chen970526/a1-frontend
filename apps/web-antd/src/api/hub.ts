import { withLoading } from './loading';

export const API = (import.meta.env.VITE_API_BASE as string) || 'https://personal-cloud-hub-api.chenweiyuan97.workers.dev';
export function getToken(){return localStorage.getItem('token')||''}

/**
 * 统一请求入口：默认显示全局 loading。
 * opts.loading === false 时静默（上传 init/complete 用进度条、后台 refresh）。
 */
export async function api(path:string,opts:any={}){
  let retried=false;
  const run = async ():Promise<Response> => {
    const r=await fetch(API+path,{...opts,headers:{...(opts.headers||{}),Authorization:'Bearer '+getToken()}});
    if(r.status===401 && !retried){retried=true;const ok=await tryRefresh();if(ok)return run()}
    return r;
  };
  return opts.loading===false ? run() : withLoading(run);
}

let refreshPromise:Promise<boolean>|null=null;
export function tryRefresh(){ if(!refreshPromise) refreshPromise=doRefresh().finally(()=>{refreshPromise=null}); return refreshPromise; }
async function doRefresh(){
  const rt=localStorage.getItem('refresh_token');if(!rt)return false;
  const r=await fetch(API+'/api/refresh',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({refresh_token:rt})});
  if(!r.ok)return false;const d=await r.json();
  localStorage.setItem('token',d.token);localStorage.setItem('refresh_token',d.refresh_token);return true;
}
