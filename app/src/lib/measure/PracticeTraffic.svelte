<script lang="ts">
	let { roles, send }: { roles: readonly string[]; send: (role: string, count: 1 | 5) => readonly string[] } = $props();
	let choice = $state('');
	let replies = $state.raw<readonly string[]>([]);
	let role = $derived(roles.includes(choice) ? choice : roles[0]);
</script>
{#if role}
<details class="probe">
	<summary>Test traffic</summary>
	<label>User type <select value={role} onchange={e => { choice = e.currentTarget.value; replies = []; }}>
		{#each roles as key}<option value={key}>{key}</option>{/each}
	</select></label>
	{#each [1, 5] as const as n}<button type="button" onclick={() => replies = send(role, n)}>{n === 1 ? 'Send one user' : 'Send five users'}</button>{/each}
	<ul aria-live="polite">{#each replies as reply}<li>{reply}</li>{/each}</ul>
</details>
{/if}
<style>
	.probe { padding:.45rem .6rem; border:1px solid var(--edge,#71858a); background:var(--panel,#26303a); color:var(--ink,#eee); font:13px var(--body,sans-serif); }
	summary { cursor:pointer; } label { display:block; margin:.5rem 0; } button,select { font:inherit; padding:.3rem; }
	select { padding-inline-end:var(--ui-select-arrow); }
	ul { margin:.4rem 0 0; padding-left:1rem; max-height:10rem; overflow:auto; }
</style>
