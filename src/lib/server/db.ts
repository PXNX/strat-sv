// src/lib/server/db.ts
import { drizzle } from 'drizzle-orm/bun-sql';
import { SQL } from 'bun';
import { DATABASE_URL } from '$app/env/private';
import * as schema from './schema';

// For query purposes
const queryClient = new SQL(DATABASE_URL);
export const db = drizzle(queryClient, { schema });

// Optional: For migrations (use only when running migrations)
// const migrationClient = new SQL(DATABASE_URL, { max: 1 });
// export const migrationDb = drizzle(migrationClient, { schema });
