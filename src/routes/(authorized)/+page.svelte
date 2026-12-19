<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { source } from 'sveltekit-sse';
	import Toasts from '#lib/components/Toasts.svelte';
	import type { ToastKind, ToastMessage } from '#lib/game/ui.ts';
	import {
		DEFAULT_ALLOCATION,
		DEFAULT_STOCKPILE,
		TEMPLATE_LABELS,
		canAfford,
		computeEquipmentProduction,
		equipmentColor,
		equipmentLabel,
		formatGameDate,
		formatMinutesRemaining,
		formatNumber,
		formatTicks,
		getTemplate,
		normalizeAllocation,
		pointsToPath,
		provinceFill,
		ticksUntilAffordable,
		totalAllocation,
		type DivisionTemplate,
		type EquipmentSummary,
		type EquipmentType,
		type TemplateKey
	} from '#lib/game/logic.ts';
	import IconMap from '~icons/fluent/map-24-regular';
	import IconFactory from '~icons/fluent/building-factory-24-regular';
	import IconPeople from '~icons/fluent/people-24-regular';
	import IconShield from '~icons/fluent/shield-24-regular';
	import IconGlobe from '~icons/fluent/globe-24-regular';
	import IconChart from '~icons/fluent/data-trending-24-regular';
	import IconCheckmark from '~icons/fluent/checkmark-24-regular';
	import IconArrowLeft from '~icons/fluent/arrow-left-24-regular';
	import IconArrowUndo from '~icons/fluent/arrow-undo-24-regular';
	import IconAdd from '~icons/fluent/add-24-regular';
	import IconSubtract from '~icons/fluent/subtract-24-regular';
	import IconZoomIn from '~icons/fluent/zoom-in-24-regular';
	import IconZoomOut from '~icons/fluent/zoom-out-24-regular';
	import IconSignOut from '~icons/fluent/sign-out-24-regular';
	import IconTarget from '~icons/fluent/target-24-regular';
	import IconWarning from '~icons/fluent/warning-24-regular';

	let { data } = $props();

	type Province = {
		id: number;
		name: string;
		nationId: string | null;
		centerX: number;
		centerY: number;
		coordinates: [number, number][];
		terrainType: string | null;
		vp: number | null;
		industry: number | null;
		infrastructure: number | null;
		manpower: number | null;
		supplyHub: boolean | null;
		supplyValue: number | null;
		adjacentProvinces: number[] | null;
	};

	type Division = {
		id: string;
		name: string;
		nationId: string | null;
		provinceId: number | null;
		strength: number | null;
		organization: number | null;
		experience: number | null;
		moving: boolean | null;
		targetProvinceId: number | null;
		movementArrival: string | Date | null;
		movementPath: number[] | null;
		equipmentLevels: Record<string, number> | null;
	};

	type Nation = {
		id: string;
		name: string;
		tag: string;
		color: string;
		playerId: string | null;
		politicalPower: number | null;
		stability: number | null;
		warSupport: number | null;
		manpower: number | null;
		civFactories: number | null;
		milFactories: number | null;
		equipmentStockpile: Record<string, number> | null;
		productionAllocation: Record<string, number> | null;
		provinces?: Province[];
		divisions?: Division[];
	};

	type TrainingItem = {
		id: string;
		nationId: string;
		divisionName: string;
		progress: number | null;
		provinceId: number | null;
	};

	type GameState = {
		id: string;
		name: string;
		currentTick: number | null;
		speed: number | null;
		startDate: string;
		nations: Nation[];
		unclaimedProvinces?: Province[];
		trainingQueue?: TrainingItem[];
	};

	type Panel = 'nation' | 'production' | 'training' | 'province' | 'division';

	// ----- state -----
	let gameState = $state<GameState | null>(null);
	let selectedProvinceId = $state<number | null>(null);
	let selectedDivisionId = $state<string | null>(null);
	let hoveredProvinceId = $state<number | null>(null);
	let activePanel = $state<Panel>('nation');
	let panelCollapsed = $state(false);

	let mapScale = $state(1);
	let mapOffset = $state({ x: 0, y: 0 });
	let dragging = $state(false);
	let viewMode = $state<'political' | 'terrain'>('political');
	let showDivisions = $state(true);
	let mapEl = $state<HTMLDivElement | null>(null);

	let movementMode = $state(false);
	let selectedPath = $state<number[]>([]);

	let selectedTemplate = $state<TemplateKey>('infantry');
	let selectedTrainingProvince = $state<number | null>(null);
	let allocationDraft = $state<Record<string, number> | null>(null);

	let toasts = $state<ToastMessage[]>([]);
	let toastId = 0;

	let streamState = $state<'connecting' | 'live' | 'error'>('connecting');
	let lastStreamUpdate = Date.now();
	let stream: { close?: () => void } | null = null;

	// ----- derived -----
	let playerNation = $derived<Nation | null>(
		(gameState?.nations?.find((n: Nation) => n.id === data.playerNation?.id) as Nation) ??
			(data.playerNation as Nation | null) ??
			null
	);

	let allProvinces = $derived<Province[]>([
		...(gameState?.nations ?? []).flatMap((n: Nation) => n.provinces ?? []),
		...(gameState?.unclaimedProvinces ?? [])
	]);

	let provinceById = $derived<Record<number, Province>>(
		Object.fromEntries(allProvinces.map((p) => [p.id, p]))
	);

	let allDivisions = $derived<Division[]>(
		(gameState?.nations ?? []).flatMap((n: Nation) => n.divisions ?? [])
	);

	let divisionsByProvince = $derived.by(() => {
		const map: Record<number, Division[]> = {};
		for (const division of allDivisions) {
			if (division.provinceId == null) continue;
			(map[division.provinceId] ??= []).push(division);
		}
		return map;
	});

	let selectedProvince = $derived(
		selectedProvinceId != null ? (provinceById[selectedProvinceId] ?? null) : null
	);

	let selectedDivision = $derived(
		selectedDivisionId != null
			? (allDivisions.find((d) => d.id === selectedDivisionId) ?? null)
			: null
	);

	let hoveredProvince = $derived(
		hoveredProvinceId != null ? (provinceById[hoveredProvinceId] ?? null) : null
	);

	let equipmentStockpile = $derived<EquipmentSummary>(
		(playerNation?.equipmentStockpile as EquipmentSummary) ?? DEFAULT_STOCKPILE
	);

	let allocation = $derived<Record<string, number>>(
		allocationDraft ??
			(playerNation?.productionAllocation as Record<string, number>) ??
			DEFAULT_ALLOCATION
	);

	let equipmentProduction = $derived(
		computeEquipmentProduction(playerNation?.milFactories ?? 0, allocation)
	);

	let currentTemplate = $derived<DivisionTemplate>(getTemplate(selectedTemplate));

	let canAffordTraining = $derived(canAfford(currentTemplate, equipmentStockpile));

	let trainingQueue = $derived<TrainingItem[]>(
		(gameState?.trainingQueue ?? []).filter((t) => t.nationId === playerNation?.id)
	);

	let playerDivisions = $derived<Division[]>(playerNation?.divisions ?? []);

	let mapBounds = $derived.by(() => {
		if (allProvinces.length === 0) return { x: 0, y: 0, w: 1000, h: 500 };
		let minX = Infinity;
		let minY = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;
		for (const province of allProvinces) {
			for (const [x, y] of province.coordinates ?? []) {
				minX = Math.min(minX, x);
				minY = Math.min(minY, y);
				maxX = Math.max(maxX, x);
				maxY = Math.max(maxY, y);
			}
		}
		if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 1000, h: 500 };
		const pad = 25;
		return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
	});

	// ----- helpers -----
	function toast(message: string, kind: ToastKind = 'info') {
		const id = ++toastId;
		toasts = [...toasts, { id, message, kind }];
		setTimeout(() => {
			toasts = toasts.filter((t) => t.id !== id);
		}, 4500);
	}

	async function postJson<T = Record<string, unknown>>(url: string, body: unknown): Promise<T> {
		const response = await fetch(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body)
		});
		const payload = await response.json().catch(() => ({}));
		if (!response.ok) {
			throw new Error(
				(payload as { error?: string }).error ?? `Request failed (${response.status})`
			);
		}
		return payload as T;
	}

	function getNation(nationId: string | null) {
		if (!nationId) return null;
		return gameState?.nations?.find((n: Nation) => n.id === nationId) ?? null;
	}

	function provinceOwner(province: Province | null) {
		return getNation(province?.nationId ?? null);
	}

	function nationColor(nationId: string | null) {
		return getNation(nationId)?.color ?? '#475569';
	}

	// ----- data stream -----
	function connectStream() {
		if (!data?.game?.id) return;
		stream?.close?.();
		streamState = 'connecting';

		const connection = source(`/game/stream?gameId=${data.game.id}`, {
			options: { openWhenHidden: true }
		});
		connection.select('game-state').subscribe((value: string | null) => {
			if (!value) return;
			try {
				gameState = JSON.parse(value) as GameState;
				lastStreamUpdate = Date.now();
				streamState = 'live';
			} catch (error) {
				console.error('Could not parse game state', error);
				streamState = 'error';
			}
		});
		stream = connection;
	}

	onMount(() => {
		if (data?.game) gameState = data.game as unknown as GameState;
		connectStream();

		const watchdog = setInterval(() => {
			// The stream may pause while the tab is hidden; only judge it when visible.
			if (document.visibilityState !== 'visible') return;
			if (streamState === 'live' && Date.now() - lastStreamUpdate > 10_000) {
				streamState = 'error';
			}
		}, 5000);

		const onVisibilityChange = () => {
			if (document.visibilityState === 'visible') lastStreamUpdate = Date.now();
		};
		document.addEventListener('visibilitychange', onVisibilityChange);

		return () => {
			clearInterval(watchdog);
			document.removeEventListener('visibilitychange', onVisibilityChange);
			stream?.close?.();
		};
	});

	onDestroy(() => stream?.close?.());

	// ----- map -----
	const clampScale = (value: number) => Math.max(0.5, Math.min(5, value));

	function zoomAt(factor: number, cx?: number, cy?: number) {
		const next = clampScale(mapScale * factor);
		if (cx !== undefined && cy !== undefined) {
			mapOffset = {
				x: cx - ((cx - mapOffset.x) * next) / mapScale,
				y: cy - ((cy - mapOffset.y) * next) / mapScale
			};
		}
		mapScale = next;
	}

	function zoomBy(factor: number) {
		if (!mapEl) return;
		zoomAt(factor, mapEl.clientWidth / 2, mapEl.clientHeight / 2);
	}

	function resetView() {
		mapScale = 1;
		mapOffset = { x: 0, y: 0 };
	}

	function handleWheel(event: WheelEvent) {
		event.preventDefault();
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		zoomAt(event.deltaY > 0 ? 0.9 : 1.1, event.clientX - rect.left, event.clientY - rect.top);
	}

	// Pointer handling: drag to pan, two fingers to pinch.
	let activePointers: Record<number, { x: number; y: number }> = {};
	let dragStart = { x: 0, y: 0 };
	let dragOrigin = { x: 0, y: 0 };
	let pinchStart = { dist: 0, scale: 1 };
	let suppressClick = false;

	function handlePointerDown(event: PointerEvent) {
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		activePointers[event.pointerId] = { x: event.clientX, y: event.clientY };
		if (Object.keys(activePointers).length === 2) {
			const [a, b] = Object.values(activePointers);
			pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: mapScale };
			dragging = false;
		} else if (Object.keys(activePointers).length === 1) {
			dragStart = { x: event.clientX, y: event.clientY };
			dragOrigin = { ...mapOffset };
			dragging = false;
		}
	}

	function handlePointerMove(event: PointerEvent) {
		if (!activePointers[event.pointerId]) return;
		activePointers[event.pointerId] = { x: event.clientX, y: event.clientY };

		if (Object.keys(activePointers).length === 2) {
			const [a, b] = Object.values(activePointers);
			const dist = Math.hypot(a.x - b.x, a.y - b.y);
			if (pinchStart.dist > 0 && mapEl) {
				const rect = mapEl.getBoundingClientRect();
				const target = clampScale(pinchStart.scale * (dist / pinchStart.dist));
				zoomAt(target / mapScale, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
			}
			suppressClick = true;
			return;
		}

		if (Object.keys(activePointers).length !== 1) return;

		const dx = event.clientX - dragStart.x;
		const dy = event.clientY - dragStart.y;
		if (!dragging && Math.hypot(dx, dy) > 4) dragging = true;
		if (dragging) {
			mapOffset = { x: dragOrigin.x + dx, y: dragOrigin.y + dy };
			suppressClick = true;
		}
	}

	function handlePointerUp(event: PointerEvent) {
		delete activePointers[event.pointerId];
		if (Object.keys(activePointers).length < 2) pinchStart.dist = 0;
		if (dragging || Object.keys(activePointers).length === 0) {
			dragging = false;
			setTimeout(() => (suppressClick = false), 0);
		}
	}

	// ----- selection -----
	function openPanel(panel: Panel) {
		activePanel = panel;
		panelCollapsed = false;
	}

	function backToNation() {
		activePanel = 'nation';
		selectedProvinceId = null;
		selectedDivisionId = null;
		movementMode = false;
		selectedPath = [];
	}

	function selectProvince(province: Province) {
		if (suppressClick) return;

		if (movementMode && selectedDivision) {
			addToPath(province);
			return;
		}

		if (activePanel === 'training' && province.nationId === playerNation?.id) {
			selectedTrainingProvince = province.id;
			return;
		}

		selectedProvinceId = province.id;
		selectedDivisionId = null;
		openPanel('province');
	}

	function selectDivision(division: Division, event: MouseEvent) {
		event.stopPropagation();
		if (movementMode) return;
		selectedDivisionId = division.id;
		selectedProvinceId = null;
		openPanel('division');
	}

	// ----- movement -----
	function startMovement() {
		if (!selectedDivision) return;
		movementMode = true;
		selectedPath = [];
	}

	function cancelMovement() {
		movementMode = false;
		selectedPath = [];
	}

	function undoPathStep() {
		selectedPath = selectedPath.slice(0, -1);
	}

	function addToPath(province: Province) {
		const currentId = selectedPath.length
			? selectedPath[selectedPath.length - 1]
			: (selectedDivision?.provinceId ?? null);
		if (currentId == null) return;

		const current = provinceById[currentId];
		if (!current?.adjacentProvinces?.includes(province.id)) {
			toast('Provinces must share a border', 'error');
			return;
		}
		if (selectedPath.includes(province.id)) {
			toast('Province is already in the route', 'error');
			return;
		}
		selectedPath = [...selectedPath, province.id];
	}

	async function confirmMovement() {
		if (!selectedDivision || selectedPath.length === 0) return;
		try {
			await postJson('/api/game/move-division', {
				gameId: gameState?.id,
				divisionId: selectedDivision.id,
				path: selectedPath
			});
			toast(`Division is marching (${selectedPath.length * 5} min)`, 'success');
			cancelMovement();
			selectedDivisionId = null;
			activePanel = 'nation';
		} catch (error) {
			toast((error as Error).message, 'error');
		}
	}

	// ----- actions -----
	async function buildFactory(type: 'civ' | 'mil') {
		if (!selectedProvince || !playerNation) return;
		try {
			await postJson('/api/game/build-factory', {
				gameId: gameState?.id,
				nationId: playerNation.id,
				provinceId: selectedProvince.id,
				type
			});
			toast(
				`Built a ${type === 'civ' ? 'civilian' : 'military'} factory in ${selectedProvince.name}`,
				'success'
			);
		} catch (error) {
			toast((error as Error).message, 'error');
		}
	}

	async function updateProduction(equipmentType: string) {
		if (!playerNation) return;
		try {
			const result = await postJson<{ allocation: Record<string, number> }>(
				'/api/game/update-production',
				{
					gameId: gameState?.id,
					nationId: playerNation.id,
					equipmentType,
					percentage: allocation[equipmentType] ?? 0
				}
			);
			allocationDraft = result.allocation;
		} catch (error) {
			toast((error as Error).message, 'error');
		}
	}

	function handleAllocationInput(type: string, value: number) {
		allocationDraft = normalizeAllocation(allocation, type, value);
	}

	async function startTraining() {
		if (!playerNation || !selectedTrainingProvince) return;
		try {
			await postJson('/api/game/start-training', {
				gameId: gameState?.id,
				nationId: playerNation.id,
				template: currentTemplate,
				provinceId: selectedTrainingProvince
			});
			toast('Training started', 'success');
			selectedTrainingProvince = null;
		} catch (error) {
			toast((error as Error).message, 'error');
		}
	}

	// ----- keyboard -----
	function handleKeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;

		if (event.key === 'Escape') {
			if (movementMode) cancelMovement();
			else if (selectedTrainingProvince) selectedTrainingProvince = null;
			else if (activePanel === 'province' || activePanel === 'division') backToNation();
			else if (panelCollapsed) panelCollapsed = false;
		} else if (event.key === '+' || event.key === '=') {
			zoomBy(1.2);
		} else if (event.key === '-') {
			zoomBy(1 / 1.2);
		} else if (event.key === '0') {
			resetView();
		} else if (event.key === 'Backspace' && movementMode) {
			event.preventDefault();
			undoPathStep();
		}
	}
