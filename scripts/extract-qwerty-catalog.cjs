// Extract the pinned resource metadata using the project's TypeScript compiler.
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const code = ts.transpileModule(fs.readFileSync('.local/sources/qwerty/src/resources/dictionary.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText
const context = {
  exports: {},
  require(name) {
    if (name === '@/utils') return { calcChapterCount: n => Math.ceil(n / 20) }
    throw new Error(`Unexpected metadata dependency: ${name}`)
  },
}
vm.runInNewContext(code, context, { timeout: 5000 })
fs.writeFileSync('.local/sources/qwerty-catalog.json', JSON.stringify(context.exports.dictionaryResources, null, 2))
console.log('Pinned Qwerty resource catalog extracted.')
