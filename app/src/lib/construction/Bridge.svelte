<script lang="ts">
	import { untrack } from 'svelte';
	import { findChapter } from '../campaign/chapters';
	import { bench, type Bench } from './bridge';
	let { chapter }: { chapter: string } = $props();
	let spec = $derived(findChapter(chapter)!);
	let model = $state.raw<Bench>(untrack(() => bench(chapter)));
	let index = $state(0),
		focus = $state(0),
		notice = $state(''),
		revision = $state(0);
	let measured = $state.raw<ReturnType<Bench['measure']>>();
	let previous = $state.raw<typeof measured>();
	let last = $state.raw<typeof measured>();
	let stations = $derived.by(() => {
		void revision;
		return model.stations();
	});
	const live = $derived.by(() => {
		void revision;
		const attempt = model.live?.();
		return attempt && { done: attempt.run.done };
	});
	let station = $derived(stations[focus] ?? stations[0]);
	let current = untrack(() => chapter);
	$effect(() => {
		if (chapter !== current) {
			current = chapter;
			openGoal(0);
		}
	});
	function openGoal(i: number, carry = false) {
		model = bench(chapter, i, carry ? model.installation : undefined);
		index = i;
		focus = 0;
		notice = '';
		measured = previous = last = undefined;
	}
	function apply(fn: () => void) {
		try {
			const key = station.name;
			fn();
			revision++;
			const selected = stations.findIndex((s) => s.name === key);
			focus = selected < 0 ? 0 : selected;
			notice = '';
			measured = undefined;
		} catch (error) {
			notice = error instanceof Error ? error.message : 'Unable to edit the installation.';
		}
	}
	function measure() {
		try {
			const result = model.measure();
			previous = last;
			last = measured = result;
			notice = '';
			revision++;
		} catch (error) {
			notice = error instanceof Error ? error.message : 'Unable to measure this design.';
		}
	}
</script>

