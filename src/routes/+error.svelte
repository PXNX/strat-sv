<script lang="ts">
	import { page } from '$app/state';
</script>

<svelte:head>
	<title>{page.status} | Strat</title>
</svelte:head>

<main
	class="flex min-h-dvh flex-col items-center justify-center gap-4 bg-slate-950 px-4 text-center text-slate-100"
>
	<div class="text-7xl font-black text-slate-800">{page.status}</div>
	<h1 class="text-xl font-bold">
		{page.status === 404 ? 'Nothing here' : 'Something went wrong'}
	</h1>
	<p class="max-w-md text-sm text-slate-400">
		{page.error?.message ?? 'An unexpected error occurred.'}
	</p>
	<div class="mt-2 flex gap-2">
		<a class="btn btn-primary btn-sm" href="/">Back to the game</a>
		<button class="btn btn-ghost btn-sm" onclick={() => location.reload()}>Reload</button>
	</div>
</main>
