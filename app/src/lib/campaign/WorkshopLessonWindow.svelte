<script lang="ts">
	import { tick } from 'svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import { read, write } from './progress';
	import { workshopExercises } from './workshop-exercises';
	import { workshopLessons } from './workshop-lessons';

	let { id, ready, finished = false, reset = 0, paused = $bindable(false), focus }: {
		id: string; ready: boolean; finished?: boolean; reset?: number;
		paused?: boolean; focus?: () => string | undefined;
	} = $props();

	const lessons = $derived(workshopLessons[id] ?? []);
	const storageKey = $derived('exercise:' + id + ':interactive-lessons:v2');
	// Keep the opening checkpoint IDs used by existing saves.
	const openings: Record<string, string> = {
		'primary-capacity': 'baseline',
		'redis-hot-key': 'baseline',
		'cache-eviction': 'fifo',
		'worker-capacity': 'baseline',
		'embedded-store': 'remote-write',
	};
	const opening = $derived(openings[id] ?? '0');
	let seen = $state<string[]>([]);
	let open = $state(false);
	let answers = $state<Record<number, number>>({});
	let dialog = $state<HTMLDialogElement>();
	let body = $state<HTMLDivElement>();
	let resetSeen = 0;
	const note = $derived(lessons[0]);
	const exercises = $derived(workshopExercises[id]?.[0] ?? []);

	$effect.pre(() => {
		const key = storageKey;
		const restart = reset;
		if (restart !== resetSeen) {
			resetSeen = restart;
			write(key, '[]');
		}
		try {
			const values: unknown = JSON.parse(read(key) ?? '[]');
			seen = Array.isArray(values) ? values.filter((value): value is string => typeof value === 'string') : [];
		} catch { seen = []; }
	});

	$effect(() => {
		if (!ready || finished || !note || seen.includes(opening) || open) return;
		let active = true;
		const check = () => {
			if (active && !document.querySelector('dialog[open]')) open = true;
		};
		const observer = new MutationObserver(records => {
			const dialogChanged = records.some(record => record.target instanceof HTMLDialogElement ||
				Array.from(record.removedNodes).some(node => node instanceof Element &&
					(node.matches('dialog') || node.querySelector('dialog'))));
			if (dialogChanged) check();
		});
		observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
		void tick().then(check);
		return () => { active = false; observer.disconnect(); };
	});

	$effect(() => {
		paused = open;
		if (!open) return;
		note;
		void tick().then(() => {
			if (body) body.scrollTop = 0;
			dialog?.querySelector('h2')?.focus({ preventScroll: true });
		});
	});

	function close() {
		if (open) {
			seen = [...seen, opening];
			write(storageKey, JSON.stringify(seen));
		}
		open = false;
		answers = {};
	}

	function restoreFocus() {
		if (document.querySelector('dialog[open]')) return;
		const selector = focus?.();
		const target = selector ? document.querySelector<HTMLElement>(selector) : null;
		if (target && !target.matches(':disabled')) {
			target.focus({ preventScroll: true });
			if (document.activeElement === target) return;
		}
		document.querySelector<HTMLElement>('[data-teach="menu"]')?.focus({ preventScroll: true });
	}
</script>

<GameWindow bind:dialog bind:body {open} title={note?.title ?? ''} icon="BookOpen"
	dismiss={close} onclose={restoreFocus} dismissOnBackdrop={false}>
	<div class="lesson">
		{#if note}
			{#each note.paragraphs as paragraph}<p>{paragraph}</p>{/each}
			<p><strong>On the floor</strong><br />{note.next}</p>
			{#if note.points?.length}<ul class="points">{#each note.points as point}<li>{point}</li>{/each}</ul>{/if}
			{#if note.paths}
				<figure aria-label="Diagram">
					{#each note.paths as path (path.label)}
						<div class="path"><strong>{path.label}</strong>
							<ol>{#each path.steps as step, index}
								<li>{#if index}<span aria-hidden="true">→</span>{/if}<span>{step}</span></li>
							{/each}</ol>
						</div>
					{/each}
				</figure>
			{/if}
			{#each exercises as exercise, index (exercise.question)}
				<fieldset>
					<legend>{exercise.question}</legend>
					<div class="choices">
						{#each exercise.options as option, choice (option.label)}
							<button class="secondary" aria-pressed={answers[index] === choice}
								onclick={() => { answers[index] = choice; }}>{option.label}</button>
						{/each}
					</div>
					<div class="outcome" role="status">
						{#if answers[index] !== undefined}
							{@const result = exercise.options[answers[index]]}
							<ol>{#each result.steps as step, stepIndex}
								<li>{#if stepIndex}<span aria-hidden="true">→</span>{/if}<span>{step}</span></li>
							{/each}</ol>
							<p>{result.result}</p>
						{/if}
					</div>
				</fieldset>
			{/each}
			{#if note.image}
				<figure class="image"><img src={note.image.src} alt={note.image.alt} /><figcaption>{note.image.caption}</figcaption></figure>
			{/if}

			{#if note.details?.length}
				<details><summary>In production</summary>
					{#each note.details as paragraph}<p>{paragraph}</p>{/each}
				</details>
			{/if}
			{#each lessons.slice(1) as topic (topic.title)}
				<details>
					<summary>{topic.title}</summary>
					{#each topic.paragraphs as paragraph}<p>{paragraph}</p>{/each}
					{#each topic.details ?? [] as paragraph}<p>{paragraph}</p>{/each}
				</details>
			{/each}
		{/if}
	</div>
	{#snippet footer()}
		<button class="primary" onclick={close}>Continue</button>
	{/snippet}
</GameWindow>

<style>
	.lesson { max-width: 64ch; font: 400 15px/1.6 var(--lunar-reading); }
	p { margin: 0 0 14px; }
	figure { margin: 14px 0; padding: 12px; border: 1px solid var(--lunar-edge); background: var(--lunar-inset); }
	.path + .path { margin-top: 10px; }
	ol { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 5px; }
	ol li { display: inline-flex; align-items: center; gap: 5px; max-width: 100%; }
	ol li span:last-child { padding: 2px 7px; border: 1px solid var(--lunar-edge); }
	.image { display: flex; align-items: center; gap: 12px; }
	img { width: 56px; height: auto; image-rendering: pixelated; }
	fieldset { min-width: 0; margin: 12px 0; padding: 10px 12px; border: 1px solid var(--lunar-rim); }
	legend { padding-inline: 5px; font-weight: 600; }
	.choices { display: flex; flex-wrap: wrap; gap: 6px; }
	.choices button { font: 500 14px/1.3 var(--lunar-reading); text-align: start; min-height: 36px; }
	.choices button[aria-pressed='true'] { border-color: var(--lunar-cyan); color: var(--lunar-cyan); }
	.outcome p { margin: 7px 0 0; }
	ul.points { list-style: disc; padding-inline-start: 20px; }
	ul li + li { margin-top: 6px; }
</style>
