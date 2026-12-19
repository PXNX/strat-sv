<script lang="ts">
	import { refreshAll } from '$app/navigation';
	import { formatNumber, equipmentColor, equipmentLabel } from '#lib/game/logic.ts';
	import IconArrowLeft from '~icons/fluent/arrow-left-24-regular';
	import IconArrowSync from '~icons/fluent/arrow-sync-24-regular';
	import IconPeople from '~icons/fluent/people-24-regular';
	import IconShield from '~icons/fluent/shield-24-regular';
	import IconGlobe from '~icons/fluent/globe-24-regular';
	import IconChart from '~icons/fluent/data-trending-24-regular';
	import IconFactory from '~icons/fluent/building-factory-24-regular';
	import IconPulse from '~icons/fluent/pulse-24-regular';

	let { data } = $props();
	const telemetry = $derived(data.telemetry);

	const maxEventDay = $derived(Math.max(1, ...telemetry.eventsByDay.map((d) => d.count)));
	const maxUserDay = $derived(Math.max(1, ...telemetry.usersByDay.map((d) => d.count)));
	const maxEventType = $derived(Math.max(1, ...telemetry.eventTypes.map((e) => e.count)));
	const equipmentEntries = $derived(
		Object.entries(telemetry.equipmentTotals).sort(([, a], [, b]) => b - a)
	);
	const maxEquipment = $derived(Math.max(1, ...equipmentEntries.map(([, value]) => value)));
	const bestNations = $derived(telemetry.nationRows.slice(0, 10));
	const maxNationEquipment = $derived(Math.max(1, ...bestNations.map((n) => n.equipment)));

	function shortDate(date: string) {
		return new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', {
			month: 'short',
			day: 'numeric',
			timeZone: 'UTC'
		});
	}

	function relativeTime(value: Date | string) {
		const diff = Date.now() - new Date(value).getTime();
		const minutes = Math.round(diff / 60000);
		if (minutes < 1) return 'just now';
		if (minutes < 60) return `${minutes}m ago`;
		const hours = Math.round(minutes / 60);
		if (hours < 24) return `${hours}h ago`;
		return `${Math.round(hours / 24)}d ago`;
	}

	function eventIcon(type: string) {
		if (type.startsWith('auth.')) return IconPeople;
		if (type.startsWith('division.')) return IconShield;
		if (type.startsWith('training.')) return IconShield;
		if (type.startsWith('factory.') || type.startsWith('production.')) return IconFactory;
		if (type.startsWith('game.')) return IconGlobe;
		return IconPulse;
	}
</script>

<svelte:head>
	<title>Admin telemetry | Strat</title>
</svelte:head>

