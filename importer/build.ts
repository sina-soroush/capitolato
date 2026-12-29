import { build } from 'esbuild'

// Knex can talk to other databases too. Their drivers are not installed.
const OTHER_DRIVERS = [
  'better-sqlite3',
  'mariadb*',
  'mysql',
  'mysql2',
  'oracledb',
  'pg-native',
  'pg-query-stream',
  'sqlite3',
  'tedious',
]

await build({
  entryPoints: { index: 'src/lambda.ts' },
  outdir: process.argv[2] ?? 'dist',
  outExtension: { '.js': '.cjs' },
  bundle: true,
  minify: true,
  platform: 'node',
  target: 'node24',
  external: OTHER_DRIVERS,
  logLevel: 'info',
})
