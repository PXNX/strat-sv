# TODO

## Apply the schema changes to the production database

The SvelteKit 3 / admin telemetry work is pushed to `origin/main` (`7fb7423`), including
`src/lib/server/schema.ts`, but the production database still needs the additive migration
before the new code is deployed. `DATABASE_URL` for production is not available on this
machine (it lives in the deployment environment), so this could not be done from here.

Without it, the admin dashboard, login and the game tick will fail on the missing
`telemetry_events` table and the `users.picture` / `games.updated_at` columns.

- [ ] Apply the migration with:
      `DATABASE_URL=... bun x drizzle-kit push`
      or run the SQL below against the production database.
- [ ] Verify: sign in, open `/admin`, confirm the dashboard loads and events are recorded.

```sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS picture text;
ALTER TABLE games ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();
CREATE TABLE IF NOT EXISTS telemetry_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  user_id text REFERENCES users(id) ON DELETE SET NULL,
  game_id uuid REFERENCES games(id) ON DELETE CASCADE,
  payload jsonb DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
```

Optional (only affects deleting games/users cleanly; `drizzle-kit push` does not update
existing foreign keys):

```sql
ALTER TABLE divisions DROP CONSTRAINT IF EXISTS divisions_game_id_games_id_fk;
ALTER TABLE divisions ADD CONSTRAINT divisions_game_id_games_id_fk
  FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE;
ALTER TABLE divisions DROP CONSTRAINT IF EXISTS divisions_province_id_provinces_id_fk;
ALTER TABLE divisions ADD CONSTRAINT divisions_province_id_provinces_id_fk
  FOREIGN KEY (province_id) REFERENCES provinces(id) ON DELETE SET NULL;
```
