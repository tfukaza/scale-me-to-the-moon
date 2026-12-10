<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';

	let { children, variant = 'secondary', class: extra, type = 'button', ...attributes }:
		HTMLButtonAttributes & { variant?: 'primary' | 'secondary' | 'quiet' } = $props();
</script>

<button {...attributes} {type} class={[variant, extra]}>{@render children?.()}</button>