<section class="bench">
	<div class="bar" aria-label="Workloads">
		{#each spec.workloads as _, i}
			<button aria-pressed={i === index} onclick={() => openGoal(i)}>Goal {i + 1}</button>
		{/each}
		<button onclick={() => openGoal(index)}>Reset board</button>
	</div>
	<h3>{model.title}</h3>
	<p>{model.brief}</p>
	<p class="targets">{model.targets}</p>
	<div class="workbench">
		<div class="rack">
			{#each stations as item, i}
				<button aria-pressed={station === item} onclick={() => (focus = i)}>
					{item.name}<small>{item.detail}</small>
				</button>
			{/each}
		</div>
		<div class="inspector">
			<h4>{station.name}</h4>
			{#each station.slots as slot}
				<fieldset disabled={live?.done}>
					<legend>{slot.name}</legend>
					{#if slot.help}<small>{slot.help}</small>{/if}
					{#if slot.choices.length > 12 && slot.choices.every((choice) => Number.isFinite(Number(choice.label)))}
						{@const pos = slot.choices.findIndex((x) => x.active)}
						<div class="bar">
							<button
								disabled={pos <= 0}
								aria-label={'Decrease ' + slot.name}
								onclick={() => apply(slot.choices[pos - 1].apply)}>−</button
							>
							<input
								type="range"
								min="0"
								max={slot.choices.length - 1}
								value={pos}
								aria-label={slot.name}
								aria-valuetext={slot.choices[pos]?.label}
								oninput={(e) => apply(slot.choices[e.currentTarget.valueAsNumber].apply)}
							/>
							<button
								disabled={pos >= slot.choices.length - 1}
								aria-label={'Increase ' + slot.name}
								onclick={() => apply(slot.choices[pos + 1].apply)}>+</button
							>
							<output>{slot.choices[pos]?.label}</output>
						</div>
					{:else}
						<div class="bar">
							{#each slot.choices as choice}
								<button aria-pressed={choice.active} onclick={() => apply(choice.apply)}>{choice.label}</button>
							{/each}
						</div>
					{/if}
				</fieldset>
			{:else}
				<p>Fixed equipment. Choose another machine to edit its settings.</p>
			{/each}
		</div>
	</div>
	<div class="bar">
		<button class="measure" onclick={measure}>{live ? 'Finish run' : 'Measure'}</button>
		{#if index + 1 < spec.workloads.length && measured?.passed}
			<button onclick={() => openGoal(index + 1, true)}>Next goal →</button>
		{/if}
		<small>Practice only · Seed 7143 · No campaign progress saved</small>
	</div>
	{#if notice}<p role="alert">{notice}</p>{/if}
	{#if measured}
		<h4 aria-live="polite">{measured.passed ? 'All targets met' : 'Revise your design'}</h4>
		<div class="results">
			<table>
				<thead
					><tr
						><th>Measurement</th><th>Target</th>{#if previous}<th>Previous</th>{/if}<th>Now</th></tr
					></thead
				>
				<tbody>
					{#each measured.rows as row}
						<tr class:miss={!row.pass}
							><td>{row.label}</td><td>{row.goal}</td>{#if previous}<td
									>{previous.rows.find((x) => x.label === row.label)?.value ?? '—'}</td
								>{/if}<td>{row.goal ? (row.pass ? '✓ ' : '✕ ') : ''}{row.value}</td></tr
						>
					{/each}
				</tbody>
			</table>
		</div>
		{#each measured.evidence ?? [] as trace}
			<details>
				<summary>{trace.title}</summary>
				{#if trace.issue}<p>{trace.issue}</p>{/if}
				<div class="results">
					<table>
						<thead
							><tr
								>{#each trace.columns as title}<th>{title}</th>{/each}</tr
							></thead
						>
						<tbody
							>{#each trace.rows as row}<tr
									>{#each row as cell}<td>{cell}</td>{/each}</tr
								>{/each}</tbody
						>
					</table>
				</div>
			</details>
		{/each}
	{/if}
</section>

<style>
	.bench {
		font: var(--game-reading);
		color: var(--lunar-text);
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.bar {
		display: flex;
		gap: 6px;
		align-items: center;
		flex-wrap: wrap;
	}
	.rack {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}
	.rack button {
		text-align: left;
	}
	.workbench {
		display: grid;
		grid-template-columns: minmax(155px, 30%) minmax(0, 1fr);
		gap: 14px;
		align-items: start;
		margin: 14px 0;
	}
	.inspector {
		background: var(--lunar-inset);
		padding: 12px;
		min-width: 0;
	}
	.targets,
	h4,
	h3 {
		color: var(--lunar-sand);
	}
	h4,
	h3,
	p {
		margin: 10px 0;
	}
	fieldset {
		min-width: 0;
		border: 1px solid var(--lunar-edge);
		padding: 8px;
		margin: 6px 0;
	}
	legend {
		padding: 0 4px;
	}
	button {
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-edge);
		padding: 9px;
		font: var(--game-label);
		color: var(--lunar-light);
		cursor: pointer;
		overflow-wrap: anywhere;
		max-width: 100%;
	}
	button:hover,
	button[aria-pressed='true'] {
		background: var(--lunar-track);
		border-color: var(--lunar-sand);
		color: var(--lunar-sand);
	}
	button:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.measure {
		background: var(--lunar-sand);
		color: var(--lunar-night);
	}
	small {
		display: block;
		font: var(--game-label);
		color: var(--lunar-muted);
		margin: 5px 0;
	}
	input {
		accent-color: var(--lunar-sand);
		max-width: 100%;
	}
	summary {
		cursor: pointer;
		padding: 10px 0;
	}
	.results {
		overflow: auto;
		max-height: 340px;
	}
	table {
		border-collapse: collapse;
		width: 100%;
		font: var(--game-label);
		overflow-wrap: normal;
	}
	th,
	td {
		text-align: left;
		padding: 6px;
		border-bottom: 1px solid var(--lunar-edge);
	}
	.miss,
	[role='alert'] {
		color: #ffb48b;
	}
	@media (max-width: 680px) {
		.workbench {
			grid-template-columns: minmax(0, 1fr);
		}
		.rack {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
