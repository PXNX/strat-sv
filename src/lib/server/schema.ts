// src/lib/server/schema.ts
import {
	pgTable,
	serial,
	text,
	integer,
	timestamp,
	boolean,
	jsonb,
	uuid,
	real
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
	id: text('id').primaryKey(),
	email: text('email').notNull().unique(),
	name: text('name').notNull(),
	picture: text('picture'),
	isAdmin: boolean('is_admin').notNull().default(false),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

export const sessions = pgTable('sessions', {
	id: text('id').primaryKey(),
	userId: text('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull()
});

// Append-only activity log powering the admin telemetry dashboard.
export const telemetryEvents = pgTable('telemetry_events', {
	id: uuid('id').primaryKey().defaultRandom(),
	type: text('type').notNull(),
	userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
	gameId: uuid('game_id').references(() => games.id, { onDelete: 'cascade' }),
	payload: jsonb('payload').$type<Record<string, unknown>>().default({}),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

export const games = pgTable('games', {
	id: uuid('id').primaryKey().defaultRandom(),
	name: text('name').notNull(),
	hostId: text('host_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	currentTick: integer('current_tick').default(0),
	speed: integer('speed').default(1),
	startDate: timestamp('start_date').notNull(),
	status: text('status').default('lobby'),
	createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow()
});

export const nations = pgTable('nations', {
	id: uuid('id').primaryKey().defaultRandom(),
	gameId: uuid('game_id').references(() => games.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	tag: text('tag').notNull(),
	color: text('color').notNull(),
	playerId: text('player_id').references(() => users.id, { onDelete: 'set null' }),
	politicalPower: integer('political_power').default(0),
	stability: integer('stability').default(50),
	warSupport: integer('war_support').default(50),
	manpower: integer('manpower').default(100000),
	civFactories: integer('civ_factories').default(10),
	milFactories: integer('mil_factories').default(5),
	// Equipment stockpiles
	equipmentStockpile: jsonb('equipment_stockpile')
		.$type<{
			infantry_equipment: number;
			artillery: number;
			tanks: number;
			planes: number;
			ships: number;
		}>()
		.default({
			infantry_equipment: 1000,
			artillery: 100,
			tanks: 50,
			planes: 20,
			ships: 10
		}),
	// Production allocation (% of mil factories)
	productionAllocation: jsonb('production_allocation')
		.$type<{
			infantry_equipment: number;
			artillery: number;
			tanks: number;
			planes: number;
			ships: number;
		}>()
		.default({
			infantry_equipment: 50,
			artillery: 20,
			tanks: 20,
			planes: 10,
			ships: 0
		}),
	resources: jsonb('resources').$type<Record<string, number>>()
});

export const provinces = pgTable('provinces', {
	id: serial('id').primaryKey(),
	gameId: uuid('game_id').references(() => games.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	nationId: uuid('nation_id').references(() => nations.id, { onDelete: 'set null' }),
	coordinates: jsonb('coordinates').$type<[number, number][]>(),
	centerX: integer('center_x').notNull(),
	centerY: integer('center_y').notNull(),
	industry: integer('industry').default(0),
	infrastructure: integer('infrastructure').default(1),
	manpower: integer('manpower').default(1000),
	vp: integer('vp').default(0),
	adjacentProvinces: jsonb('adjacent_provinces').$type<number[]>(),
	terrainType: text('terrain_type').default('plains'),
	// Supply and logistics
	supplyHub: boolean('supply_hub').default(false),
	supplyValue: integer('supply_value').default(5)
});

export const divisions = pgTable('divisions', {
	id: uuid('id').primaryKey().defaultRandom(),
	gameId: uuid('game_id').references(() => games.id, { onDelete: 'cascade' }),
	nationId: uuid('nation_id').references(() => nations.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	provinceId: integer('province_id').references(() => provinces.id, { onDelete: 'set null' }),
	strength: integer('strength').default(100),
	organization: integer('organization').default(100),
	experience: integer('experience').default(0), // 0-100
	// Equipment needs
	template: jsonb('template')
		.$type<{
			infantry_equipment: number;
			artillery: number;
			tanks: number;
		}>()
		.default({
			infantry_equipment: 1000,
			artillery: 50,
			tanks: 0
		}),
	// Current equipment levels (% of template needs)
	equipmentLevels: jsonb('equipment_levels')
		.$type<{
			infantry_equipment: number;
			artillery: number;
			tanks: number;
		}>()
		.default({
			infantry_equipment: 100,
			artillery: 100,
			tanks: 100
		}),
	// Movement
	moving: boolean('moving').default(false),
	targetProvinceId: integer('target_province_id'),
	movementStart: timestamp('movement_start'),
	movementArrival: timestamp('movement_arrival'),
	movementPath: jsonb('movement_path').$type<number[]>(), // Array of province IDs
	// Training status
	training: boolean('training').default(false),
	trainingProgress: integer('training_progress').default(0) // 0-100
});

// New: Production queue for equipment
export const productionQueue = pgTable('production_queue', {
	id: uuid('id').primaryKey().defaultRandom(),
	nationId: uuid('nation_id')
		.notNull()
		.references(() => nations.id, { onDelete: 'cascade' }),
	equipmentType: text('equipment_type').notNull(),
	factoriesAssigned: integer('factories_assigned').default(1),
	progress: real('progress').default(0), // 0-100
	createdAt: timestamp('created_at').defaultNow()
});

// New: Training queue for divisions
export const trainingQueue = pgTable('training_queue', {
	id: uuid('id').primaryKey().defaultRandom(),
	nationId: uuid('nation_id')
		.notNull()
		.references(() => nations.id, { onDelete: 'cascade' }),
	divisionName: text('division_name').notNull(),
	template: jsonb('template')
		.$type<{
			infantry_equipment: number;
			artillery: number;
			tanks: number;
		}>()
		.notNull(),
	progress: real('progress').default(0), // 0-100
	provinceId: integer('province_id').references(() => provinces.id),
	createdAt: timestamp('created_at').defaultNow()
});
