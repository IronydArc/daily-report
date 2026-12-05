// Rebuilds the pinned browser libraries in vendor/ (Study Tracker; same pins as the other portals). The app itself has no build step:
// pages import these two files directly as ES modules. Run this only when upgrading a
// library, then commit the output.
//
//   npm install            (once, from the repository root)
//   npm run vendor         (writes vendor/echarts.js, vendor/motion.js, licences)
//
// Only the ECharts parts the portal uses are bundled, which keeps the file well under the
// full distribution. Add a chart type or component to ECHARTS_ENTRY when a page needs it.
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outFlag = process.argv.indexOf('--out')
const outDir = outFlag > -1 ? path.resolve(process.argv[outFlag + 1]) : path.join(root, 'vendor')
// Packages resolve from the current directory, so the script also works from a copy
// with its own node_modules (useful when the repository sits in a synced folder).
const resolveDir = process.cwd()
const require = createRequire(path.join(resolveDir, 'package.json'))
const { build } = require('esbuild')

const ECHARTS_ENTRY = `
import { use } from 'echarts/core'
import { CustomChart, LinesChart } from 'echarts/charts'
import {
  GridComponent, TooltipComponent, AxisPointerComponent, MarkLineComponent, AriaComponent
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

use([
  CustomChart, LinesChart,
  GridComponent, TooltipComponent, AxisPointerComponent, MarkLineComponent, AriaComponent,
  CanvasRenderer
])

export * from 'echarts/core'
`

const MOTION_ENTRY = `
export { animate, stagger, spring } from 'motion'
`

function version(name) {
  return require(`${name}/package.json`).version
}

async function bundle(name, contents, file, licence) {
  const banner = `/*! ${name} ${version(name)} | ${licence} | bundled for the Study Tracker by scripts/vendor.mjs; see vendor/licenses */`
  const result = await build({
    stdin: { contents, resolveDir, sourcefile: `${name}-entry.js`, loader: 'js' },
    bundle: true,
    format: 'esm',
    minify: true,
    legalComments: 'none',
    target: ['es2020'],
    banner: { js: banner },
    outfile: path.join(outDir, file),
    metafile: true,
    logLevel: 'warning'
  })
  const bytes = Object.values(result.metafile.outputs)[0].bytes
  console.log(`${file.padEnd(12)} ${name} ${version(name)}  ${(bytes / 1024).toFixed(0)} KB`)
}

async function licences() {
  const dir = path.join(outDir, 'licenses')
  await mkdir(dir, { recursive: true })
  const files = [
    ['echarts', 'LICENSE', 'echarts-LICENSE.txt'],
    ['echarts', 'NOTICE', 'echarts-NOTICE.txt'],
    ['zrender', 'LICENSE', 'zrender-LICENSE.txt'],
    ['motion', 'LICENSE.md', 'motion-LICENSE.txt']
  ]
  for (const [name, source, target] of files) {
    const from = path.join(path.dirname(require.resolve(`${name}/package.json`)), source)
    try {
      await copyFile(from, path.join(dir, target))
    } catch (error) {
      console.warn(`Missing licence file ${from}`)
    }
  }
  const pins = ['echarts', 'zrender', 'motion'].map((name) => `- ${name} ${version(name)}`).join('\n')
  await writeFile(path.join(dir, 'README.md'), `# Bundled libraries\n\nBuilt by \`scripts/vendor.mjs\`.\n\n${pins}\n`)
}

await mkdir(outDir, { recursive: true })
await bundle('echarts', ECHARTS_ENTRY, 'echarts.js', 'Apache-2.0')
await bundle('motion', MOTION_ENTRY, 'motion.js', 'MIT')
await licences()
const check = await readFile(path.join(outDir, 'motion.js'), 'utf8')
if (!check.includes('export')) throw new Error('motion.js is not an ES module')
