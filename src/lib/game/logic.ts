/**
 * Pure game rules and formatting helpers.
 *
 * Everything here is free of Svelte and database dependencies so it can be
 * unit tested directly and shared between the client and the server.
 */

export type EquipmentType = 'infantry_equipment' | 'artillery' | 'tanks' | 'planes' | 'ships';

export type EquipmentSummary = {
	infantry_equipment: number;
	artillery: number;
	tanks: number;
	planes: number;
	ships: number;
};

export type DivisionTemplate = {
	infantry_equipment: number;
	artillery: number;
	tanks: number;
};

export type TemplateKey = 'infantry' | 'motorized' | 'armored';

export const EQUIPMENT_TYPES: EquipmentType[] = [
	'infantry_equipment',
	'artillery',
	'tanks',
	'planes',
	'ships'
];

/** Equipment produced per factory per tick. */
export const PRODUCTION_RATES: Record<EquipmentType, number> = {
	infantry_equipment: 10,
	artillery: 2,
	tanks: 1,
	planes: 0.5,
	ships: 0.2
};

export const DEFAULT_STOCKPILE: EquipmentSummary = {
	infantry_equipment: 0,
	artillery: 0,
	tanks: 0,
	planes: 0,
	ships: 0
};

export const DEFAULT_ALLOCATION: EquipmentSummary = {
	infantry_equipment: 50,
	artillery: 20,
	tanks: 20,
	planes: 10,
	ships: 0
};

export const DIVISION_TEMPLATES: Record<TemplateKey, DivisionTemplate> = {
	infantry: { infantry_equipment: 1000, artillery: 50, tanks: 0 },
	motorized: { infantry_equipment: 1200, artillery: 60, tanks: 0 },
	armored: { infantry_equipment: 500, artillery: 30, tanks: 50 }
};

export const TEMPLATE_LABELS: Record<TemplateKey, string> = {
	infantry: 'Infantry Division',
	motorized: 'Motorized Division',
	armored: 'Armored Division'
};

/** Ticks a division needs to train (10% progress per tick). */
export const TRAINING_TICKS = 10;

export function getTemplate(type: string): DivisionTemplate {
	return DIVISION_TEMPLATES[type as TemplateKey] ?? DIVISION_TEMPLATES.infantry;
}

export type ProductionEntry = {
	perTick: number;
	perHour: number;
	factories: number;
};

/** Equipment output per equipment type for a nation's allocation. */
export function computeEquipmentProduction(
	milFactories: number,
	allocation: Record<string, number>
): Record<string, ProductionEntry> {
	const result: Record<string, ProductionEntry> = {};
	const factories = Math.max(0, milFactories);

	for (const [type, percent] of Object.entries(allocation)) {
		const assigned = (factories * Math.max(0, percent)) / 100;
		const rate = PRODUCTION_RATES[type as EquipmentType] ?? 1;
		const perTick = Math.floor(assigned * rate);
		result[type] = {
			perTick,
			perHour: perTick * 60,
			factories: assigned
		};
	}

	return result;
}

/**
 * Sets one allocation value and rescales the others so the total never
 * exceeds 100%.
 */
export function normalizeAllocation<T extends Record<string, number>>(
	allocation: T,
	changedType: string,
	percentage: number
): T {
	const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
	const next = { ...allocation, [changedType]: clamped } as T;

	const total = Object.values(next).reduce((sum, value) => sum + value, 0);
	if (total <= 100) return next;

	const others = Object.keys(next).filter((key) => key !== changedType);
	const remaining = 100 - clamped;
	const otherTotal = others.reduce((sum, key) => sum + next[key], 0);

	for (const key of others) {
		next[key as keyof T] = Math.floor(
			(otherTotal > 0
				? (next[key] / otherTotal) * remaining
				: remaining / others.length) as T[keyof T]
		) as T[keyof T];
	}

	return next;
}

export function totalAllocation(allocation: Record<string, number>): number {
	return Object.values(allocation).reduce((sum, value) => sum + value, 0);
}

/** Whether the stockpile covers every piece of equipment of a template. */
export function canAfford(template: DivisionTemplate, stockpile: Record<string, number>): boolean {
	return Object.entries(template).every(
		([type, amount]) => amount === 0 || (stockpile[type] ?? 0) >= amount
	);
}

/**
 * Ticks until the stockpile covers `needed` of one equipment type.
 * Returns 0 when already affordable, null when nothing is produced.
 */
export function ticksUntilAffordable(
	needed: number,
	stockpile: number,
	perTick: number
): number | null {
	const shortage = needed - stockpile;
	if (shortage <= 0) return 0;
	if (!perTick || perTick <= 0) return null;
	return Math.ceil(shortage / perTick);
}

export function applyProduction(
	stockpile: EquipmentSummary,
	allocation: Record<string, number>,
	milFactories: number
): EquipmentSummary {
	const production = computeEquipmentProduction(milFactories, allocation);
	const next = { ...stockpile };

	for (const [type, entry] of Object.entries(production)) {
		next[type as EquipmentType] = (next[type as EquipmentType] ?? 0) + entry.perTick;
	}

	return next;
}

/**
 * The nation-level part of one game tick: political power, manpower and
 * equipment production.
 */
