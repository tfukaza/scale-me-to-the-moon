<script lang="ts">
	import { routing } from './migration-profile';
	import { Ownership, position, ownerAt } from '../game/resources/ownership';
	import StackMachine from '../factory/StackMachine.svelte';
	let mode = $state('Four servers');
	const map = $derived(new Ownership(4, routing(mode)));
	const tokens = $derived(mode === 'Four servers' ? map.before : map.after);
	const key = position('jo');
	const x = (v: number) => 50 + 39 * Math.sin(2 * Math.PI * v);
	const y = (v: number) => 50 - 39 * Math.cos(2 * Math.PI * v);
</script>

<figure>
	<div class="ring">
		<svg viewBox="0 0 100 100" aria-label="Follow jo clockwise to the next owner">
			<circle cx="50" cy="50" r="39" fill="none" stroke="#719ba8" />
			<line x1={x(key)} y1={y(key)} x2={50 + 0.69 * (x(key) - 50)} y2={50 + 0.69 * (y(key) - 50)} stroke="#efb953" />
			<circle cx={50 + 0.69 * (x(key) - 50)} cy={50 + 0.69 * (y(key) - 50)} r="2" fill="#efb953" />
			<text x="50" y="48">jo ↻</text><text x="50" y="58">Server {'ABCDE'[ownerAt(tokens, key)]}</text>
		</svg>
		{#each tokens as token}
			<span class:newNode={token.owner === 4} style:left={x(token.end) + '%'} style:top={y(token.end) + '%'}
				><StackMachine art="postgresql" />{'ABCDE'[token.owner]}</span
			>
		{/each}
	</div>
	{#each ['Four servers', 'Hash ring', 'Virtual nodes'] as value}
		<button class="secondary" aria-pressed={mode === value} onclick={() => (mode = value)}>{value}</button>
	{/each}
	<figcaption>
		Follow the gold mark clockwise. Code jo belongs to {'ABCDE'[ownerAt(tokens, key)]}. Every E marks the same new
		server.
	</figcaption>
</figure>

<style>
	figure {
		text-align: center;
		margin: 0;
	}
	.ring {
		position: relative;
		width: min(100%, 300px);
		aspect-ratio: 1;
		margin: auto;
	}
	svg {
		width: 100%;
	}
	text {
		fill: #efb953;
		text-anchor: middle;
		font-size: 6px;
	}
	span {
		display: flex;
		align-items: center;
		position: absolute;
		transform: translate(-50%, -50%);
		--art-unit: 0.18px;
		background: #172633;
		font-size: 14px;
	}
	.newNode,
	button[aria-pressed='true'] {
		color: #efb953;
	}
	button {
		margin: 3px;
	}
</style>
