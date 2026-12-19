<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import type { sitePlan } from './construction';
	import { timestamp } from './playback';
	import { scaleSettings } from './scale-settings';
	import { allocationRank } from './scale-run';
	import { capacityLabel, type ScaleTrace } from './scale-trace';
	import { scaleYard, type YardAim } from './scale-yard';
	import type { Socket } from './types';

	let { scale, floor, time, pins, sockets, rebuild, onpreview, pause, seek }: {
		scale: ScaleTrace; floor: ReturnType<typeof sitePlan>; time: number;
		pins: readonly number[]; sockets: readonly Socket[];
		rebuild: (pins: readonly number[]) => void;
		onpreview: (aim?: YardAim) => void; pause: () => void; seek: (time: number) => void;
	} = $props();

	const yard = $derived(scaleYard(floor.camera, floor.bases[2], floor.b.w));
	const box = $derived(yard.box);
	const unit = $derived(floor.unit);
	const compact = $derived(floor.b.compact);
	const width = $derived(floor.b.w * unit);
	const controls = $derived(scaleSettings(sockets));
	const settings = $derived(scale.policy);
	const groups = [[3,4,5],[0,1,2]];
	const names = ['Warm','Reserve','Limit','Base','Max','Zones'];
	let armed = $state(-1);
	let inspecting = $state(-1);
	let pointing = $state(-1);
	let visit = $state.raw<{ scale: ScaleTrace; host: number; origin: number; reply?: number }>();
	const stations: HTMLDivElement[] = [];
	let grip = $state<{ id: number; x: number; y: number; moved: boolean }>();
	const which = $derived(armed >= 0 ? armed : grip?.moved ? 2 : -1);
	const preview = $derived(which >= 0 && pointing >= 0 ? pickPolicy(which, pointing) : undefined);
	const selected = $derived(pointing >= 0 ? pointing : inspecting);
	const waits = $derived(scale.at(time).constraints);
	const cause = $derived(waits.findIndex(item => item.host === inspecting));
	const summary = $derived(waits.map(capacityLabel).join(' · '));
	const next = $derived(inspecting >= 0 && scale.at(time).hosts[inspecting].pod !== 'ready'
		? scale.nextHostChange(time, inspecting) : undefined);
	const back = $derived(visit?.scale === scale && visit.host === inspecting && time !== visit.origin
		? visit.origin : undefined);
	const reply = $derived(back !== undefined ? scale.firstReturnAfterStart(time, inspecting) : undefined);
	const display = $derived(preview ?? settings);
	const columns = $derived(compact ? Math.min(68, Math.floor((width - 20) / 5.9)) :
		Math.min(89, Math.floor((floor.positions[2].x - floor.positions[1].x) * unit / 3) - 5));
	const span = $derived(columns * 3 + 4);
	function center(pad: number, size: number) {
		const margin = size/2 + 8;
		if (compact && !pad) return Math.max(67, Math.min((width - span - 24) / 2, floor.positions[0].x * unit));
		if (compact && pad === 1) return Math.min(width - margin - 10, floor.positions[pad].x * unit);
		return Math.max(margin, Math.min(width - margin, floor.positions[pad].x * unit));
	}
	function pickPolicy(i: number, host: number) {
		const count = allocationRank(host, settings.zones) + 1;
		return controls.change(settings, i, controls.snap(settings, i, count));
	}
	function clear() {
		armed = pointing = inspecting = -1;
		visit = undefined;
		grip = undefined;
	}
	async function reveal(station: number, keyboard: boolean) {
		await tick();
		const panel = stations[station];
		if (!panel) return;
		if (keyboard) panel.querySelector<HTMLButtonElement>('button.status')?.focus({ preventScroll: true });
		const bounds = panel.getBoundingClientRect();
		if (bounds.top < 0 || bounds.bottom > window.innerHeight)
			panel.scrollIntoView({ block: 'center', inline: 'nearest' });
	}
	// The request stays on the Pod that handled it. Inspect a separate
	// capacity constraint without moving the playhead off the refusal.
	function inspectWait(event: MouseEvent) {
		const example = waits[cause + 1];
		pause();
		clear();
		if (example) inspecting = example.host;
		void reveal(example ? 1 : 0, event.detail === 0);
	}
	function followHost(event: MouseEvent) {
		if (next !== undefined) {
			if (back === undefined) visit = { scale, host: inspecting, origin: time };
			seek(next);
		} else if (reply !== undefined && visit) {
			visit = { ...visit, reply };
			seek(reply);
		} else if (back !== undefined) {
			const at = back;
			clear();
			seek(at);
			void reveal(0, event.detail === 0);
		} else inspectWait(event);
	}
	function edit(i: number, pin: number) {
		const policy = controls.change(settings, i, pin);
		clear();
		if (!policy) return;
		const updated = controls.pins(policy);
		if (updated.some((n, j) => n !== pins[j])) rebuild(updated);
	}
	function arm(i: number) {
		pause();
		if (i === 5) { edit(i, (pins[i]+1) % sockets[i].options.length); return; }
		visit = undefined;
		inspecting = pointing = -1;
		armed = armed === i ? -1 : i;
	}
	type Contact = PointerEvent & { currentTarget: HTMLButtonElement };
	function hover(e: Contact) {
		if (grip && grip.id !== e.pointerId) return;
		if (grip && Math.hypot(e.clientX - grip.x, e.clientY - grip.y) > 6) grip.moved = true;
		const b = e.currentTarget.getBoundingClientRect();
		pointing = yard.pick(e.clientX - b.left, e.clientY - b.top);
	}
	function press(e: Contact) {
		if (grip || !e.isPrimary || e.button !== 0) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		pause();
		grip = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
		hover(e);
	}
	function release(e: Contact) {
		if (grip?.id !== e.pointerId) return;
		hover(e);
		const i = which;
		if (i >= 0 && pointing >= 0) {
			const n = allocationRank(pointing, settings.zones) + 1;
			edit(i, controls.snap(settings, i, n));
		} else {
			visit = undefined;
			inspecting = pointing;
			grip = undefined;
		}
	}
	function description() {
		if (which >= 0) {
			if (pointing < 0) return [
				'Tap for warm hosts · 0.08 cr/s',
				'Tap to reserve · 3 s boot · 0.05 cr/s',
				'Tap to cap rentals · 0.08 cr/s in use',
				'Tap for starting Pods · 1 s to start',
				'Tap for Pod ceiling · 1 per 66 reads/s',
			][which];
			if (!preview) return 'Warm + reserved exceeds 64';
			return sockets[which].title + ' → ' + preview[controls.key(which)] + ' · ' + preview.limit + ' sites';
		}
		if (selected >= 0) {
			const s = scale.hostWindow(time, selected);
			const h = s.hosts[selected];
			const lease = h.warm ? 'Warm' : h.reserved ? 'Reserved' : 'Rental';
			const status = h.phase === 'off' ? 'Outside limit' : h.phase === 'starting' ? 'Host booting' :
				h.phase === 'unavailable' ? 'Sold out' : h.phase === 'offline' ? 'Power off' :
				h.phase === 'idle' ? 'Cold' : h.pod === 'starting' ? 'Pod starting' : h.pod === 'none' ? 'No Pod' :
				h.pod === 'draining' ? 'Draining' : h.pod === 'failed' ? 'Pod failed' :
				!h.served && !h.missed ? 'Pod ready' :
				h.served + ' back' + (h.missed ? ' · ' + h.missed + ' lost' : '') + ' · ' + s.from / 1000 + '–' + s.until / 1000 + 's';
			if (back !== undefined && selected === inspecting && visit?.reply === time)
				return 'H' + (selected + 1) + ' · First drawing delivered';
			if (reply !== undefined && selected === inspecting) return 'H' + (selected + 1) + ' · Pod ready';
			return h.zone + ' · H' + (selected + 1) + ' · ' + (h.phase === 'off' ? '' : lease + ' · ') + status;
		}
		const s = scale.at(time);
		if (waits.length) {
			if (waits.length > 1) return summary;
			return summary + (time ? ' · ' + s.billed + ' billed · ' + s.cost + ' cr' :
				' · ' + s.ready + ' online');
		}
		if (s.vacant || s.starting) {
			const empty = s.vacant ? ' · ' + s.vacant + ' without Pods' : '';
			const boot = s.starting ? ' · ' + s.starting + ' booting' : '';
			const online = s.ready + (s.ready === 1 ? ' host online' : ' hosts online');
			return online + empty + boot + (time ? ' · ' + s.cost + ' cr' : ' · Drag for limit');
		}
		if (!time) return 'Drag across sockets to set host limit';
		return s.ready + ' hosts ready · ' + s.billed + ' billed · ' + s.cost + ' cr';
	}
	function podStatus() {
		const s = scale.at(time);
		if (s.waiting && cause >= 0 && waits.length > 1)
			return s.waiting + ' pending · ' + (cause + 1) + '/' + waits.length;
		if (s.warming && s.waiting) return s.warming + ' starting · ' + s.waiting + ' pending';
		if (s.warming && s.active) return 'Pods · ' + s.active + ' ready · ' + s.warming + ' starting';
		if (s.warming) return 'K8s · ' + s.warming + (s.warming === 1 ? ' Pod starting' : ' Pods starting');
		if (!s.waiting && s.loadTarget !== undefined && s.loadTarget > settings.max)
			return s.active + ' ready · Load target ' + s.loadTarget;
		const prefix = width < 520 && s.waiting ? '' : 'K8s · ';
		return prefix + s.active + '/' + s.desired + (s.waiting ? ' Pods · ' + s.waiting + ' pending' : ' Pods ready');
	}
	$effect(() => {
		onpreview(selected >= 0 ? { host: selected, policy: preview, key: controls.key(which) } : undefined);
	});
	onDestroy(() => onpreview());
