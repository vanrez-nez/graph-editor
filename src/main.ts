import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { applyThemeColors } from './constants/colors'
import './style.css'

applyThemeColors()

createApp(App).use(createPinia()).mount('#app')