</script>

<svelte:head>
	<title>{gameState?.name ?? 'Strat'} | Strat</title>
</svelte:head>

<svelte:window
	onpointermove={handlePointerMove}
	onpointerup={handlePointerUp}
	onpointercancel={handlePointerUp}
	onkeydown={handleKeydown}
/>

{#if !gameState}
	<div class="flex h-dvh flex-col items-center justify-center gap-4 bg-slate-950 text-slate-300">
		<span class="loading loading-spinner loading-lg text-primary"></span>
		<p class="text-sm">Loading your game…</p>
	</div>
{:else}
	<div class="flex h-dvh flex-col bg-slate-950 text-slate-100">
		<!-- Top bar -->
		<header
			class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-800 bg-slate-900 px-3 py-2"
		>
			<div class="flex min-w-0 items-center gap-2">
				<IconGlobe class="h-5 w-5 shrink-0 text-blue-400" />
				<span class="truncate text-base font-bold">{gameState.name}</span>
				<span class="hidden text-xs text-slate-400 sm:inline"
					>{formatGameDate(gameState.startDate)}</span
				>
				<span class="badge badge-xs badge-ghost hidden md:inline-flex"
					>Tick {gameState.currentTick ?? 0}</span
				>
				<span
					class="badge badge-xs gap-1 {streamState === 'live'
						? 'badge-success'
						: streamState === 'connecting'
							? 'badge-warning'
							: 'badge-error'}"
					title="Live game state"
				>
					{streamState === 'live'
						? 'Live'
						: streamState === 'connecting'
							? 'Connecting'
							: 'Offline'}
					{#if streamState === 'error'}
						<button class="ml-1 underline" onclick={connectStream}>retry</button>
					{/if}
				</span>
			</div>

			<div class="join">
				<button
					class="btn btn-xs join-item {viewMode === 'political' ? 'btn-active' : ''}"
					aria-pressed={viewMode === 'political'}
					onclick={() => (viewMode = 'political')}>Political</button
				>
				<button
					class="btn btn-xs join-item {viewMode === 'terrain' ? 'btn-active' : ''}"
					aria-pressed={viewMode === 'terrain'}
					onclick={() => (viewMode = 'terrain')}>Terrain</button
				>
			</div>

			<div class="ml-auto flex items-center gap-2">
				{#if playerNation}
					<div class="flex items-center gap-2 rounded-lg bg-slate-800 px-3 py-1.5">
						<span class="h-3 w-3 rounded-full" style="background: {playerNation.color}"></span>
						<span class="text-sm font-bold">{playerNation.name}</span>
						<div class="hidden gap-3 text-xs sm:flex">
							<span class="text-emerald-400" title="Civilian factories">
								<IconFactory class="inline h-3.5 w-3.5" />
								{playerNation.civFactories}
							</span>
							<span class="text-red-400" title="Military factories">
								<IconShield class="inline h-3.5 w-3.5" />
								{playerNation.milFactories}
							</span>
							<span class="text-purple-400" title="Manpower">
								<IconPeople class="inline h-3.5 w-3.5" />
								{formatNumber(playerNation.manpower)}
							</span>
						</div>
					</div>
				{/if}

				{#if data.user?.isAdmin}
					<a
						class="btn btn-ghost btn-sm btn-square"
						href="/admin"
						title="Admin telemetry"
						aria-label="Admin telemetry"
					>
						<IconChart class="h-4 w-4" />
					</a>
				{/if}
				<a
					class="btn btn-ghost btn-sm btn-square"
					href="/auth/logout"
					title="Sign out"
					aria-label="Sign out"
				>
					<IconSignOut class="h-4 w-4" />
				</a>
			</div>
		</header>

		<div class="relative flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
			<!-- Map -->
			<div
				bind:this={mapEl}
				class="relative min-h-0 flex-1 touch-none overflow-hidden bg-slate-900 select-none"
				style="cursor: {dragging ? 'grabbing' : movementMode ? 'crosshair' : 'grab'}"
				onpointerdown={handlePointerDown}
				onwheel={handleWheel}
				role="application"
				aria-label="Europe strategy map"
			>
				<svg
					class="absolute inset-0 h-full w-full"
					style="transform: translate({mapOffset.x}px, {mapOffset.y}px) scale({mapScale}); transform-origin: 0 0;"
					viewBox="{mapBounds.x} {mapBounds.y} {mapBounds.w} {mapBounds.h}"
					preserveAspectRatio="xMidYMid meet"
				>
					<rect x="-2000" y="-2000" width="6000" height="6000" fill="#0f172a" opacity="0.3" />

					<!-- Provinces -->
					{#each allProvinces as province (province.id)}
						{@const isSelected =
							selectedProvinceId === province.id ||
							selectedTrainingProvince === province.id ||
							selectedPath.includes(province.id)}
						{@const isTarget = movementMode}
						<path
							d={pointsToPath(province.coordinates)}
							fill={provinceFill(province, viewMode, nationColor(province.nationId))}
							stroke={isSelected ? '#fbbf24' : isTarget ? '#a78bfa' : '#1e293b'}
							stroke-width={isSelected ? 2.5 : 0.8}
							opacity={isSelected ? 1 : 0.9}
							onclick={() => selectProvince(province)}
							onmouseenter={() => (hoveredProvinceId = province.id)}
							onmouseleave={() => (hoveredProvinceId = null)}
							onkeydown={(event) => {
								if (event.key === 'Enter' || event.key === ' ') {
									event.preventDefault();
									selectProvince(province);
								}
							}}
							tabindex="0"
							role="button"
							aria-label="Select {province.name}"
							class="province outline-none focus:stroke-amber-300"
						/>

						<text
							x={province.centerX}
							y={province.centerY}
							text-anchor="middle"
							fill="white"
							font-size="7"
							font-weight="500"
							stroke="#000"
							stroke-width="0.4"
							style="pointer-events: none;"
						>
							{province.name}
						</text>

						{#if (province.vp ?? 0) > 0}
							<g
								transform="translate({province.centerX}, {province.centerY - 12})"
								style="pointer-events: none;"
							>
								<circle cx="0" cy="0" r="4" fill="#fbbf24" stroke="#78350f" stroke-width="0.5" />
								<text
									x="0"
									y="1.5"
									text-anchor="middle"
									fill="#78350f"
									font-size="5"
									font-weight="bold"
								>
									{province.vp}
								</text>
							</g>
						{/if}
					{/each}

					<!-- Movement path -->
					{#if selectedPath.length > 0 && selectedDivision}
						{@const start = provinceById[selectedDivision.provinceId ?? -1]}
						{#if start}
							<path
								d="M {start.centerX} {start.centerY} {selectedPath
									.map((id) => {
										const p = provinceById[id];
										return p ? `L ${p.centerX} ${p.centerY}` : '';
									})
									.join(' ')}"
								stroke="#fbbf24"
								stroke-width="3"
								fill="none"
								stroke-dasharray="5,5"
								opacity="0.9"
								style="pointer-events: none;"
							/>
						{/if}
					{/if}

					<!-- Divisions -->
					{#if showDivisions}
						{#each Object.entries(divisionsByProvince) as [provinceId, divisionList] (provinceId)}
							{@const province = provinceById[Number(provinceId)]}
							{#if province}
								{#each divisionList as division, index (division.id)}
									{@const nation = getNation(division.nationId)}
									<g
										transform="translate({province.centerX -
											7 +
											(index % 4) * 8}, {province.centerY + 15 + Math.floor(index / 4) * 8})"
										onclick={(event) => selectDivision(division, event)}
										role="button"
										tabindex="0"
										aria-label="Select division {division.name}"
										onkeydown={(event) => {
											if (event.key === 'Enter' || event.key === ' ') {
												event.preventDefault();
												selectedDivisionId = division.id;
												selectedProvinceId = null;
												openPanel('division');
											}
										}}
										class="outline-none focus:opacity-80"
										style="cursor: pointer;"
									>
										<rect
											x="0"
											y="0"
											width="14"
											height="14"
											fill={nation?.color ?? '#64748b'}
											stroke={selectedDivisionId === division.id ? '#fbbf24' : '#fff'}
											stroke-width={selectedDivisionId === division.id ? 2 : 1}
											rx="2"
										/>
										<path d="M 3.5 4 L 7 9 L 10.5 4 L 7 6 Z" fill="white" />
									</g>
								{/each}
							{/if}
						{/each}
					{/if}
				</svg>

				<!-- Hovered province tooltip -->
				{#if hoveredProvince && !dragging}
					{@const owner = provinceOwner(hoveredProvince)}
					<div
						class="pointer-events-none absolute bottom-3 left-3 max-w-56 rounded-lg border border-slate-700 bg-slate-900/95 px-3 py-2 text-xs shadow-xl"
					>
						<div class="flex items-center gap-2 font-bold">
							<span class="h-2.5 w-2.5 rounded-full" style="background: {owner?.color ?? '#475569'}"
							></span>
							{hoveredProvince.name}
						</div>
						<div class="mt-1 text-slate-400">{owner?.name ?? 'Unclaimed'}</div>
						<div class="mt-1 flex gap-3 text-[10px] text-slate-500">
							<span class="capitalize">{hoveredProvince.terrainType ?? 'plains'}</span>
							<span>Industry {hoveredProvince.industry ?? 0}</span>
							<span>VP {hoveredProvince.vp ?? 0}</span>
						</div>
					</div>
				{/if}

				<!-- Movement overlay -->
				{#if movementMode}
					<div
						class="absolute top-3 left-1/2 z-10 w-[min(560px,calc(100%-1.5rem))] -translate-x-1/2 rounded-xl border border-amber-400/50 bg-slate-900/95 p-3 shadow-2xl"
					>
						<div class="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-300">
							<IconTarget class="h-4 w-4" />
							Plan route for {selectedDivision?.name ?? 'division'}
						</div>
						{#if selectedPath.length === 0}
							<p class="mb-2 text-xs text-slate-400">Click adjacent provinces to build a route.</p>
						{:else}
							<div class="mb-2 flex flex-wrap gap-1">
								{#each selectedPath as provinceId, index (provinceId)}
									<span class="badge badge-sm badge-warning badge-outline">
										{index + 1}. {provinceById[provinceId]?.name ?? provinceId}
									</span>
								{/each}
								<span class="badge badge-sm badge-ghost">{selectedPath.length * 5} min</span>
							</div>
						{/if}
						<div class="flex gap-2">
							<button
								class="btn btn-success btn-xs gap-1"
								onclick={confirmMovement}
								disabled={selectedPath.length === 0}
							>
								<IconCheckmark class="h-3.5 w-3.5" /> Confirm
							</button>
							<button
								class="btn btn-ghost btn-xs gap-1"
								onclick={undoPathStep}
								disabled={selectedPath.length === 0}
							>
								<IconArrowUndo class="h-3.5 w-3.5" /> Undo
							</button>
							<button class="btn btn-error btn-xs" onclick={cancelMovement}>Cancel</button>
						</div>
					</div>
				{/if}

				{#if activePanel === 'training' && !selectedTrainingProvince}
					<div
						class="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-lg bg-purple-600/95 px-4 py-2 text-xs font-medium text-white shadow-xl"
					>
						Click one of your provinces to choose a training location
					</div>
				{/if}

				<!-- Map controls -->
				<div class="absolute right-3 bottom-3 flex flex-col gap-1.5">
					<div class="join join-vertical">
						<button
							class="btn btn-sm join-item"
							onclick={() => zoomBy(1.25)}
							aria-label="Zoom in"
							title="Zoom in (+)"
						>
							<IconZoomIn class="h-4 w-4" />
						</button>
						<button
							class="btn btn-sm join-item"
							onclick={() => zoomBy(0.8)}
							aria-label="Zoom out"
							title="Zoom out (-)"
						>
							<IconZoomOut class="h-4 w-4" />
						</button>
					</div>
					<button
						class="btn btn-sm"
						onclick={resetView}
						aria-label="Reset map view"
						title="Reset view (0)"
					>
						<IconMap class="h-4 w-4" />
					</button>
					<button
						class="btn btn-sm {showDivisions ? 'btn-active' : ''}"
						onclick={() => (showDivisions = !showDivisions)}
						aria-pressed={showDivisions}
						aria-label="Toggle division markers"
						title="Toggle divisions"
					>
						<IconShield class="h-4 w-4" />
					</button>
				</div>
			</div>

			<!-- Side panel -->
			<aside
				class="flex w-full shrink-0 flex-col border-t border-slate-800 bg-slate-900 md:w-96 md:border-t-0 md:border-l {panelCollapsed
					? ''
					: 'h-[45dvh] md:h-auto'}"
			>
				<!-- Tabs -->
				<div class="flex items-stretch border-b border-slate-800 bg-slate-950">
					{#each [{ id: 'nation', label: 'Nation', icon: IconGlobe }, { id: 'production', label: 'Production', icon: IconFactory }, { id: 'training', label: 'Training', icon: IconShield }] as tab (tab.id)}
						<button
							class="flex flex-1 flex-col items-center gap-1 px-2 py-2 text-[11px] transition {activePanel ===
							tab.id
								? 'bg-slate-800 text-white'
								: 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'}"
							aria-current={activePanel === tab.id ? 'page' : undefined}
							onclick={() => {
								openPanel(tab.id as Panel);
								selectedProvinceId = null;
								selectedDivisionId = null;
							}}
						>
							<tab.icon class="h-4 w-4" />
							{tab.label}
						</button>
					{/each}
					<button
						class="px-2 text-slate-400 hover:text-white md:hidden"
						onclick={() => (panelCollapsed = !panelCollapsed)}
						aria-expanded={!panelCollapsed}
						aria-label={panelCollapsed ? 'Expand panel' : 'Collapse panel'}
					>
						{#if panelCollapsed}
							<IconAdd class="h-4 w-4" />
						{:else}
							<IconSubtract class="h-4 w-4" />
						{/if}
					</button>
				</div>

				<!-- Content -->
				<div class="min-h-0 flex-1 overflow-y-auto p-3 {panelCollapsed ? 'hidden md:block' : ''}">
					{#if activePanel === 'province' && selectedProvince}
						<!-- Province details -->
						<div class="mb-3 flex items-center gap-2">
							<button
								class="btn btn-ghost btn-xs btn-square"
								onclick={backToNation}
								aria-label="Back"
							>
								<IconArrowLeft class="h-4 w-4" />
							</button>
							<h2 class="text-base font-bold">{selectedProvince.name}</h2>
							<span
								class="badge badge-sm"
								style="background: {nationColor(selectedProvince.nationId)}; color: #fff"
							>
								{provinceOwner(selectedProvince)?.tag ?? 'NEU'}
							</span>
						</div>

						<div class="mb-3 grid grid-cols-2 gap-2">
							{#each [{ label: 'Industry', value: selectedProvince.industry ?? 0, color: 'text-emerald-400' }, { label: 'Infrastructure', value: selectedProvince.infrastructure ?? 0, color: 'text-blue-400' }, { label: 'Manpower', value: selectedProvince.manpower ?? 0, color: 'text-purple-400' }, { label: 'Supply', value: selectedProvince.supplyValue ?? 0, color: 'text-amber-400' }] as stat (stat.label)}
								<div class="rounded-lg bg-slate-800 p-2.5">
									<div class="text-[10px] text-slate-400">{stat.label}</div>
									<div class="text-lg font-bold {stat.color}">{formatNumber(stat.value)}</div>
								</div>
							{/each}
						</div>

						<div class="mb-3 flex flex-wrap gap-1.5 text-xs">
							<span class="badge badge-outline capitalize"
								>{selectedProvince.terrainType ?? 'plains'}</span
							>
							{#if (selectedProvince.vp ?? 0) > 0}
								<span class="badge badge-warning badge-outline">{selectedProvince.vp} VP</span>
							{/if}
							{#if selectedProvince.supplyHub}
								<span class="badge badge-info badge-outline">Supply hub</span>
							{/if}
							<span class="badge badge-ghost"
								>{provinceOwner(selectedProvince)?.name ?? 'Unclaimed'}</span
							>
						</div>

						{#if selectedProvince.nationId === playerNation?.id}
							<div class="mb-3 rounded-lg bg-slate-800 p-3">
								<h3 class="mb-2 text-xs font-bold tracking-wide text-slate-400 uppercase">
									Build factory · 10 political power
								</h3>
								<div class="grid grid-cols-2 gap-2">
									<button
										class="btn btn-sm"
										disabled={(playerNation?.politicalPower ?? 0) < 10}
										onclick={() => buildFactory('civ')}
									>
										<IconFactory class="h-4 w-4 text-emerald-400" /> Civilian
									</button>
									<button
										class="btn btn-sm"
										disabled={(playerNation?.politicalPower ?? 0) < 10}
										onclick={() => buildFactory('mil')}
									>
										<IconFactory class="h-4 w-4 text-red-400" /> Military
									</button>
								</div>
								<p class="mt-2 text-[10px] text-slate-500">
									You have {playerNation?.politicalPower ?? 0} political power.
								</p>
							</div>
						{/if}

						<div class="rounded-lg bg-slate-800 p-3">
							<h3 class="mb-2 text-xs font-bold tracking-wide text-slate-400 uppercase">
								Stationed divisions
							</h3>
							{#if (divisionsByProvince[selectedProvince.id] ?? []).length > 0}
								<div class="space-y-1.5">
									{#each divisionsByProvince[selectedProvince.id] ?? [] as division (division.id)}
										<button
											class="flex w-full items-center gap-2 rounded bg-slate-950 px-2 py-1.5 text-left text-xs hover:bg-slate-900"
											onclick={() => {
												selectedDivisionId = division.id;
												selectedProvinceId = null;
												openPanel('division');
											}}
										>
											<IconShield class="h-3.5 w-3.5 text-slate-400" />
											<span class="flex-1 truncate">{division.name}</span>
											<span class="text-slate-500">{division.strength ?? 0}%</span>
										</button>
									{/each}
								</div>
							{:else}
								<p class="text-xs text-slate-500">No divisions here.</p>
							{/if}
						</div>
					{:else if activePanel === 'division' && selectedDivision}
						<!-- Division details -->
						<div class="mb-3 flex items-center gap-2">
							<button
								class="btn btn-ghost btn-xs btn-square"
								onclick={() => {
									if (selectedDivision?.provinceId != null) {
										selectedProvinceId = selectedDivision.provinceId;
										openPanel('province');
									} else {
										backToNation();
									}
									selectedDivisionId = null;
								}}
								aria-label="Back to province"
							>
								<IconArrowLeft class="h-4 w-4" />
							</button>
							<h2 class="truncate text-base font-bold">{selectedDivision.name}</h2>
						</div>

						<div class="mb-3 space-y-3 rounded-lg bg-slate-800 p-3">
							{#each [{ label: 'Strength', value: selectedDivision.strength ?? 0, cls: 'progress-success' }, { label: 'Organization', value: selectedDivision.organization ?? 0, cls: 'progress-info' }, { label: 'Experience', value: selectedDivision.experience ?? 0, cls: 'progress-warning' }] as bar (bar.label)}
								<div>
									<div class="mb-1 flex justify-between text-xs text-slate-400">
										<span>{bar.label}</span>
										<span>{bar.value}%</span>
									</div>
									<progress class="progress {bar.cls} h-2" value={bar.value} max="100"></progress>
								</div>
							{/each}
						</div>

						<div class="mb-3 rounded-lg bg-slate-800 p-3">
							<h3 class="mb-2 text-xs font-bold tracking-wide text-slate-400 uppercase">
								Equipment
							</h3>
							{#each Object.entries(selectedDivision.equipmentLevels ?? {}) as [type, level] (type)}
								<div class="mb-1 flex justify-between text-xs">
									<span class="text-slate-300">{equipmentLabel(type)}</span>
									<span class="font-mono text-slate-400">{level}%</span>
								</div>
							{/each}
						</div>

						{#if selectedDivision.moving}
							<div class="alert alert-info text-xs">
								<IconTarget class="h-4 w-4" />
								<span>
									Moving to {provinceById[selectedDivision.targetProvinceId ?? -1]?.name ??
										'target'} ·
									{selectedDivision.movementArrival
										? formatMinutesRemaining(selectedDivision.movementArrival)
										: 'arriving'}
								</span>
							</div>
						{:else if selectedDivision.nationId === playerNation?.id && !movementMode}
							<button class="btn btn-primary btn-sm btn-block gap-2" onclick={startMovement}>
								<IconTarget class="h-4 w-4" /> Plan movement
							</button>
						{/if}
					{:else if activePanel === 'production'}
						<!-- Production -->
						<div class="mb-3 rounded-lg bg-slate-800 p-3">
							<h3 class="mb-2 flex items-center justify-between text-sm font-bold">
								Equipment stockpile
								<span class="text-[10px] font-normal text-slate-400">per tick</span>
							</h3>
							<div class="grid grid-cols-2 gap-2">
								{#each Object.entries(equipmentStockpile) as [type, amount] (type)}
									<div class="rounded bg-slate-950 p-2.5">
										<div class="mb-0.5 text-[10px] text-slate-400">{equipmentLabel(type)}</div>
										<div class="font-mono text-lg font-bold" style="color: {equipmentColor(type)}">
											{formatNumber(amount)}
										</div>
										<div class="text-[10px] text-emerald-400">
											+{equipmentProduction[type]?.perTick ?? 0}/tick
										</div>
									</div>
								{/each}
							</div>
						</div>

						<div class="rounded-lg bg-slate-800 p-3">
							<div class="mb-2 flex items-center justify-between">
								<h3 class="text-sm font-bold">
									Allocation
									<span class="text-[10px] font-normal text-slate-400">
										· {playerNation?.milFactories ?? 0} mil factories
									</span>
								</h3>
								<span
									class="badge badge-sm {totalAllocation(allocation) === 100
										? 'badge-success'
										: 'badge-warning'}"
								>
									{totalAllocation(allocation)}%
								</span>
							</div>
							<div class="space-y-3">
								{#each Object.entries(allocation) as [type, percent] (type)}
									<div>
										<div class="mb-1 flex justify-between text-xs text-slate-300">
											<span>{equipmentLabel(type)}</span>
											<span class="font-mono"
												>{percent}% · {equipmentProduction[type]?.factories.toFixed(1) ?? 0} factories</span
											>
										</div>
										<input
											type="range"
											min="0"
											max="100"
											step="5"
											value={percent}
											class="range range-xs range-primary"
											aria-label="{equipmentLabel(type)} production allocation"
											oninput={(event) =>
												handleAllocationInput(type, Number(event.currentTarget.value))}
											onchange={() => updateProduction(type)}
										/>
									</div>
								{/each}
							</div>
							<p class="mt-3 text-[10px] text-slate-500">
								Changes are saved when you release a slider. Allocations above 100% are rescaled
								automatically.
							</p>
						</div>
					{:else if activePanel === 'training'}
						<!-- Training -->
						<div class="mb-3 rounded-lg bg-slate-800 p-3">
							<h3 class="mb-2 text-sm font-bold">Train new division</h3>

							<select
								class="select select-sm mb-2 w-full"
								bind:value={selectedTemplate}
								aria-label="Division template"
							>
								{#each Object.entries(TEMPLATE_LABELS) as [key, label] (key)}
									<option value={key}>{label}</option>
								{/each}
							</select>

							{#if selectedTrainingProvince}
								{@const province = provinceById[selectedTrainingProvince]}
								<div class="alert alert-success mb-2 py-1.5 text-xs">
									<IconMap class="h-4 w-4" />
									<span class="flex-1">{province?.name ?? 'Unknown'}</span>
									<button
										class="btn btn-ghost btn-xs"
										onclick={() => (selectedTrainingProvince = null)}
									>
										Change
									</button>
								</div>
							{:else}
								<div class="alert mb-2 py-1.5 text-xs">
									<IconMap class="h-4 w-4" />
									<span>Click a province on the map</span>
								</div>
							{/if}

							<div class="mb-2 rounded bg-slate-950 p-2.5">
								<div class="mb-1 text-[10px] font-bold tracking-wide text-slate-400 uppercase">
									Equipment cost
								</div>
								{#each Object.entries(currentTemplate) as [type, amount] (type)}
									{#if amount > 0}
										{@const current = equipmentStockpile[type as EquipmentType] ?? 0}
										{@const enough = current >= amount}
										<div
											class="flex justify-between text-xs"
											class:text-green-400={enough}
											class:text-red-400={!enough}
										>
											<span>{equipmentLabel(type)}</span>
											<span class="font-mono">{formatNumber(amount)} / {formatNumber(current)}</span
											>
										</div>
										{#if !enough}
											<div class="mb-1 text-[10px] text-amber-400">
												Ready in {formatTicks(
													ticksUntilAffordable(
														amount,
														current,
														equipmentProduction[type]?.perTick ?? 0
													)
												)}
											</div>
										{/if}
									{/if}
								{/each}
							</div>

							<button
								class="btn btn-success btn-sm btn-block"
								disabled={!selectedTrainingProvince || !canAffordTraining}
								onclick={startTraining}
							>
								Start training · 10 min
							</button>
						</div>

						<div class="rounded-lg bg-slate-800 p-3">
							<h3 class="mb-2 text-sm font-bold">Training queue</h3>
							{#if trainingQueue.length > 0}
								<div class="space-y-2">
									{#each trainingQueue as training (training.id)}
										{@const province = provinceById[training.provinceId ?? -1]}
										<div class="rounded bg-slate-950 p-2.5">
											<div class="mb-1.5 flex justify-between text-xs">
												<span class="truncate text-white">{training.divisionName}</span>
												<span class="badge badge-primary badge-sm"
													>{Math.floor(training.progress ?? 0)}%</span
												>
											</div>
											<progress
												class="progress progress-primary h-1.5 w-full"
												value={training.progress ?? 0}
												max="100"
											></progress>
											<div class="mt-1 text-[10px] text-slate-400">
												{province?.name ?? 'Unknown'} · {10 -
													Math.floor((training.progress ?? 0) / 10)} min left
											</div>
										</div>
									{/each}
								</div>
							{:else}
								<p class="text-center text-xs text-slate-500">No divisions training</p>
							{/if}
						</div>
					{:else}
						<!-- Nation overview -->
						{#if playerNation}
							<div class="mb-3 rounded-lg bg-slate-800 p-3">
								<div class="mb-3 flex items-center gap-2">
									<span class="h-3.5 w-3.5 rounded-full" style="background: {playerNation.color}"
									></span>
									<h2 class="text-base font-bold">{playerNation.name}</h2>
									<span class="badge badge-ghost badge-sm">{playerNation.tag}</span>
								</div>
								<div class="grid grid-cols-2 gap-2">
									{#each [{ label: 'Political power', value: playerNation.politicalPower ?? 0, color: 'text-blue-400' }, { label: 'Manpower', value: playerNation.manpower ?? 0, color: 'text-purple-400' }, { label: 'Stability', value: `${playerNation.stability ?? 0}%`, color: 'text-emerald-400' }, { label: 'War support', value: `${playerNation.warSupport ?? 0}%`, color: 'text-red-400' }] as stat (stat.label)}
										<div class="rounded bg-slate-950 p-2.5">
											<div class="text-[10px] text-slate-400">{stat.label}</div>
											<div class="text-lg font-bold {stat.color}">
												{typeof stat.value === 'number' ? formatNumber(stat.value) : stat.value}
											</div>
										</div>
									{/each}
								</div>
							</div>

							<div class="mb-3 grid grid-cols-2 gap-2">
								<div class="rounded-lg bg-slate-800 p-3">
									<div class="flex items-center gap-1.5 text-[10px] text-slate-400">
										<IconFactory class="h-3.5 w-3.5 text-emerald-400" /> Civilian factories
									</div>
									<div class="text-xl font-bold text-emerald-400">
										{playerNation.civFactories ?? 0}
									</div>
								</div>
								<div class="rounded-lg bg-slate-800 p-3">
									<div class="flex items-center gap-1.5 text-[10px] text-slate-400">
										<IconShield class="h-3.5 w-3.5 text-red-400" /> Military factories
									</div>
									<div class="text-xl font-bold text-red-400">{playerNation.milFactories ?? 0}</div>
								</div>
							</div>

							<div class="rounded-lg bg-slate-800 p-3">
								<h3 class="mb-2 text-xs font-bold tracking-wide text-slate-400 uppercase">
									Your divisions
								</h3>
								{#if playerDivisions.length > 0}
									<div class="space-y-1.5">
										{#each playerDivisions as division (division.id)}
											<button
												class="flex w-full items-center gap-2 rounded bg-slate-950 px-2 py-1.5 text-left text-xs hover:bg-slate-900"
												onclick={() => {
													selectedDivisionId = division.id;
													selectedProvinceId = null;
													openPanel('division');
												}}
											>
												<IconShield class="h-3.5 w-3.5 text-slate-400" />
												<span class="flex-1 truncate">{division.name}</span>
												{#if division.moving}
													<IconTarget class="h-3.5 w-3.5 text-amber-400" />
												{:else}
													<span class="text-slate-500">{division.strength ?? 0}%</span>
												{/if}
											</button>
										{/each}
									</div>
								{:else}
									<p class="text-xs text-slate-500">
										No divisions yet. Train one in the Training tab.
									</p>
								{/if}
							</div>
						{:else}
							<div class="alert alert-warning text-xs">
								<IconWarning class="h-4 w-4" />
								<span>No nation is available for you in this game.</span>
							</div>
						{/if}
					{/if}
				</div>
			</aside>
		</div>
	</div>
{/if}

<Toasts bind:toasts />
