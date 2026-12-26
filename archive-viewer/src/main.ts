import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './styles/fonts.scss'
import './styles/tokens.scss'
import './styles/base.scss'
import { installMediaFallback } from './utils/mediaFallback'

// v5.6.2：图片 / 视频加载失败统一替换「影像缺失」占位（排除头像与表情）
installMediaFallback()

const app = createApp(App)
// 全局错误哨兵：排查渲染异常时可在控制台/自动化里读 window.__errs
app.config.errorHandler = (err, _inst, info) => {
  const w = window as any
  w.__errs = w.__errs || []
  w.__errs.push(`${String(err)} [${info}]`)
  console.error(err)
}
app.use(createPinia())
app.use(router)
app.mount('#app')
