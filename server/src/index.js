import { createApp } from './app.js'
import { loadConfig } from './config.js'
import { createPool, migrate } from './db.js'
import { seedIfEmpty } from './seed.js'

let config
try {
  config = loadConfig()
} catch (err) {
  console.error(err.message)
  process.exit(1)
}

const pool = createPool(config.databaseUrl)
pool.on('error', (err) => console.error(`database: ${err.message}`))

async function connectWithRetry() {
  for (let attempt = 1; ; attempt++) {
    try {
      await migrate(pool)
      return
    } catch (err) {
      if (attempt >= 10) throw err
      console.warn(`database not ready (${err.message}), retrying`)
      await new Promise((r) => setTimeout(r, 2000))
    }
  }
}

try {
  await connectWithRetry()
} catch (err) {
  console.error(`could not prepare the database: ${err.message}`)
  process.exit(1)
}

const { app, store } = createApp({ pool, config })
await seedIfEmpty(store, config.seedDir)

const server = app.listen(config.port, config.host, () => {
  console.log(`cookbook listening on http://${config.host}:${config.port}${config.production ? '' : ' (development: password is "cookbook-dev" unless COOKBOOK_PASSWORD is set)'}`)
})

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => pool.end().finally(() => process.exit(0)))
    setTimeout(() => process.exit(0), 8000).unref()
  })
}
