/** Optional integration with the lightweight Windows window. */
export default defineNuxtPlugin(nuxtApp => {
  const webview = (window as any).chrome?.webview
  if (!webview) return
  const sendTheme = () => webview.postMessage({
    type: 'theme', dark: document.documentElement.classList.contains('dark'),
  })
  window.addEventListener('typewords:theme', sendTheme)
  nuxtApp.hook('app:mounted', () => {
    sendTheme()
    webview.postMessage({ type: 'ready' })
  })
})
