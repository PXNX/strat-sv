<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { source } from 'sveltekit-sse';
	import IconMap from '~icons/fluent/map-24-regular';
	import IconFactory from '~icons/fluent/building-factory-24-regular';
	import IconPeople from '~icons/fluent/people-24-regular';
	import IconShield from '~icons/fluent/shield-24-regular';
	import IconGlobe from '~icons/fluent/globe-24-regular';
	import IconChart from '~icons/fluent/data-trending-24-regular';
	import IconSettings from '~icons/fluent/settings-24-regular';
	import IconCheckmark from '~icons/fluent/checkmark-24-regular';

	let { data } = $props();

	// State
	let gameState = $state<any>(null);
	let selectedProvince = $state<any>(null);
	let selectedDivision = $state<any>(null);
	let hoveredProvince = $state<any>(null);

	// Map UI State
	let mapScale = $state(1);
	let mapOffset = $state({ x: 0, y: 0 });
	let isDragging = $state(false);
	let dragStart = $state({ x: 0, y: 0 });
	let viewMode = $state('political');
	let showDivisions = $state(true);
	let activePanel = $state<'nation' | 'province' | 'division' | 'production' | 'training'>(
		'nation'
	);

	// Movement state
	let movementMode = $state(false);
	let selectedPath = $state<number[]>([]);

	// Training state
	let selectedTemplate = $state('infantry');
	let selectedTrainingProvince = $state<number | null>(null);

	// SSE connection
	let eventSource = $state<any>(null);

	// Derived state - properly ordered
	let playerNation = $derived(data?.playerNation || null);

	let equipmentStockpile = $derived(
		playerNation?.equipmentStockpile || {
			infantry_equipment: 0,
			artillery: 0,
			tanks: 0,
			planes: 0,
			ships: 0
		}
	);

	let productionAllocation = $derived(
		playerNation?.productionAllocation || {
			infantry_equipment: 50,
			artillery: 20,
			tanks: 20,
			planes: 10,
			ships: 0
		}
	);

	let equipmentProduction = $derived.by(() => {
		if (!playerNation) return {};

		const milFactories = playerNation.milFactories || 0;
		const productionRates: Record<string, number> = {
			infantry_equipment: 10,
			artillery: 2,
			tanks: 1,
			planes: 0.5,
			ships: 0.2
		};

		const result: Record<string, { perTick: number; perHour: number }> = {};

		for (const [type, percent] of Object.entries(productionAllocation)) {
			const factoriesAssigned = (milFactories * (percent as number)) / 100;
			const rate = productionRates[type] || 1;
			const perTick = Math.floor(factoriesAssigned * rate);
			result[type] = {
				perTick,
				perHour: perTick * 60
			};
		}

		return result;
	});

	let currentTemplate = $derived(getTemplateForType(selectedTemplate));

	let canAffordTraining = $derived.by(() => {
		return Object.entries(currentTemplate).every(([type, amount]) => {
			if (amount === 0) return true;
			return equipmentStockpile[type] >= amount;
		});
	});

	let trainingQueue = $derived(
		gameState?.trainingQueue?.filter((t: any) => t.nationId === playerNation?.id) || []
	);

	$effect(() => {
		if (data?.game) {
			gameState = data.game;
		}
	});

	onMount(() => {
		if (!data?.game?.id) return;

		const stream = source(`/game/stream?gameId=${data.game.id}`);
		const gameStateValue = stream.select('game-state');
		gameStateValue.subscribe((value) => {
			if (value) gameState = JSON.parse(value);
		});

		eventSource = stream;
	});

	onDestroy(() => {
		eventSource?.close();
	});

	// Actions
	async function selectProvince(province: any) {
		if (movementMode && selectedDivision) {
			selectedPath = selectedPath.length === 0 ? [province.id] : [...selectedPath, province.id];
			return;
		}

		if (activePanel === 'training' && province.nationId === playerNation?.id) {
			selectedTrainingProvince = province.id;
			return;
		}

		selectedProvince = province;
		selectedDivision = null;
		activePanel = 'province';
	}

	function selectDivision(division: any, event: MouseEvent) {
		event.stopPropagation();
		selectedDivision = division;
		selectedProvince = null;
		activePanel = 'division';
		movementMode = false;
		selectedPath = [];
	}

	function startMovement() {
		movementMode = true;
		selectedPath = [];
	}

	function cancelMovement() {
		movementMode = false;
		selectedPath = [];
	}

	async function confirmMovement() {
		if (!selectedDivision || selectedPath.length === 0) return;

		await fetch('/api/game/move-division', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				gameId: gameState.id,
				divisionId: selectedDivision.id,
				path: selectedPath
			})
		});

		movementMode = false;
		selectedPath = [];
		selectedDivision = null;
		activePanel = 'nation';
	}

	async function buildFactory(type: 'civ' | 'mil') {
		if (!selectedProvince || !playerNation) return;

		await fetch('/api/game/build-factory', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				gameId: gameState.id,
				nationId: playerNation.id,
				provinceId: selectedProvince.id,
				type
			})
		});
	}

	async function updateProduction(equipmentType: string, percentage: number) {
		if (!playerNation) return;

		await fetch('/api/game/update-production', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				gameId: gameState.id,
				nationId: playerNation.id,
				equipmentType,
				percentage
			})
		});
	}

	async function startTraining() {
		if (!playerNation || !selectedTrainingProvince) return;

		const response = await fetch('/api/game/start-training', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				gameId: gameState.id,
				nationId: playerNation.id,
				template: currentTemplate,
				provinceId: selectedTrainingProvince
			})
		});

		if (response.ok) {
			selectedTrainingProvince = null;
		} else {
			const error = await response.json();
			alert(error.error || 'Failed to start training');
		}
	}

	// Map Navigation
	function handleMapMouseDown(e: MouseEvent) {
		if (e.button !== 0 || movementMode) return;
		isDragging = true;
		dragStart = { x: e.clientX - mapOffset.x, y: e.clientY - mapOffset.y };
	}

	function handleMapMouseMove(e: MouseEvent) {
		if (!isDragging) return;
		requestAnimationFrame(() => {
			mapOffset = { x: e.clientX - dragStart.x, y: e.clientY - dragStart.y };
		});
	}

	function handleMapMouseUp() {
		isDragging = false;
	}

	function handleMapWheel(e: WheelEvent) {
		e.preventDefault();
		const delta = e.deltaY > 0 ? 0.9 : 1.1;
		mapScale = Math.max(0.5, Math.min(4, mapScale * delta));
	}

	function resetView() {
		mapScale = 1;
		mapOffset = { x: 0, y: 0 };
	}

	// Helpers
	function getNation(nationId: string) {
		if (!nationId || nationId === 'neutral') return { name: 'Unclaimed', color: '#475569' };
		return gameState?.nations?.find((n: any) => n.id === nationId);
	}

	function getNationColor(nationId: string) {
		return getNation(nationId)?.color || '#475569';
	}

	function getProvinceColor(province: any) {
		if (viewMode === 'terrain') {
			const terrainColors: Record<string, string> = {
				plains: '#90C090',
				forest: '#4A7C4A',
				mountains: '#8B7355',
				urban: '#666666',
				coastal: '#6BA3D4'
			};
			return terrainColors[province.terrainType] || '#90C090';
		}
		return getNationColor(province.nationId);
	}

	function formatTimeRemaining(date: string | Date) {
		const remaining = Math.ceil((new Date(date).getTime() - Date.now()) / 1000 / 60);
		return remaining > 0 ? `${remaining}m` : 'Arriving';
	}

	function formatNumber(num: number): string {
		if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
		if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
		return num?.toString() || '0';
	}

	function pointsToPath(points: [number, number][]): string {
		if (!points || points.length === 0) return '';
		return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' ') + ' Z';
	}

	function formatDate() {
		if (!gameState?.startDate) return 'Unknown';
		return new Date(gameState.startDate).toLocaleDateString('en-US', {
			year: 'numeric',
			month: 'short',
			day: 'numeric'
		});
	}

	function getEquipmentColor(type: string) {
		const colors: Record<string, string> = {
			infantry_equipment: '#10b981',
			artillery: '#f97316',
			tanks: '#ef4444',
			planes: '#3b82f6',
			ships: '#06b6d4'
		};
		return colors[type] || '#64748b';
	}

	function getProvince(id: number) {
		return gameState?.nations
			?.flatMap((n: any) => n.provinces || [])
			?.find((p: any) => p.id === id);
	}

	function getTemplateForType(type: string) {
		const templates: Record<string, any> = {
			infantry: { infantry_equipment: 1000, artillery: 50, tanks: 0 },
			motorized: { infantry_equipment: 1200, artillery: 60, tanks: 0 },
			armored: { infantry_equipment: 500, artillery: 30, tanks: 50 }
		};
		return templates[type] || templates.infantry;
	}

	function calculateTimeUntilEnough(equipmentType: string, needed: number) {
		const current = equipmentStockpile[equipmentType] || 0;
		if (current >= needed) return null;

		const production = equipmentProduction[equipmentType];
		if (!production || production.perTick === 0) return Infinity;

		const shortage = needed - current;
		return Math.ceil(shortage / production.perTick);
	}

	function formatProductionTime(minutes: number | null) {
		if (minutes === null) return 'In stock';
		if (minutes === Infinity || minutes > 10000) return 'Never';
		if (minutes < 60) return `${minutes}m`;
		const hours = Math.floor(minutes / 60);
		const mins = minutes % 60;
		return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
	}
