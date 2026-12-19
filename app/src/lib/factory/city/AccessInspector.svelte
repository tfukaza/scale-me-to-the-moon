<script lang="ts">
	import type { AccessRule } from '../access-rules';
	import {
		cityAccessChoices, cityAccessJobs, cityActors, cityListings, cityRuleLabels,
		type CityAccessJob, type CityActor, type CityListing,
	} from './access';
	let { job, rule, change, run, cacheFirst, changeCacheOrder }: {
		job: CityAccessJob;
		rule: AccessRule;
		change: (rule: string) => void;
		run: (actor: CityActor, listing?: CityListing) => void;
		cacheFirst: boolean;
		changeCacheOrder: (before: boolean) => void;
	} = $props();
	const examples: Record<CityAccessJob, readonly CityActor[]> = {
		price: ['owner', 'merchant', 'reporter', 'guest'],
		preview: ['member', 'creator', 'expired', 'guest', 'reporter'],
		report: ['reporter', 'owner', 'member', 'guest'],
	};
	let actor = $state<CityActor | null>(null);
	let listing = $state<CityListing>('crater-map');
	const listings = Object.keys(cityListings) as CityListing[];
	const selected = $derived(actor ?? examples[job][0]);
</script>

<fieldset>
	<legend>{cityAccessJobs[job].label}</legend>
	<label>
		Access rule
		<select value={rule} onchange={(event) => change(event.currentTarget.value)}>
			{#each cityAccessChoices[job] as choice}
				<option value={choice}>{cityRuleLabels[choice]}</option>
			{/each}
		</select>
	</label>
	<label>
		Try as
		<select value={selected} onchange={(event) => (actor = event.currentTarget.value as CityActor)}>
			{#each examples[job] as example}
				<option value={example}>{cityActors[example].label}</option>
			{/each}
		</select>
	</label>
	{#if job === 'price'}
		<label>
			Listing
			<select bind:value={listing}>
				{#each listings as id}<option value={id}>{cityListings[id].label}</option>{/each}
			</select>
		</label>
	{:else if job === 'preview'}
		<label>
			Cache order
			<select value={cacheFirst ? 'cache-first' : 'access-first'}
				onchange={(event) => changeCacheOrder(event.currentTarget.value === 'cache-first')}>
				<option value="access-first">Check access before lookup</option>
				<option value="cache-first">Look up before checking access</option>
			</select>
		</label>
	{/if}
	<button onclick={() => run(selected, job === 'price' ? listing : undefined)}>Send through live network</button>
	{#if job === 'preview' && selected === 'expired'}
		<button onclick={() => { actor = 'member'; run('member'); }}>Renew this member session and retry</button>
	{/if}
</fieldset>

<style>
	fieldset {
		border: 1px solid var(--lunar-edge);
		margin: 12px 0;
		padding: 8px;
	}
	legend {
		font-weight: 700;
	}
	label {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
		margin: 3px 0 8px;
	}
	select, button {
		font: inherit;
		background-color: var(--lunar-raised);
		color: var(--lunar-light);
		border: 1px solid var(--lunar-rim);
		padding: 4px 7px;
	}
	select {
		max-width: 72%;
		padding-inline-end: var(--ui-select-arrow);
	}
</style>
