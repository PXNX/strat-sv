/**
 * Starts a local, disposable PostgreSQL for development and e2e tests,
 * applies the drizzle schema and (optionally) seeds demo data.
 *
 *   bun run db:dev                 start and keep running
 *   bun scripts/dev-db.ts --fresh  recreate the data directory first
 *   bun scripts/dev-db.ts --seed   seed demo users, a game and events
 *   bun scripts/dev-db.ts --setup-only  initialise, push and seed, then exit
 *
 * The data directory lives in .devdb/ (git-ignored), so rerunning keeps state.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { SQL } from 'bun';

const PORT = Number(process.env.DEV_DB_PORT ?? 54329);
const DATA_DIR = process.env.DEV_DB_DIR ?? '.devdb';
const DB_NAME = process.env.DEV_DB_NAME ?? 'strat';
const DATABASE_URL = `postgresql://postgres:postgres@localhost:${PORT}/${DB_NAME}`;
const FRESH = process.argv.includes('--fresh');
const SEED = process.argv.includes('--seed');
const SETUP_ONLY = process.argv.includes('--setup-only');

if (FRESH && existsSync(DATA_DIR)) {
	rmSync(DATA_DIR, { recursive: true, force: true });
}

const pg = new EmbeddedPostgres({
	databaseDir: DATA_DIR,
	user: 'postgres',
	password: 'postgres',
	port: PORT,
	persistent: true,
	autoRehydrateSymlinks: true
});

if (FRESH || !existsSync(`${DATA_DIR}/PG_VERSION`)) {
	await pg.initialise();
}

await pg.start();
console.log(`[dev-db] PostgreSQL listening on port ${PORT}`);

// Note: embedded-postgres' own pg client hangs against PostgreSQL 19, so use
// the postgres package for administrative queries.
const sql = new SQL(`postgresql://postgres:postgres@localhost:${PORT}/postgres`, { max: 1 });
const existing = await sql`select 1 from pg_database where datname = ${DB_NAME}`;
if (existing.length === 0) {
	await sql.unsafe(`CREATE DATABASE ${DB_NAME}`);
	console.log(`[dev-db] Created database ${DB_NAME}`);
}
await sql.end();

function run(command: string, args: string[], env: Record<string, string> = {}) {
	return new Promise<void>((resolve, reject) => {
		const child = spawn(command, args, {
			stdio: 'inherit',
			env: { ...process.env, DATABASE_URL, ...env }
		});
		child.on('exit', (code) =>
			code === 0 ? resolve() : reject(new Error(`${command} exited with ${code}`))
		);
	});
}

await run('bun', ['--smol', 'x', 'drizzle-kit', 'push', '--force']);
console.log('[dev-db] Schema applied');

if (SEED) {
	await run('bun', ['scripts/seed.ts']);
	console.log('[dev-db] Demo data seeded');
}

if (SETUP_ONLY) {
	await pg.stop();
	console.log('[dev-db] Setup complete');
	process.exit(0);
}

console.log(`[dev-db] DATABASE_URL=${DATABASE_URL}`);
console.log('[dev-db] Ready. Press Ctrl+C to stop.');

const shutdown = async () => {
	await pg.stop();
	process.exit(0);
};
process.on('SIGINT' as never, shutdown);
process.on('SIGTERM' as never, shutdown);

await new Promise(() => {});