export function tickNation(
	nation: {
		politicalPower?: number | null;
		manpower?: number | null;
		milFactories?: number | null;
		equipmentStockpile?: Record<string, number> | null;
		productionAllocation?: Record<string, number> | null;
	},
	ownedProvinces: number
): {
	politicalPower: number;
	manpower: number;
	equipmentStockpile: EquipmentSummary;
} {
	return {
		politicalPower: (nation.politicalPower ?? 0) + 1,
		manpower: (nation.manpower ?? 0) + ownedProvinces * 100,
		equipmentStockpile: applyProduction(
			(nation.equipmentStockpile as EquipmentSummary) ?? DEFAULT_STOCKPILE,
			nation.productionAllocation ?? DEFAULT_ALLOCATION,
			nation.milFactories ?? 0
		)
	};
}

/** Deducts a template from a stockpile; returns null when unaffordable. */
export function reserveEquipment(
	template: DivisionTemplate,
	stockpile: EquipmentSummary
): EquipmentSummary | null {
	if (!canAfford(template, stockpile)) return null;
	const next = { ...stockpile };
	for (const [type, amount] of Object.entries(template)) {
		next[type as EquipmentType] = (next[type as EquipmentType] ?? 0) - amount;
	}
	return next;
}

export function formatNumber(num: number | null | undefined): string {
	if (num === null || num === undefined || Number.isNaN(num)) return '0';
	if (Math.abs(num) >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
	if (Math.abs(num) >= 1000) return `${(num / 1000).toFixed(1)}K`;
	return String(Math.round(num));
}

/** Formats a tick count as a short duration, e.g. "2h 5m". One tick = one minute. */
export function formatTicks(ticks: number | null | undefined): string {
	if (ticks === null || ticks === undefined) return 'Never';
	if (ticks === 0) return 'In stock';
	if (!Number.isFinite(ticks) || ticks > 10_000) return 'Never';
	if (ticks < 60) return `${ticks}m`;
	const hours = Math.floor(ticks / 60);
	const minutes = ticks % 60;
	return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

export function formatMinutesRemaining(date: string | Date, now: number = Date.now()): string {
	const remaining = Math.ceil((new Date(date).getTime() - now) / 1000 / 60);
	return remaining > 0 ? `${remaining}m` : 'Arriving';
}

export function formatGameDate(date: string | Date | null | undefined): string {
	if (!date) return 'Unknown';
	return new Date(date).toLocaleDateString('en-US', {
		year: 'numeric',
		month: 'short',
		day: 'numeric'
	});
}

export function pointsToPath(points: [number, number][] | null | undefined): string {
	if (!points || points.length === 0) return '';
	return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' ') + ' Z';
}

export function terrainColor(type: string | null | undefined): string {
	const colors: Record<string, string> = {
		plains: '#90C090',
		forest: '#4A7C4A',
		mountains: '#8B7355',
		urban: '#666666',
		coastal: '#6BA3D4'
	};
	return colors[type ?? ''] ?? '#90C090';
}

export function equipmentColor(type: string): string {
	const colors: Record<string, string> = {
		infantry_equipment: '#10b981',
		artillery: '#f97316',
		tanks: '#ef4444',
		planes: '#3b82f6',
		ships: '#06b6d4'
	};
	return colors[type] ?? '#64748b';
}

export function equipmentLabel(type: string): string {
	return type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function provinceFill(
	province: { terrainType?: string | null; nationId?: string | null },
	viewMode: 'political' | 'terrain',
	nationColor: string
): string {
	return viewMode === 'terrain' ? terrainColor(province.terrainType) : nationColor;
}

/**
 * Builds a simple adjacency graph from province centres: every province is
 * connected to its nearest neighbours within `maxDistance` (capped at
 * `maxNeighbors`). Used to seed movement paths until real border data exists.
 */
export function computeAdjacency(
	provinces: { id: number; centerX: number; centerY: number }[],
	maxDistance = 80,
	maxNeighbors = 6
): Map<number, number[]> {
	const adjacency = new Map<number, number[]>(provinces.map((p) => [p.id, []]));

	for (const province of provinces) {
		const distances = provinces
			.filter((other) => other.id !== province.id)
			.map((other) => ({
				id: other.id,
				distance: Math.hypot(other.centerX - province.centerX, other.centerY - province.centerY)
			}))
			.filter((entry) => entry.distance <= maxDistance)
			.sort((a, b) => a.distance - b.distance)
			.slice(0, maxNeighbors);

		adjacency.set(
			province.id,
			distances.map((entry) => entry.id)
		);
	}

	// Make the graph symmetric so a path can always be walked in both directions.
	for (const [id, neighbours] of adjacency) {
		for (const neighbour of neighbours) {
			const reverse = adjacency.get(neighbour);
			if (reverse && !reverse.includes(id)) reverse.push(id);
		}
	}

	return adjacency;
}

/** Validates a movement path against an adjacency graph. */
export function isValidPath(
	startProvinceId: number | null | undefined,
	path: number[],
	adjacency: Map<number, number[]>
): boolean {
	if (!startProvinceId || path.length === 0) return false;
	let current = startProvinceId;
	for (const next of path) {
		if (!adjacency.get(current)?.includes(next)) return false;
		current = next;
	}
	return true;
}
