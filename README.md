# Strat

A WWII grand-strategy prototype built with SvelteKit 3, Svelte 5, Tailwind CSS 4 and
daisyUI, backed by PostgreSQL (Drizzle ORM).

## Developing

```sh
bun install
cp .env.example .env   # fill in Google OAuth credentials
bun run db:dev         # starts a local Postgres, applies the schema
bun run db:seed        # optional: demo users, a game and telemetry events
bun run dev
```

`db:dev` runs a self-contained PostgreSQL in `.devdb/` (no Docker needed). Pass
`--fresh` to recreate it or `--setup-only` to initialise, seed and exit.

Seeded session cookies (used by the e2e tests): `admin-session-token` (admin) and
`player-session-token` (regular player).

## Testing

```sh
bun run test        # unit and component tests (Vitest)
bun run test:e2e    # end-to-end tests (Playwright; starts the dev DB + dev server)
```

## Checking

```sh
bun run check   # svelte-check
bun run lint    # prettier + eslint
bun run build
```
