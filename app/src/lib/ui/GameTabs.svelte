<script lang="ts" generics="Value extends string">
	let { items, active = $bindable(), label, panelId }: {
		items: readonly { value: Value; id: string; label: string }[];
		active: Value;
		label: string;
		panelId: string;
	} = $props();

	function move(event: KeyboardEvent, index: number) {
		let next: number;
		switch (event.key) {
			case 'ArrowLeft': next = (index + items.length - 1) % items.length; break;
			case 'ArrowRight': next = (index + 1) % items.length; break;
			case 'Home': next = 0; break;
			case 'End': next = items.length - 1; break;
			default: return;
		}
		event.preventDefault();
		active = items[next].value;
		(event.currentTarget as HTMLElement).parentElement?.querySelectorAll('button')[next]?.focus();
	}
</script>

<div class="tabs" role="tablist" aria-label={label}>
	{#each items as item, index (item.id)}
		<button class="game-key" type="button" role="tab" id={item.id} aria-controls={panelId}
			aria-selected={active === item.value} tabindex={active === item.value ? 0 : -1}
			onclick={() => { active = item.value; }} onkeydown={event => move(event, index)}>{item.label}</button>
	{/each}
</div>

<style>
	.tabs { display: flex; gap: var(--ui-seam); }
	button { flex: 1 1 0; min-width: 0; min-height: var(--ui-key-height); overflow-wrap: anywhere; }
	@media (pointer: coarse) { button { min-height: 44px; } }
</style>
