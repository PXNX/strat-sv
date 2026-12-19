<!-- src/lib/components/Toasts.svelte -->
<script lang="ts">
	import IconDismiss from '~icons/fluent/dismiss-24-regular';
	import type { ToastMessage } from '#lib/game/ui.ts';

	let { toasts = $bindable([]) }: { toasts: ToastMessage[] } = $props();

	const kindClass: Record<ToastMessage['kind'], string> = {
		info: 'alert-info',
		success: 'alert-success',
		error: 'alert-error'
	};

	function dismiss(id: number) {
		toasts = toasts.filter((toast) => toast.id !== id);
	}
</script>

{#if toasts.length > 0}
	<div class="toast toast-top toast-end z-[60] mt-14 md:mt-0" aria-live="polite">
		{#each toasts as toast (toast.id)}
			<div class="alert {kindClass[toast.kind]} max-w-xs shadow-lg">
				<span class="text-sm">{toast.message}</span>
				<button
					class="btn btn-ghost btn-xs"
					onclick={() => dismiss(toast.id)}
					aria-label="Dismiss notification"
				>
					<IconDismiss class="h-3.5 w-3.5" />
				</button>
			</div>
		{/each}
	</div>
{/if}
