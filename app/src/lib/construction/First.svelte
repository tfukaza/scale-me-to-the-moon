<script lang="ts">
	import { tutorialProfile } from '../factory/tutorial-profile';
	import { measurePath, starterPath } from './first';

	let path = $state(starterPath());
	let result = $state.raw<ReturnType<typeof measurePath>>();
	let measured = $state(false);
	function clear() {
		measured = false;
		result = undefined;
	}
	function toggle(part: keyof typeof path) {
		path[part] = !path[part];
		if (!path.app) {
			path.ingress = false;
			path.replies = true;
		}
		if (!path.app || !path.db) path.query = false;
		clear();
	}
</script>

<section aria-label="Your first web server">
	<h3>Rae’s correction</h3>
	<p>Rae edits the eclipse time. Wire a route that saves her change and brings the new version back.</p>
	<div class="rail">
		<span>Modem</span>
		<button class="wire" disabled={!path.app} aria-pressed={path.ingress} onclick={() => toggle('ingress')}>
			{path.ingress ? 'Connected' : 'Connect app'}
		</button>
		<button aria-pressed={path.app} onclick={() => toggle('app')}>{path.app ? 'Remove Node.js' : '+ Node.js'}</button>
		<button class="wire" disabled={!path.app || !path.db} aria-pressed={path.query} onclick={() => toggle('query')}>
			{path.query ? 'Linked' : 'Link database'}
		</button>
		<button aria-pressed={path.db} onclick={() => toggle('db')}>{path.db ? 'Remove primary' : '+ Primary database'}</button>
	</div>
	<p>In {tutorialProfile.sampleSeconds} s after a {tutorialProfile.warmupSeconds} s warmup, at least
		{tutorialProfile.targets.timelyReads}% of readers and one editor checking the latest edit need replies within {tutorialProfile.deadlineMs} ms.</p>
	<div class="actions">
		<button class="measure" onclick={() => { result = measurePath(path); measured = true; }}>Measure</button>
		<button onclick={() => { path = starterPath(); clear(); }}>Reset</button>
		<button disabled={!path.ingress} onclick={() => toggle('replies')}>{path.replies ? 'Block replies to modem' : 'Restore replies to modem'}</button>
	</div>
	<div aria-live="polite">
		{#if result}
			<p class:passed={result.passed} class:failed={!result.passed}>
				{result.passed ? 'Passed' : 'Missed'} · On-time reads {result.check?.onTimePercent == null ? '—' : result.check.onTimePercent.toFixed(1) + '%'}
				· Fresh author reread {result.check?.freshAuthorReplies ?? '—'}
			</p>
			{#if result.trace}
				<p>Editor read · Key {result.trace.key} · Expected version {result.trace.expected} · Received version {result.trace.version} · {result.trace.ms} ms</p>
				<p>Try blocking replies. Can Rae confirm her change if her request reaches storage but the response never reaches her?</p>
			{:else if !path.replies}
				<p>The modem receives no replies. A missing confirmation cannot tell Rae whether the write happened.</p>
			{/if}
		{:else if measured}
			<p class="failed">Incomplete route. Check the modem, app and database connections.</p>
		{/if}
	</div>
</section>

<style>
	section {
		background: var(--lunar-inset);
		color: var(--lunar-text);
		border: 1px solid var(--lunar-edge);
		padding: 16px;
		font: var(--game-reading);
	}
	h3 { color: var(--lunar-sand); margin: 0; }
	.rail, .actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
	button, span {
		padding: 10px;
		color: var(--lunar-light);
		font: var(--game-label);
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-rim);
	}
	button { cursor: pointer; min-height: 44px; }
	button:hover:enabled, button:focus-visible { outline: 2px solid var(--lunar-sand); }
	button:disabled { opacity: .55; cursor: default; }
	button[aria-pressed="true"], .passed { border-color: var(--lunar-mint); color: var(--lunar-mint); }
	.wire { border-style: dashed; }
	.failed { color: var(--lunar-coral); }
	.measure { background: var(--lunar-sand); color: var(--lunar-night); }
	@media (max-width: 760px) { .rail { display: grid; text-align: center; } }
</style>
