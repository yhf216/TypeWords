export default defineEventHandler(event => {
  setHeader(event, 'Cache-Control', 'no-store')
  return { app: 'TypeWords', pid: process.pid, version: useRuntimeConfig().public.latestCommitHash }
})
