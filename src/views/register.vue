<template>
  <main class="auth-page register">
    <StationBrandPanel />
    <section class="auth-content" aria-labelledby="register-title">
      <el-form ref="registerRef" :model="registerForm" :rules="registerRules" class="auth-form" label-position="top" @submit.prevent="handleRegister">
        <h2 id="register-title">注册账号</h2>
        <el-form-item v-if="tenantEnabled" prop="tenantId" label="站点">
          <el-select v-model="registerForm.tenantId" filterable placeholder="请选择站点" size="large">
            <el-option v-for="item in tenantList" :key="item.tenantId" :label="item.companyName" :value="item.tenantId" />
          </el-select>
        </el-form-item>
        <el-form-item prop="username" label="账号">
          <el-input v-model="registerForm.username" size="large" autocomplete="username" placeholder="账号" />
        </el-form-item>
        <el-form-item prop="password" label="密码">
          <el-input v-model="registerForm.password" type="password" size="large" autocomplete="new-password" show-password />
        </el-form-item>
        <el-form-item prop="confirmPassword" label="确认密码">
          <el-input v-model="registerForm.confirmPassword" type="password" size="large" autocomplete="new-password" show-password />
        </el-form-item>
        <el-form-item v-if="captchaEnabled" prop="code" label="验证码">
          <div class="auth-verification">
            <el-input v-model="registerForm.code" size="large" autocomplete="off" placeholder="验证码" />
            <button type="button" class="auth-captcha" aria-label="刷新验证码" @click="getCode">
              <img v-if="codeUrl" :src="codeUrl" alt="验证码图片" />
              <span v-else>获取验证码</span>
            </button>
          </div>
        </el-form-item>
        <el-button :loading="loading" type="primary" native-type="submit" class="auth-submit">{{ loading ? '注册中…' : '注册' }}</el-button>
        <router-link class="auth-link" to="/login">使用已有账号登录</router-link>
      </el-form>
    </section>
  </main>
</template>

<script setup lang="ts">
import { getCodeImg, register, getTenantList } from '@/api/login';
import StationBrandPanel from '@/components/StationBrandPanel.vue';
import { RegisterForm, TenantVO } from '@/api/types';
import { to } from 'await-to-js';

const router = useRouter();

const registerForm = ref<RegisterForm>({
  tenantId: '',
  username: '',
  password: '',
  confirmPassword: '',
  code: '',
  uuid: '',
  userType: 'sys_user'
});

// 租户开关
const tenantEnabled = ref(true);

const equalToPassword = (rule: any, value: string, callback: any) => {
  if (registerForm.value.password !== value) {
    callback(new Error('两次输入的密码不一致'));
  } else {
    callback();
  }
};

const registerRules: ElFormRules = {
  tenantId: [{ required: true, trigger: 'blur', message: '请输入您的租户编号' }],
  username: [
    { required: true, trigger: 'blur', message: '请输入您的账号' },
    { min: 2, max: 20, message: '用户账号长度必须介于 2 和 20 之间', trigger: 'blur' }
  ],
  password: [
    { required: true, trigger: 'blur', message: '请输入您的密码' },
    { min: 5, max: 20, message: '用户密码长度必须介于 5 和 20 之间', trigger: 'blur' },
    { pattern: /^[^<>"'|\\]+$/, message: '不能包含非法字符：< > " \' \\\ |', trigger: 'blur' }
  ],
  confirmPassword: [
    { required: true, trigger: 'blur', message: '请再次输入您的密码' },
    { required: true, validator: equalToPassword, trigger: 'blur' }
  ],
  code: [{ required: true, trigger: 'change', message: '请输入验证码' }]
};
const codeUrl = ref('');
const loading = ref(false);
const captchaEnabled = ref(true);
const registerRef = ref<ElFormInstance>();
// 租户列表
const tenantList = ref<TenantVO[]>([]);

const handleRegister = () => {
  registerRef.value?.validate(async (valid: boolean) => {
    if (valid) {
      loading.value = true;
      const [err] = await to(register(registerForm.value));
      if (!err) {
        const username = registerForm.value.username;
        await ElMessageBox.alert("<font color='red'>恭喜你，您的账号 " + username + ' 注册成功！</font>', '系统提示', {
          dangerouslyUseHTMLString: true,
          type: 'success'
        });
        await router.push('/login');
      } else {
        loading.value = false;
        if (captchaEnabled.value) {
          getCode();
        }
      }
    }
  });
};

const getCode = async () => {
  const res = await getCodeImg();
  const { data } = res;
  captchaEnabled.value = data.captchaEnabled === undefined ? true : data.captchaEnabled;
  if (captchaEnabled.value) {
    codeUrl.value = 'data:image/gif;base64,' + data.img;
    registerForm.value.uuid = data.uuid;
  }
};

const initTenantList = async () => {
  const { data } = await getTenantList();
  tenantEnabled.value = data.tenantEnabled === undefined ? true : data.tenantEnabled;
  if (tenantEnabled.value) {
    tenantList.value = data.voList;
    if (tenantList.value != null && tenantList.value.length !== 0) {
      registerForm.value.tenantId = tenantList.value[0].tenantId;
    }
  }
};

onMounted(() => {
  getCode();
  initTenantList();
});
</script>
