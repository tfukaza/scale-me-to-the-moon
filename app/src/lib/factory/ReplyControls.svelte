<script lang="ts">
	import { carriesReplies, type Board } from './topology';
	let { board, selected, sim, revision, change }: {
		board: Board;
		selected: string;
		sim: { flow: ReadonlyMap<string, number>; replyFlow: ReadonlyMap<string, number> };
		revision: number;
		change: (installation: string, blocked: boolean) => void;
	} = $props();
	const lanes = $derived.by(() => {
		revision;
		const nodes = new Map(board.nodes.map(n => [n.id, n]));
		return board.links.flatMap(([from, to, installation, policy]) => {
			if (!installation || (from !== selected && to !== selected)) return [];
			const caller = nodes.get(from), callee = nodes.get(to);
			if (!caller || !callee || !carriesReplies(caller, callee)) return [];
			const key = from + '>' + to;
			return [{ installation, blocked: policy === 'block', name: callee.label + ' → ' + caller.label,
				sent: sim.flow.get(key) ?? 0, returned: sim.replyFlow.get(key) ?? 0 }];
		});
	});
</script>

{#if lanes.length}
	<details class="machine-details">
		<summary>Return traffic</summary>
		{#each lanes as lane (lane.installation)}
			<div class="lane">
				<strong>{lane.name}</strong>
				<small>{lane.sent} requests/s · {lane.returned} replies/s</small>
				<label><input type="checkbox" checked={lane.blocked}
					onchange={e => change(lane.installation, e.currentTarget.checked)} /> Block replies (failure test)</label>
			</div>
		{/each}
	</details>
{/if}

<style>
	.lane { display: grid; gap: 4px; margin: 8px 0; font: 12px var(--mono); }
	small { color: var(--muted); }
	label { display:flex; align-items:center; gap:6px; }
</style>
