<template>
  <main class="auth-page login">
    <StationBrandPanel />
    <section class="auth-content" aria-labelledby="login-title">
      <el-form ref="loginRef" :model="loginForm" :rules="loginRules" class="auth-form" label-position="top" @submit.prevent="handleLogin">
        <h2 id="login-title">登录工作台</h2>
        <el-form-item v-if="tenantEnabled" prop="tenantId" label="站点">
          <el-select v-model="loginForm.tenantId" filterable placeholder="请选择站点" size="large">
            <el-option v-for="item in tenantList" :key="item.tenantId" :label="item.companyName" :value="item.tenantId" />
          </el-select>
        </el-form-item>
        <el-form-item prop="username" label="账号">
          <el-input v-model="loginForm.username" size="large" autocomplete="username" placeholder="账号" />
        </el-form-item>
        <el-form-item prop="password" label="密码">
          <el-input v-model="loginForm.password" type="password" size="large" autocomplete="current-password" placeholder="密码" show-password />
        </el-form-item>
        <el-form-item v-if="captchaEnabled" prop="code" label="验证码">
          <div class="auth-verification">
            <el-input v-model="loginForm.code" size="large" autocomplete="off" placeholder="验证码" />
            <button type="button" class="auth-captcha" aria-label="刷新验证码" @click="getCode">
              <img v-if="codeUrl" :src="codeUrl" alt="验证码图片" />
              <span v-else>获取验证码</span>
            </button>
          </div>
        </el-form-item>
        <el-checkbox v-model="loginForm.rememberMe" class="auth-remember">记住账号</el-checkbox>
        <el-button :loading="loading" type="primary" native-type="submit" class="auth-submit">{{ loading ? '登录中…' : '登录' }}</el-button>
        <router-link v-if="register" class="auth-link" to="/register">注册账号</router-link>
        <details class="auth-other">
          <summary>其他登录方式</summary>
          <div class="auth-providers">
            <el-button v-for="provider in providers" :key="provider.id" circle :title="provider.label" :aria-label="provider.label" @click="doSocialLogin(provider.id)">
              <svg-icon :icon-class="provider.id" />
            </el-button>
          </div>
        </details>
      </el-form>
    </section>
  </main>
</template>

<script setup lang="ts">
import { getCodeImg, getTenantList } from '@/api/login';
import StationBrandPanel from '@/components/StationBrandPanel.vue';
import { authBinding } from '@/api/system/social/auth';
import { useUserStore } from '@/store/modules/user';
import { LoginData, TenantVO } from '@/api/types';
import { to } from 'await-to-js';
import { HttpStatus } from '@/enums/RespEnum';

const userStore = useUserStore();
const router = useRouter();
const providers = [
  { id: 'wechat', label: '微信登录' }, { id: 'maxkey', label: 'MaxKey 登录' },
  { id: 'topiam', label: 'TopIam 登录' }, { id: 'gitee', label: 'Gitee 登录' },
  { id: 'github', label: 'GitHub 登录' }
];

const loginForm = ref<LoginData>({
  tenantId: '',
  username: '',
  password: '',
  rememberMe: false,
  code: '',
  uuid: ''
} as LoginData);

const loginRules: ElFormRules = {
  tenantId: [{ required: true, trigger: 'blur', message: '请输入您的租户编号' }],
  username: [{ required: true, trigger: 'blur', message: '请输入您的账号' }],
  password: [{ required: true, trigger: 'blur', message: '请输入您的密码' }],
  code: [{ required: true, trigger: 'change', message: '请输入验证码' }]
};

const codeUrl = ref('');
const loading = ref(false);
// 验证码开关
const captchaEnabled = ref(false);
// 租户开关
const tenantEnabled = ref(true);

// 注册开关
const register = ref(false);
const redirect = ref(undefined);
const loginRef = ref<ElFormInstance>();
// 租户列表
const tenantList = ref<TenantVO[]>([]);

watch(
  () => router.currentRoute.value,
  (newRoute: any) => {
    redirect.value = newRoute.query && newRoute.query.redirect;
  },
  { immediate: true }
);

const handleLogin = async () => {
  if (loading.value || !loginRef.value) return;
  const valid = await loginRef.value.validate().catch(() => false);
  if (!valid) return;
  loading.value = true;
  try {
    const [err] = await to(userStore.login(loginForm.value));
    if (err) {
      if (captchaEnabled.value) {
        await getCode();
      }
      return;
    }
    if (loginForm.value.rememberMe) {
      localStorage.setItem('tenantId', String(loginForm.value.tenantId));
      localStorage.setItem('username', loginForm.value.username);
      localStorage.setItem('rememberMe', 'true');
    } else {
      for (const key of ['tenantId', 'username', 'rememberMe']) localStorage.removeItem(key);
    }
    await router.push(redirect.value || '/');
  } finally {
    loading.value = false;
  }
};

/**
 * 获取验证码
 */
const getCode = async () => {
  const res = await getCodeImg();
  const { data } = res;
  captchaEnabled.value = data.captchaEnabled === undefined ? true : data.captchaEnabled;
  if (captchaEnabled.value) {
    codeUrl.value = 'data:image/gif;base64,' + data.img;
    loginForm.value.uuid = data.uuid;
  }
};

const getLoginData = () => {
  localStorage.removeItem('password');
  if (localStorage.getItem('rememberMe') !== 'true') return;
  loginForm.value.tenantId = localStorage.getItem('tenantId') || loginForm.value.tenantId;
  loginForm.value.username = localStorage.getItem('username') || '';
  loginForm.value.rememberMe = true;
};

/**
 * 获取租户列表
 */
const initTenantList = async () => {
  const { data } = await getTenantList();
  tenantEnabled.value = data.tenantEnabled === undefined ? true : data.tenantEnabled;
  if (tenantEnabled.value) {
    tenantList.value = data.voList;
    if (tenantList.value.length && !tenantList.value.some(item => item.tenantId === loginForm.value.tenantId)) {
      loginForm.value.tenantId = tenantList.value[0].tenantId;
    }
  }
};

/**
 * 第三方登录
 * @param type
 */
const doSocialLogin = (type: string) => {
  authBinding(type).then((res: any) => {
    if (res.code === HttpStatus.SUCCESS) {
      // 获取授权地址跳转
      window.location.href = res.data;
    } else {
      ElMessage.error(res.msg);
    }
  });
};

onMounted(() => {
  getLoginData();
  getCode();
  initTenantList();
});
</script>
