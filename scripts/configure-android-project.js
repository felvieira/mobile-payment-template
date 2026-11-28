const { spawnSync } = require('node:child_process')
const { join } = require('node:path')

const result = spawnSync(process.execPath, [join(__dirname, 'android-config.mjs'), 'firebase'], { stdio: 'inherit' })
process.exitCode = result.status ?? 1