<div class="min-h-screen bg-slate-950 pb-12 text-slate-100">
	<header
		class="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/95 px-4 py-3 backdrop-blur"
	>
		<div class="flex items-center gap-3">
			<a class="btn btn-ghost btn-sm gap-2" href="/">
				<IconArrowLeft class="h-4 w-4" /> Back to game
			</a>
			<h1 class="text-lg font-bold">Admin telemetry</h1>
			<span class="badge badge-sm badge-warning">admin</span>
		</div>
		<div class="flex items-center gap-2 text-xs text-slate-400">
			<span>Generated {relativeTime(telemetry.generatedAt)}</span>
			<button class="btn btn-ghost btn-xs gap-1" onclick={() => refreshAll()}>
				<IconArrowSync class="h-3.5 w-3.5" /> Refresh
			</button>
		</div>
	</header>

	<main class="mx-auto max-w-7xl space-y-6 px-4 pt-6">
		<!-- KPI cards -->
		<section class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
			<div class="rounded-xl border border-slate-800 bg-slate-900 p-4">
				<div class="text-[11px] tracking-wide text-slate-400 uppercase">Users</div>
				<div class="mt-1 text-2xl font-bold">{formatNumber(telemetry.totals.users)}</div>
				<div class="text-[11px] text-emerald-400">+{telemetry.totals.newUsers} in 14d</div>
			</div>
			<div class="rounded-xl border border-slate-800 bg-slate-900 p-4">
				<div class="text-[11px] tracking-wide text-slate-400 uppercase">Active sessions</div>
				<div class="mt-1 text-2xl font-bold">{formatNumber(telemetry.totals.sessions)}</div>
				<div class="text-[11px] text-slate-400">{telemetry.totals.sessionUsers} players</div>
			</div>
			<div class="rounded-xl border border-slate-800 bg-slate-900 p-4">
				<div class="text-[11px] tracking-wide text-slate-400 uppercase">Games</div>
				<div class="mt-1 text-2xl font-bold">{formatNumber(telemetry.totals.games)}</div>
				<div class="text-[11px] text-emerald-400">{telemetry.totals.runningGames} running</div>
			</div>
			<div class="rounded-xl border border-slate-800 bg-slate-900 p-4">
				<div class="text-[11px] tracking-wide text-slate-400 uppercase">Human players</div>
				<div class="mt-1 text-2xl font-bold">{formatNumber(telemetry.totals.humanNations)}</div>
				<div class="text-[11px] text-slate-400">
					of {formatNumber(telemetry.totals.nations)} nations
				</div>
			</div>
			<div class="rounded-xl border border-slate-800 bg-slate-900 p-4">
				<div class="text-[11px] tracking-wide text-slate-400 uppercase">Divisions</div>
				<div class="mt-1 text-2xl font-bold">{formatNumber(telemetry.totals.divisions)}</div>
				<div class="text-[11px] text-amber-400">{telemetry.totals.training} training</div>
			</div>
			<div class="rounded-xl border border-slate-800 bg-slate-900 p-4">
				<div class="text-[11px] tracking-wide text-slate-400 uppercase">Events (14d)</div>
				<div class="mt-1 text-2xl font-bold">{formatNumber(telemetry.totals.events)}</div>
				<div class="text-[11px] text-slate-400">across {telemetry.eventTypes.length} types</div>
			</div>
		</section>

		<div class="grid gap-6 lg:grid-cols-2">
			<!-- Activity chart -->
			<section class="rounded-xl border border-slate-800 bg-slate-900 p-4">
				<div class="mb-4 flex items-center justify-between">
					<h2 class="flex items-center gap-2 text-sm font-bold">
						<IconChart class="h-4 w-4 text-blue-400" /> Activity, last 14 days
					</h2>
					<div class="flex items-center gap-3 text-[11px] text-slate-400">
						<span class="flex items-center gap-1"
							><span class="h-2 w-2 rounded-sm bg-blue-500"></span>Events</span
						>
						<span class="flex items-center gap-1"
							><span class="h-2 w-2 rounded-sm bg-emerald-400"></span>New users</span
						>
					</div>
				</div>

				<div
					class="flex h-40 items-end gap-1.5"
					role="img"
					aria-label="Event and signup activity per day"
				>
					{#each telemetry.eventsByDay as day, i (day.date)}
						<div class="group flex h-full flex-1 flex-col items-center justify-end gap-1">
							<div class="relative flex w-full flex-1 items-end justify-center gap-0.5">
								<div
									class="w-1/2 rounded-t bg-blue-500/80 transition group-hover:bg-blue-400"
									style="height: {(day.count / maxEventDay) * 100}%"
									title="{day.date}: {day.count} events"
								></div>
								<div
									class="w-1/4 rounded-t bg-emerald-400/80 transition group-hover:bg-emerald-300"
									style="height: {((telemetry.usersByDay[i]?.count ?? 0) / maxUserDay) * 100}%"
									title="{day.date}: {telemetry.usersByDay[i]?.count ?? 0} new users"
								></div>
							</div>
							<span class="hidden text-[9px] text-slate-500 sm:block">{shortDate(day.date)}</span>
						</div>
					{/each}
				</div>

				<div class="mt-4 space-y-2">
					{#each telemetry.eventTypes.slice(0, 8) as entry (entry.type)}
						<div class="flex items-center gap-2 text-xs">
							<span class="w-40 truncate font-mono text-slate-300">{entry.type}</span>
							<div class="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
								<div
									class="h-full rounded-full bg-slate-400"
									style="width: {(entry.count / maxEventType) * 100}%"
								></div>
							</div>
							<span class="w-8 text-right text-slate-400">{entry.count}</span>
						</div>
					{:else}
						<p class="text-xs text-slate-500">
							No events recorded yet. Events appear as players sign in and play.
						</p>
					{/each}
				</div>
			</section>

			<!-- Equipment economy -->
			<section class="rounded-xl border border-slate-800 bg-slate-900 p-4">
				<h2 class="mb-4 flex items-center gap-2 text-sm font-bold">
					<IconFactory class="h-4 w-4 text-orange-400" /> Equipment economy (all nations)
				</h2>
				<div class="space-y-3">
					{#each equipmentEntries as [type, amount] (type)}
						<div>
							<div class="mb-1 flex justify-between text-xs">
								<span class="text-slate-300">{equipmentLabel(type)}</span>
								<span class="font-mono text-slate-400">{formatNumber(amount)}</span>
							</div>
							<div class="h-2.5 overflow-hidden rounded-full bg-slate-800">
								<div
									class="h-full rounded-full"
									style="width: {(amount / maxEquipment) * 100}%; background: {equipmentColor(
										type
									)}"
								></div>
							</div>
						</div>
					{/each}
				</div>

				<h3 class="mt-6 mb-2 text-xs font-bold tracking-wide text-slate-400 uppercase">
					Strongest nations
				</h3>
				<div class="space-y-1.5">
					{#each bestNations as nation (nation.id)}
						<div class="flex items-center gap-2 text-xs">
							<span class="h-2.5 w-2.5 shrink-0 rounded-full" style="background: {nation.color}"
							></span>
							<span class="w-28 truncate text-slate-300">{nation.name}</span>
							<div class="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
								<div
									class="h-full rounded-full bg-amber-400/80"
									style="width: {(nation.equipment / maxNationEquipment) * 100}%"
								></div>
							</div>
							<span class="w-12 text-right font-mono text-slate-500"
								>{formatNumber(nation.equipment)}</span
							>
							{#if nation.playerEmail}
								<span class="badge badge-xs badge-info">player</span>
							{/if}
						</div>
					{/each}
				</div>
			</section>
		</div>

		<!-- Games table -->
		<section class="rounded-xl border border-slate-800 bg-slate-900">
			<h2 class="flex items-center gap-2 border-b border-slate-800 p-4 text-sm font-bold">
				<IconGlobe class="h-4 w-4 text-purple-400" /> Games
			</h2>
			<div class="overflow-x-auto">
				<table class="table-sm table">
					<thead>
						<tr class="text-slate-400">
							<th>Game</th>
							<th>Status</th>
							<th class="text-right">Tick</th>
							<th class="text-right">Speed</th>
							<th class="text-right">Players</th>
							<th class="text-right">Nations</th>
							<th class="text-right">Factories</th>
							<th class="text-right">Divisions</th>
							<th class="text-right">Training</th>
						</tr>
					</thead>
					<tbody>
						{#each telemetry.gameRows as game (game.id)}
							<tr>
								<td class="font-medium">{game.name}</td>
								<td>
									<span
										class="badge badge-sm {game.status === 'running'
											? 'badge-success'
											: 'badge-ghost'}">{game.status}</span
									>
								</td>
								<td class="text-right font-mono">{game.tick}</td>
								<td class="text-right font-mono">{game.speed}x</td>
								<td class="text-right font-mono">{game.humanPlayers}</td>
								<td class="text-right font-mono">{game.nations}</td>
								<td class="text-right font-mono">{game.factories}</td>
								<td class="text-right font-mono">{game.divisions}</td>
								<td class="text-right font-mono">{game.training}</td>
							</tr>
						{:else}
							<tr><td colspan="9" class="text-center text-slate-500">No games yet</td></tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<div class="grid gap-6 lg:grid-cols-2">
			<!-- Recent events -->
			<section class="rounded-xl border border-slate-800 bg-slate-900">
				<h2 class="flex items-center gap-2 border-b border-slate-800 p-4 text-sm font-bold">
					<IconPulse class="h-4 w-4 text-emerald-400" /> Recent events
				</h2>
				<ul class="divide-y divide-slate-800/60">
					{#each telemetry.recentEvents as event (event.id)}
						{@const Icon = eventIcon(event.type)}
						<li class="flex items-center gap-3 px-4 py-2 text-xs">
							<Icon class="h-4 w-4 shrink-0 text-slate-500" />
							<span class="font-mono text-slate-300">{event.type}</span>
							<span class="flex-1 truncate text-slate-500">{event.userEmail ?? 'system'}</span>
							<span class="shrink-0 text-slate-600">{relativeTime(event.createdAt)}</span>
						</li>
					{:else}
						<li class="p-4 text-xs text-slate-500">No events in the last 14 days.</li>
					{/each}
				</ul>
			</section>

			<!-- Users -->
			<section class="rounded-xl border border-slate-800 bg-slate-900">
				<h2 class="flex items-center gap-2 border-b border-slate-800 p-4 text-sm font-bold">
					<IconPeople class="h-4 w-4 text-cyan-400" /> Users
				</h2>
				<div class="max-h-96 overflow-y-auto">
					<ul class="divide-y divide-slate-800/60">
						{#each telemetry.userRows as user (user.id)}
							<li class="flex items-center gap-3 px-4 py-2 text-xs">
								{#if user.picture}
									<img class="h-6 w-6 rounded-full" src={user.picture} alt="" />
								{:else}
									<div
										class="flex h-6 w-6 items-center justify-center rounded-full bg-slate-700 text-[10px] font-bold"
									>
										{user.name.slice(0, 1).toUpperCase()}
									</div>
								{/if}
								<div class="min-w-0 flex-1">
									<div class="truncate text-slate-200">{user.name}</div>
									<div class="truncate text-slate-500">{user.email}</div>
								</div>
								{#if user.nation}
									<span class="badge badge-xs badge-ghost">{user.nation}</span>
								{/if}
								{#if user.isAdmin}
									<span class="badge badge-xs badge-warning">admin</span>
								{/if}
								<span class="shrink-0 text-slate-600">{relativeTime(user.createdAt)}</span>
							</li>
						{:else}
							<li class="p-4 text-xs text-slate-500">No users yet.</li>
						{/each}
					</ul>
				</div>
			</section>
		</div>
	</main>
</div>
