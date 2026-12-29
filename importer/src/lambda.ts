import { importTenders } from './import.ts'
import { type Counts, connect } from './store.ts'

/** For a daily schedule on AWS Lambda. A failure is thrown, so that Lambda tries again. */
export async function handler(): Promise<Counts> {
  const db = connect()
  try {
    return await importTenders(db)
  } finally {
    await db.destroy()
  }
}
