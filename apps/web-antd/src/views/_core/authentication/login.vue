<script lang="ts" setup>
import { onMounted, ref } from 'vue';
import { Button, Card, Checkbox, Input, message, Modal } from 'ant-design-vue';
import { getCaptchaApi } from '#/api/core/auth'; import { API } from '#/api/hub'; import { withLoading } from '#/api/loading';
import { useAuthStore } from '#/store';
defineOptions({ name: 'Login' });
const authStore = useAuthStore();
const username = ref('cwy'), password = ref(''), captcha = ref(''), captchaSvg = ref(''), captchaId = ref(''), remember = ref(true);
async function loadCaptcha(){ try{ const d=await getCaptchaApi(); captchaId.value=d.captcha_id; captchaSvg.value=d.svg; }catch{} }
async function submit(){
  if(authStore.loginLoading) return;
  try{
    await authStore.authLogin({ username:username.value, password:password.value, captcha:captcha.value, captcha_id:captchaId.value, remember:remember.value });
    if(localStorage.getItem('must_change')){
      localStorage.removeItem('must_change');
      let np='';
      Modal.confirm({ title:'首次登录必须改密码', content:()=>null, onOk:async()=>{
        np=prompt('输入新密码（至少6位）')||'';
        if(np.length<6){ message.error('新密码至少6位'); throw new Error(); }
        const r=await withLoading(()=>fetch(API+'/api/change-password',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+(localStorage.getItem('token')||'')},body:JSON.stringify({new_password:np})}));
        if(r.ok) message.success('密码已修改');
      }});
    }
  }catch(e:any){ message.error(e.message||'登录失败'); loadCaptcha(); }
}
onMounted(loadCaptcha);
</script>
<template>
  <div style="display:flex;justify-content:center;padding:16px">
    <Card title="Personal Cloud Hub 登录" style="width:100%;max-width:380px;margin-top:8vh">
      <Input v-model:value="username" placeholder="账号" style="margin-bottom:12px" />
      <Input.Password v-model:value="password" placeholder="密码" @press-enter="submit" />
      <div style="display:flex;gap:8px;margin-top:12px;align-items:center">
        <Input v-model:value="captcha" placeholder="验证码" style="flex:1" @press-enter="submit" />
        <span v-html="captchaSvg" style="cursor:pointer" title="点击刷新" @click="loadCaptcha"></span>
      </div>
      <Checkbox v-model:checked="remember" style="margin-top:12px">保持登录（30天）</Checkbox>
      <Button type="primary" block  :loading="authStore.loginLoading" :disabled="authStore.loginLoading" style="margin-top:12px" @click="submit">登录</Button>
    </Card>
  </div>
</template>
