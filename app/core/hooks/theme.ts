import { useSettingStore } from '../stores/setting.ts'
import { getCurrentScope, onScopeDispose } from 'vue'

type Theme = 'light' | 'dark'

// 获取系统主题
export function getSystemTheme(): Theme {
  if (import.meta.server) return 'light'
  if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark'
  } else if (window.matchMedia('(prefers-color-scheme: light)').matches) {
    return 'light'
  }
  return 'light' // 默认浅色模式
}

// 交换主题名称
export function swapTheme(theme: Theme): Theme {
  return theme === 'light' ? 'dark' : 'light'
}

// 监听系统主题变化
export function listenToSystemThemeChange(call: (theme: Theme) => void) {
  if (import.meta.server) return () => {}
  const query = window.matchMedia('(prefers-color-scheme: dark)')
  const listener = () => call(query.matches ? 'dark' : 'light')
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}

export function setTheme(val: string) {
  // auto模式下，则通过查询系统主题来设置主题名称
  if (import.meta.client) {
    const theme = val === 'auto' ? getSystemTheme() : val === 'dark' ? 'dark' : 'light'
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document.documentElement.classList.toggle('light', theme === 'light')
    document.documentElement.style.colorScheme = theme
    try { localStorage.setItem('typewords-theme', theme) } catch {}
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (!meta) {
      meta = document.createElement('meta')
      meta.name = 'theme-color'
      document.head.appendChild(meta)
    }
    meta.content = theme === 'dark' ? '#202124' : '#e6e8eb'
    window.dispatchEvent(new Event('typewords:theme'))
  }
}

export default function useTheme() {
  const settingStore = useSettingStore()

  // 开启监听系统主题变更,后期可以通过用户配置来决定是否开启
  const stop = listenToSystemThemeChange((theme: Theme) => {
    if (settingStore.theme === 'auto') setTheme(theme)
  })
  if (getCurrentScope()) onScopeDispose(stop)

  function toggleTheme() {
    // auto模式下，默认是使用系统主题，切换时应该使用当前系统主题为基础进行切换
    settingStore.theme = swapTheme(settingStore.theme === 'auto' ? getSystemTheme() : (settingStore.theme as Theme))
    setTheme(settingStore.theme)
  }

  // 获取当前具体的主题名称
  function getTheme(): Theme {
    if (import.meta.client) {
      return settingStore.theme === 'auto' ? getSystemTheme() : (settingStore.theme as Theme)
    }
    return 'light'
  }

  return {
    toggleTheme,
    setTheme,
    getTheme,
  }
}
