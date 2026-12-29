import { importTenders } from './import.ts'
import { connect } from './store.ts'

const db = connect()
try {
  const { found, added, changed, skipped } = await importTenders(db)
  console.log(`${found} open tenders: ${added} new, ${changed} changed, ${skipped} skipped`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await db.destroy()
}
