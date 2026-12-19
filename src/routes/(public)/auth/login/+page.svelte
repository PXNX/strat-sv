<!-- src/routes/(public)/auth/login/+page.svelte -->
<script lang="ts">
	import { page } from '$app/state';
	import IconGlobe from '~icons/fluent/globe-24-regular';
	import LogosGoogleIcon from '~icons/logos/google-icon';
</script>

<svelte:head>
	<title>Sign in | Strat</title>
	<meta name="description" content="Sign in to command your nation in Strat." />
</svelte:head>

<main
	class="flex min-h-dvh flex-col items-center justify-center bg-slate-950 px-4 py-10 text-slate-100"
>
	<header class="mb-8 text-center">
		<div class="mb-4 flex justify-center">
			<IconGlobe class="h-16 w-16 text-blue-400" />
		</div>
		<h1 class="text-4xl font-bold tracking-tight">Strat</h1>
		<p class="mt-2 text-lg text-slate-400">Grand strategy, one tick at a time</p>
	</header>

	<div class="card w-full max-w-md border border-slate-800 bg-slate-900 shadow-xl">
		<div class="card-body items-center gap-6 p-6 sm:p-8">
			<a
				class="btn w-full border-[#e5e5e5] bg-white text-black hover:bg-slate-200"
				href={`/auth/login/google?next=${encodeURIComponent(page.url.searchParams.get('next') || '/')}`}
			>
				<LogosGoogleIcon class="h-6 w-6" />
				Continue with Google
			</a>

			<p class="text-center text-xs text-slate-500">
				By signing in you agree to our
				<a class="link link-primary" href="/privacy-policy">privacy policy</a>.
			</p>
		</div>
	</div>
</main>