</script>

<svelte:window onblur={clear} onkeydown={e => { if (e.key === 'Escape') clear(); }} />
<button class="yard" style:left={box.x+'px'} style:top={box.y+'px'} style:width={box.w+'px'} style:height={box.h+'px'}
	aria-label="Host array · Drag to resize or tap to inspect"
	onpointerdown={press} onpointerup={release} onpointermove={hover} onpointercancel={clear}
	onlostpointercapture={() => { if (grip) clear(); }}
	onpointerleave={() => { if (!grip) pointing = -1; }}
	onclick={e => { if (!e.detail) arm(2); }}></button>
{#each yard.banks as b, i}
	{@const zone = scale.frames[0].hosts[i * 16].zone}
	<span class="feed" class:down={scale.at(time).down.includes(zone)}
		style:left={b.x*unit+'px'} style:top={(b.y - 81)*unit+'px'}>{zone}</span>
{/each}
<div class="dock" style:left={center(0, 128)+'px'} style:top={(compact ? 25 : (floor.positions[0].y+30)*unit)+'px'}>
	<strong>Sky crews</strong>
	<button class:loss={scale.at(time).lost > 0} onclick={() => seek(scale.firstMiss ?? scale.peak.until)}
		title="See the first failed request or the best second">
		{#if time}{scale.at(time).returned.toLocaleString('en-US')} back
			<small>{scale.at(time).lost.toLocaleString('en-US')} missed</small>
		{:else}{scale.total.toLocaleString('en-US')}<small>reads</small>{/if}
	</button>
</div>
{#each groups as group, k}
	{@const anchor = center(k + 1, span)}
	<div class="cluster" bind:this={stations[k]} style:width={span+'px'}
		style:left={anchor+'px'}
		style:--right-room={'calc(min(100vw, ' + width + 'px) - ' + (anchor + 6) + 'px)'}
		style:top={(k ? box.y+box.h+3 : compact ? 3 : (floor.positions[1].y+32)*unit)+'px'}>
		{#if !k && waits.length}
			{@const example = waits[cause + 1]}
			<button class="status loss"
				aria-label={example ? 'Inspect pending Pods · ' + capacityLabel(example) + ' · H' + (example.host + 1) :
					'Close pending Pod inspection'}
				onclick={inspectWait}>{podStatus()} {example ? '›' : '×'}</button>
		{:else if k && inspecting >= 0 && inspecting === selected && (next !== undefined || back !== undefined || cause >= 0)}
			{@const more = back === undefined && cause >= 0 && cause + 1 < waits.length}
			<button class="status" onclick={followHost}
				aria-label={next !== undefined ? 'Next change on H' + (selected + 1) + ' at ' + next / 1000 + ' s · ' + description() :
					reply !== undefined ? 'First reply from H' + (selected + 1) + ' · Pod ready' :
					back !== undefined ? 'Back to ' + timestamp(back) + ' · ' + description() :
					(more ? 'Next pending cause' : 'Back to pending Pods') + ' · ' + description()}
				>{description()} {next !== undefined ? '› ' + next / 1000 + ' s' :
					reply !== undefined ? '› First reply' : more ? '· Next cause ›' : '· Back'}</button>
		{:else}
			<strong class:bright={k === 1 && (which >= 0 || (selected < 0 && scale.at(time).vacant > 0))}>
				{k ? description() : podStatus()}
			</strong>
		{/if}
		<div class="bar">
			{#each group as i}
				{@const title = sockets[i].title}
				{@const p = pins[i]}
				<div class="control" class:focus={which === i}>
					<button class="handle" aria-label={title+' · '+sockets[i].options[p]} aria-pressed={armed===i}
						title={sockets[i].help} onclick={() => arm(i)}>
						{width < 360 && i===1 ? 'Hold' : names[i]}<b>{display[controls.key(i)]}</b>
					</button>
					<button class="less" data-decrease={i} aria-label={'Decrease '+title} disabled={!p}
						onclick={() => edit(i,p-1)}>−</button>
					<button class="more" data-increase={i} aria-label={'Increase '+title}
						disabled={p+1===sockets[i].options.length || !controls.change(settings,i,p+1)}
						onclick={() => edit(i,p+1)}>+</button>
				</div>
			{/each}
		</div>
	</div>
{/each}

<style>
	.yard, .dock, .cluster, .feed { position:absolute; color:var(--lunar-light); font:var(--game-label); }
	.yard { background:transparent; border:none; cursor:crosshair; touch-action:none; }
	.feed { background:#132333; padding:1px 5px; border:1px solid #657985; transform:translate(-50%,-50%); pointer-events:none; }
	.feed.down { border-color:var(--lunar-coral); color:var(--lunar-coral); }
	.dock, .cluster { transform:translateX(-50%); display:grid; gap:4px; justify-items:center; grid-template-columns:minmax(0,1fr); }
	.dock { width:128px; }
	strong, button.status { padding:3px 6px; color:#ececda; white-space:nowrap; background:#122130ec; font:inherit; }
	button.status { position:relative; text-decoration:underline; text-underline-offset:3px; }
	button.status::before { content:''; position:absolute; inset:-10px 0 -3px; }
	/* Keep a two-digit pending count on the deck without moving the grips. */
	.cluster strong, .cluster .status { transform: translateX(min(0px, var(--right-room) - 50%)); }
	@media (max-width: 380px) {
		.cluster strong, .cluster .status { font-size:12px; }
	}
	.dock button, .control { background:var(--lunar-panel); border:1px solid #516875; }
	.dock button { padding:4px; color:var(--lunar-mint); }
	small,b { display:block; font:inherit; }
	b { color:var(--lunar-mint); }
	.bright, .focus b { color:#ffda8b; }
	.loss { color:var(--lunar-coral) !important; }
	.bar { display:grid; gap:2px; grid-template-columns:repeat(3,1fr); width:100%; }
	.control { display:grid; grid-template-columns:1fr 1fr; }
	button { padding:0; font:inherit; color:inherit; cursor:pointer; background:var(--lunar-raised); border:0; }
	.handle { grid-column:span 2; padding:4px 0; min-height:35px; background:transparent; }
	button:not(.yard):enabled:hover,.focus { border-color:var(--lunar-mint); color:var(--lunar-mint); }
	.less,.more { height:30px; }
	.more { border-left:1px solid #516875; }
	button:disabled { opacity:.4; cursor:default; }
	button:focus-visible { outline:2px solid var(--lunar-mint); outline-offset:-2px; }
</style>
