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
		<button type="button" role="tab" id={item.id} aria-controls={panelId}
			aria-selected={active === item.value} tabindex={active === item.value ? 0 : -1}
			onclick={() => { active = item.value; }} onkeydown={event => move(event, index)}>{item.label}</button>
	{/each}
</div>

<style>
	.tabs { display: flex; gap: 4px; }
	button {
		flex: 1 1 0;
		min-width: 0;
		min-height: 44px;
		margin-bottom: -1px;
		padding: 4px 3px;
		border: 1px solid var(--lunar-edge);
		background: var(--lunar-raised);
		color: var(--lunar-text);
		font: var(--game-label);
		overflow-wrap: anywhere;
	}
	button[aria-selected='true'] {
		border-top: 2px solid var(--lunar-sand);
		border-bottom-color: var(--lunar-panel);
		background: var(--lunar-panel);
		color: var(--lunar-sand);
	}
	button:focus-visible { outline: 2px solid var(--lunar-cyan); outline-offset: 1px; }
</style>