</script>

<svelte:window onmouseup={handleMapMouseUp} />

{#if !gameState || !playerNation}
	<div class="flex h-screen items-center justify-center bg-slate-900">
		<div class="loading loading-spinner loading-lg text-primary"></div>
	</div>
{:else}
	<div class="flex h-screen flex-col bg-slate-950">
		<!-- Top Bar -->
		<div class="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-2">
			<div class="flex items-center gap-4">
				<div class="flex items-center gap-2">
					<IconGlobe class="h-5 w-5 text-blue-400" />
					<span class="text-lg font-bold text-white">{gameState.name}</span>
				</div>
				<div class="text-sm text-slate-400">{formatDate()}</div>
			</div>

			<div class="btn-group">
				<button
					class="btn btn-sm {viewMode === 'political' ? 'btn-active' : ''}"
					onclick={() => (viewMode = 'political')}
				>
					Political
				</button>
				<button
					class="btn btn-sm {viewMode === 'terrain' ? 'btn-active' : ''}"
					onclick={() => (viewMode = 'terrain')}
				>
					Terrain
				</button>
			</div>

			<div class="flex items-center gap-3 rounded-lg bg-slate-800 px-4 py-2">
				<span class="h-3 w-3 rounded-full" style="background: {playerNation.color}"></span>
				<span class="font-bold text-white">{playerNation.name}</span>
				<div class="flex gap-3 text-xs">
					<span class="text-emerald-400">🏭 {playerNation.civFactories}</span>
					<span class="text-red-400">⚙️ {playerNation.milFactories}</span>
					<span class="text-purple-400">👥 {formatNumber(playerNation.manpower)}</span>
				</div>
			</div>
		</div>

		<div class="relative flex flex-1 overflow-hidden">
			<!-- Map -->
			<div
				class="relative flex-1 overflow-hidden bg-slate-900"
				style="cursor: {isDragging ? 'grabbing' : movementMode ? 'crosshair' : 'grab'}"
				onmousedown={handleMapMouseDown}
				onmousemove={handleMapMouseMove}
				onwheel={handleMapWheel}
				role="application"
				tabindex="-1"
			>
				<svg
					class="absolute inset-0 h-full w-full"
					style="transform: translate({mapOffset.x}px, {mapOffset.y}px) scale({mapScale}); transform-origin: 0 0;"
					viewBox="0 0 1000 500"
				>
					<rect x="0" y="0" width="1000" height="500" fill="#1e3a5f" opacity="0.2" />

					<!-- Provinces -->
					{#each gameState.nations || [] as nation}
						{#each nation.provinces || [] as province}
							{@const isSelected =
								selectedProvince?.id === province.id ||
								selectedTrainingProvince === province.id ||
								selectedPath.includes(province.id)}
							<path
								d={pointsToPath(province.coordinates)}
								fill={getProvinceColor(province)}
								stroke={isSelected ? '#fbbf24' : '#1e293b'}
								stroke-width={isSelected ? 2.5 : 0.8}
								opacity={isSelected ? 1 : 0.9}
								onclick={() => selectProvince(province)}
								onmouseenter={() => (hoveredProvince = province)}
								onmouseleave={() => (hoveredProvince = null)}
								style="cursor: pointer;"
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

							{#if province.vp > 0}
								<g transform="translate({province.centerX}, {province.centerY - 12})">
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
					{/each}

					<!-- Movement Path -->
					{#if selectedPath.length > 0 && selectedDivision}
						{@const currentProvince = getProvince(selectedDivision.provinceId)}
						{#if currentProvince}
							<path
								d="M {currentProvince.centerX} {currentProvince.centerY} {selectedPath
									.map((id) => {
										const p = getProvince(id);
										return p ? `L ${p.centerX} ${p.centerY}` : '';
									})
									.join(' ')}"
								stroke="#fbbf24"
								stroke-width="3"
								fill="none"
								stroke-dasharray="5,5"
								opacity="0.8"
							/>
						{/if}
					{/if}

					<!-- Divisions -->
					{#if showDivisions}
						{#each gameState.nations || [] as nation}
							{#each nation.divisions || [] as division}
								{@const province = nation.provinces?.find((p: any) => p.id === division.provinceId)}
								{#if province}
									<g
										transform="translate({province.centerX - 7}, {province.centerY + 15})"
										onclick={(e) => selectDivision(division, e)}
										style="cursor: pointer;"
									>
										<rect
											x="0"
											y="0"
											width="14"
											height="14"
											fill={nation.color}
											stroke={selectedDivision?.id === division.id ? '#fbbf24' : '#fff'}
											stroke-width={selectedDivision?.id === division.id ? 2 : 1}
											rx="2"
										/>
										<path d="M 3.5 4 L 7 9 L 10.5 4 L 7 6 Z" fill="white" />
									</g>
								{/if}
							{/each}
						{/each}
					{/if}
				</svg>

				<!-- Overlays -->
				{#if movementMode}
					<div
						class="absolute top-4 left-1/2 -translate-x-1/2 rounded-lg bg-amber-500 p-4 shadow-xl"
					>
						<div class="mb-3 text-center font-semibold text-amber-950">
							Click provinces to plan route
						</div>
						<div class="flex gap-2">
							<button class="btn btn-success btn-sm gap-2" onclick={confirmMovement}>
								<IconCheckmark class="h-4 w-4" /> Confirm
							</button>
							<button class="btn btn-error btn-sm" onclick={cancelMovement}>Cancel</button>
						</div>
					</div>
				{/if}

				{#if activePanel === 'training' && !selectedTrainingProvince}
					<div
						class="absolute top-4 left-1/2 -translate-x-1/2 rounded-lg bg-purple-600 px-6 py-3 text-white shadow-xl"
					>
						Click a province to select training location
					</div>
				{/if}

				<div class="absolute right-4 bottom-4 flex flex-col gap-2">
					<button class="btn btn-circle btn-sm" onclick={() => (showDivisions = !showDivisions)}>
						<IconShield class="h-4 w-4" />
					</button>
					<button class="btn btn-circle btn-sm" onclick={resetView}>
						<IconMap class="h-4 w-4" />
					</button>
				</div>
			</div>

			<!-- Side Panel -->
			<div class="w-96 border-l border-slate-800 bg-slate-900">
				<!-- Tabs -->
				<div class="flex border-b border-slate-800 bg-slate-950">
					<button
						class="flex-1 px-3 py-3 text-xs {activePanel === 'nation'
							? 'bg-slate-800 text-white'
							: 'text-slate-400'}"
						onclick={() => {
							activePanel = 'nation';
							selectedProvince = null;
							selectedDivision = null;
						}}
					>
						<IconGlobe class="mx-auto mb-1 h-4 w-4" /> Nation
					</button>
					<button
						class="flex-1 px-3 py-3 text-xs {activePanel === 'production'
							? 'bg-slate-800 text-white'
							: 'text-slate-400'}"
						onclick={() => {
							activePanel = 'production';
						}}
					>
						<IconFactory class="mx-auto mb-1 h-4 w-4" /> Production
					</button>
					<button
						class="flex-1 px-3 py-3 text-xs {activePanel === 'training'
							? 'bg-slate-800 text-white'
							: 'text-slate-400'}"
						onclick={() => {
							activePanel = 'training';
						}}
					>
						<IconShield class="mx-auto mb-1 h-4 w-4" /> Training
					</button>
				</div>

				<!-- Content -->
				<div class="h-[calc(100vh-8rem)] overflow-y-auto p-4">
					{#if activePanel === 'production'}
						<!-- Stockpile -->
						<div class="mb-4 rounded-lg bg-slate-800 p-4">
							<h3 class="mb-3 text-sm font-bold text-white">Equipment Stockpile</h3>
							<div class="grid grid-cols-2 gap-2">
								{#each Object.entries(equipmentStockpile) as [type, amount]}
									<div class="rounded bg-slate-950 p-3">
										<div class="mb-1 text-[10px] text-slate-400 capitalize">
											{type.replace('_', ' ')}
										</div>
										<div
											class="mb-1 font-mono text-xl font-bold"
											style="color: {getEquipmentColor(type)}"
										>
											{formatNumber(amount)}
										</div>
										<div class="text-[9px] text-slate-500">
											+{equipmentProduction[type]?.perTick || 0}/min
										</div>
									</div>
								{/each}
							</div>
						</div>

						<!-- Allocation -->
						<div class="rounded-lg bg-slate-800 p-4">
							<h3 class="mb-3 text-sm font-bold text-white">
								Production ({playerNation.milFactories} factories)
							</h3>
							<div class="space-y-3">
								{#each Object.entries(productionAllocation) as [type, percent]}
									<div>
										<div class="mb-1 flex justify-between text-xs text-slate-300">
											<span class="capitalize">{type.replace('_', ' ')}</span>
											<span>{percent}%</span>
										</div>
										<input
											type="range"
											min="0"
											max="100"
											value={percent}
											class="range range-xs"
											oninput={(e) => updateProduction(type, parseInt(e.currentTarget.value))}
										/>
									</div>
								{/each}
							</div>
						</div>
					{:else if activePanel === 'training'}
						<!-- Train New -->
						<div class="mb-4 rounded-lg bg-slate-800 p-4">
							<h3 class="mb-3 text-sm font-bold text-white">Train New Division</h3>

							<select class="select select-sm mb-3 w-full" bind:value={selectedTemplate}>
								<option value="infantry">Infantry Division</option>
								<option value="motorized">Motorized Division</option>
								<option value="armored">Armored Division</option>
							</select>

							{#if selectedTrainingProvince}
								{@const province = getProvince(selectedTrainingProvince)}
								<div class="alert alert-success mb-3 py-2 text-xs">
									<IconMap class="h-4 w-4" />
									<span>{province?.name || 'Unknown'}</span>
									<button
										class="btn btn-ghost btn-xs"
										onclick={() => (selectedTrainingProvince = null)}
									>
										Change
									</button>
								</div>
							{:else}
								<div class="alert mb-3 py-2 text-xs">
									<IconMap class="h-4 w-4" />
									<span>Click a province on map</span>
								</div>
							{/if}

							<!-- Cost -->
							<div class="mb-3 rounded bg-slate-950 p-3">
								<div class="mb-2 text-xs font-bold text-slate-400">Equipment Cost:</div>
								{#each Object.entries(currentTemplate) as [type, amount]}
									{#if amount > 0}
										{@const current = equipmentStockpile[type] || 0}
										{@const enough = current >= amount}
										<div
											class="mb-2 flex justify-between text-xs"
											class:text-green-400={enough}
											class:text-red-400={!enough}
										>
											<span class="capitalize">{type.replace('_', ' ')}</span>
											<span class="font-mono">{amount} / {formatNumber(current)}</span>
										</div>
										{#if !enough}
											<div class="text-[10px] text-amber-400">
												Ready: {formatProductionTime(calculateTimeUntilEnough(type, amount))}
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
								Start Training (10 min)
							</button>
						</div>

						<!-- Queue -->
						<div class="rounded-lg bg-slate-800 p-4">
							<h3 class="mb-3 text-sm font-bold text-white">Training Queue</h3>
							{#if trainingQueue.length > 0}
								<div class="space-y-2">
									{#each trainingQueue as training}
										{@const province = getProvince(training.provinceId)}
										<div class="rounded bg-slate-950 p-3">
											<div class="mb-2 flex justify-between text-sm">
												<span class="text-white">{training.divisionName}</span>
												<span class="badge badge-primary badge-sm"
													>{Math.floor(training.progress || 0)}%</span
												>
											</div>
											<progress
												class="progress progress-primary mb-1 h-2 w-full"
												value={training.progress || 0}
												max="100"
											></progress>
											<div class="text-xs text-slate-400">
												{province?.name || 'Unknown'} • {10 -
													Math.floor((training.progress || 0) / 10)}m left
											</div>
										</div>
									{/each}
								</div>
							{:else}
								<p class="text-center text-xs text-slate-500">No divisions training</p>
							{/if}
						</div>
					{:else if activePanel === 'division' && selectedDivision}
						<div class="rounded-lg bg-slate-800 p-4">
							<h2 class="mb-4 text-lg font-bold text-white">{selectedDivision.name}</h2>

							<div class="mb-4 space-y-2">
								<div>
									<div class="mb-1 flex justify-between text-xs text-slate-400">
										<span>Strength</span>
										<span>{selectedDivision.strength}%</span>
									</div>
									<progress
										class="progress progress-success h-2"
										value={selectedDivision.strength}
										max="100"
									></progress>
								</div>
								<div>
									<div class="mb-1 flex justify-between text-xs text-slate-400">
										<span>Organization</span>
										<span>{selectedDivision.organization}%</span>
									</div>
									<progress
										class="progress progress-info h-2"
										value={selectedDivision.organization}
										max="100"
									></progress>
								</div>
							</div>

							{#if !selectedDivision.moving && !movementMode}
								<button class="btn btn-primary btn-sm btn-block" onclick={startMovement}>
									Plan Movement
								</button>
							{:else if selectedDivision.moving}
								<div class="alert alert-success text-xs">Moving...</div>
							{/if}
						</div>
					{:else}
						<div class="rounded-lg bg-slate-800 p-4">
							<h2 class="mb-4 text-lg font-bold text-white">{playerNation.name}</h2>
							<div class="grid grid-cols-2 gap-3">
								<div class="rounded bg-slate-950 p-3">
									<div class="text-xs text-slate-400">Political Power</div>
									<div class="text-2xl font-bold text-blue-400">{playerNation.politicalPower}</div>
								</div>
								<div class="rounded bg-slate-950 p-3">
									<div class="text-xs text-slate-400">Manpower</div>
									<div class="text-xl font-bold text-purple-400">
										{formatNumber(playerNation.manpower ?? 0)}
									</div>
								</div>
							</div>
						</div>
					{/if}
				</div>
			</div>
		</div>
	</div>
{/if}
