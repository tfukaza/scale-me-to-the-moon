<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import GameSelect from '$lib/ui/GameSelect.svelte';
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';

	import type { Snippet } from 'svelte';
	import UplinkTickets from './UplinkTickets.svelte';
	import PairTickets from './PairTickets.svelte';
	import type { UplinkTrip, UplinkTrace, UplinkFocus, InspectTrip } from './uplink-trace';
	import type { LineMount, OpenHost } from './roof-yard';
	import type { Mark, Socket } from './types';
	import type { Grid } from '../../game/resources/module-grid';
	import { kitInsert } from '../../game/resources/order';
	import { names as partNames } from './packages';
	import { querySnapshot } from '../../game/resources/query-line';
	import { renditionFrame } from './grid-cargo';
	import { kitFrame } from './grid-floor';
	import { originReadAt } from './cache-visit';
	import QueryTray from './QueryTray.svelte';
	import ProgramFloor from './ProgramFloor.svelte';
	import { failedTicket, ticketName, roofCursor, type FollowRows, type RowWindow, type RoofResize, type ProgramReplay, type ProgramTrace } from './roof-program';

	const desktop = new MediaQuery('(min-width: 960px)');
	let { openHost, resize, inspector, mounts, trip, ontrip, uplinkFocus, previousLine, stepped, oninspect, onunpin, rowFocus, onrows, reduced, sockets, pins, program, host, time, resetKey, onedit, onalign, onindex, onpick, seek, onservice, oncustomer, onclose }: {
		openHost: OpenHost;
		resize?: RoofResize;
		mounts?: readonly LineMount[];
		inspector?: Snippet;
		rowFocus?: RowWindow;
		onrows: FollowRows;
		trip?: UplinkTrip;
		uplinkFocus?: UplinkFocus;
		previousLine?: UplinkTrace;
		stepped: boolean;
		oninspect: InspectTrip;
		onunpin: () => void;
		ontrip: (trip: UplinkTrip) => void;
		reduced: boolean;
		sockets: readonly Socket[];
		pins: readonly number[];
		program: ProgramReplay;
		host: ProgramReplay['hosts'][number];
		time: number;
		resetKey: string;
		onedit: (grid: Grid) => void;
		onindex: (slot: number, index: number) => void;
		onpick?: (cell: number) => void;
		onalign: (deck: HTMLCanvasElement, pitch: number) => void;
		seek: (time: number, index?: number) => void;
		onservice: () => void;
		oncustomer: (id: string, start: number, submission: number) => void;
		/** Leaves the roof for the floor. */
		onclose?: () => void;
	} = $props();
	let height = $state(0);
	const ticketId = $props.id();
	let strip = $state<HTMLDivElement>();
	const production = $derived(openHost.play.production);
	const handoff = $derived(production?.handoff(time));
	const uplink = $derived(openHost.play.uplink);
	const pair = $derived(openHost.play.pair);
	const socket = $derived.by(() => {
		void time;
		void stepped;
		return trip?.trace && host.traces.includes(trip.trace) ? uplink?.step : undefined;
	});
	const cursor = $derived(uplink ? undefined : pair ? pair.cursor(time) : roofCursor(host.traces, time, program.options, openHost.play.roofFocus(time), production));
	const controls = $derived(mounts ? []
		: program.options?.settings ?? (program.options?.showSettings
			? sockets.slice(0, program.offset).map((_, index) => index) : []));
	const tickets = $derived(host.tickets ?? host.traces);
	// A read only supplies an address. Describe the part on a loaded tray
	// from the submitted cargo, even if the run later returns a receipt.
	function requestDetail(trace: ProgramTrace) {
		const slip = trace.outcome?.request;
		if (!slip || slip.object !== 'Package' || slip.rendition) return '';
		const part = kitInsert(Number(trace.initial), Number(trace.stamp));
		if (part !== undefined) return ' ' + partNames[part].toLowerCase();
		return slip.address.startsWith('/') ? ' ' + slip.address : ' kit ' + slip.address;
	}
	const jobs = $derived(program.options?.broker);
	const cache = $derived(!!program.options?.cache);
	const allowance = $derived(openHost.play.receipt.checks.find(c => c.resource === 'origin' && c.max)?.target);
	const spent = $derived(cursor && originReadAt(cursor.trace, time));
	const readStamp = (n: number) => 'Origin read ' + n + (allowance === undefined ? '' : '/' + allowance);
	const policies = $derived(!!uplink || !!pair || cache || !!program.options?.pack || !!jobs);
	let setting = $state(-1);
	const activity = $derived.by(() => {
		if (uplink) {
			// A second selection can share the same timestamp.
			void trip;
			void stepped;
			return uplink.activity(time);
		}
		if (jobs || pair) return time > 0 ? cursor?.note : undefined;
		if (!policies) return cursor?.note || (program.hosts.length > 1 ? 'Both counters share this layout.' : undefined);
		if (time > 0 && cursor?.note) return spent ? readStamp(spent) + ' · ' + cursor.note : cursor.note;
		const socket = setting >= 0 ? sockets[setting] : undefined;
		if (!socket) return;
		if (cache) return socket.help;
		const field = socket.ingredient;
		return field ? 'Copy puts the ' + field.part + ' in the ' + field.into + '. Key links to its row.'
			: 'On save copies even keyed parts. On order builds at pickup.';
	});
	// A preview and an HD job can have the same key. Follow the admitted
	// trace only when it changes, leaving manual browsing undisturbed.
	const follow = $derived(policies ? cursor?.trace ?? tickets[0] : cursor?.failed ? cursor.trace : undefined);
	function center(ticket: HTMLButtonElement) {
		if (strip) strip.scrollLeft = ticket.offsetLeft - (strip.clientWidth - ticket.offsetWidth) / 2;
	}
	function followResize(rail: HTMLDivElement) {
		const observer = new ResizeObserver(() => {
			const active = rail.querySelector<HTMLButtonElement>('button[aria-pressed=true]');
			if (active) center(active);
		});
		observer.observe(rail);
		return () => observer.disconnect();
	}
	$effect(() => {
		if (!strip || !follow || (policies && strip.matches(':hover, :active, :focus-within'))) return;
		const button = strip.querySelector<HTMLButtonElement>('button[aria-pressed=true]') ??
			(policies && strip.querySelector('button'));
		if (!button) return;
		if (!jobs) return center(button);
		const left = button.offsetLeft;
		const right = left + button.offsetWidth - strip.clientWidth;
		// Reveal just the clipped edge. Never animate a seek or move the page.
		if (left < strip.scrollLeft) strip.scrollLeft = left;
		else if (right > strip.scrollLeft) strip.scrollLeft = right;
	});
	const trips = $derived(program.table?.trips);
	const frame = $derived(trips?.length ? querySnapshot(trips, time, rowFocus?.trip) : undefined);
	const riding = $derived(rowFocus && time < rowFocus.until ? rowFocus.target?.row : undefined);
	// Selecting a delivery freezes the dock on that handoff. A time-only
	// seek would pause at the beginning of its lift stroke, still empty.
	function review(time: number, delivery?: Mark) {
		seek(time, delivery && openHost.play.receipt.marks.indexOf(delivery));
	}
</script>

<div class="bench" class:clearance={!!program.table || policies} class:policies class:cache class:jobs class:uplink={!!uplink} bind:clientHeight={height}>
	<ProgramFloor {openHost} {onclose} {resize} {mounts} {inspector} {reduced} grid={host.grid} width={host.width} options={program.options} storage={program.storage} table={program.table} {onindex} {onpick} traces={host.traces}
		{time} {resetKey} {onedit} {onalign} focus={socket ? trip?.trace : (jobs || pair) && cursor?.step ? cursor.trace : undefined}
		blockedBy={socket && time >= socket.arrive ? uplink?.blockedBy : undefined} current={socket?.index ?? frame?.reviewed?.review?.index ?? cursor?.step?.index} failed={cursor?.failed}
		overBudget={spent !== undefined && allowance !== undefined && spent > allowance}
		queryFrame={frame} inspectingRow={!!rowFocus?.target && time === rowFocus.until} onshipment={mark => review(mark.at, mark)} {activity}
		maxHeight={height || 520}>
		{#snippet aside(dismissTools, fieldKey, labels)}
			{#if program.table && frame}
				<QueryTray {frame} {time} seek={review} watch={onrows} watching={!!rowFocus} {riding} {fieldKey} />
			{:else}
			{#if controls.length}
				<div class="settings" data-roof-settings={program.options?.settings ? '' : undefined}
					role="group" aria-label={program.options?.pack ? 'Storage layout' : program.options?.cache ? 'Cache policy' : 'Equipment'}>
					{#each controls as i (i)}
						{@const socket = sockets[i]}
						{#if desktop.current}
							<GameSelect label={socket.title} help={socket.help} options={socket.options} index={pins[i]}
								onfocus={() => setting = i} onblur={() => setting = -1}
								onselect={value => {
									if (policies) dismissTools();
									onindex(i, value);
								}}>
								{#snippet icon()}
									{#if socket.ingredient}<span class="cargo" aria-hidden="true" style:--frame={kitFrame(socket.ingredient.part)}></span>{/if}
								{/snippet}
							</GameSelect>
						{:else}
							<button title={socket.help} aria-label={socket.title + ' · ' + socket.options[pins[i]]}
								class:switched={policies && !!pins[i]} onfocus={() => setting = i} onblur={() => setting = -1}
								onclick={() => {
									if (policies) dismissTools();
									onindex(i, (pins[i] + 1) % socket.options.length);
								}}>
								{#if socket.ingredient}<span class="cargo" aria-hidden="true" style:--frame={kitFrame(socket.ingredient.part)}></span>{/if}
								<span>{socket.title}</span><strong>{socket.options[pins[i]]}</strong>
							</button>
						{/if}
					{/each}
				</div>
			{/if}
			{#if uplink}
				<UplinkTickets line={uplink} current={trip} {time} {stepped} focus={uplinkFocus} {previousLine} {oninspect} {onunpin}
					ontrip={entry => { dismissTools(); ontrip(entry); }} />
			{:else if pair}
				<PairTickets {pair} {time} options={program.options} {onservice}
					follow={(trace, instant) => {
						dismissTools();
						pair.following = trace;
						seek(instant);
					}} />
			{:else}
			{@const icons = desktop.current && !labels && (cache || program.options?.pack)}
			<div class="tickets" class:icons class:packing={program.options?.pack} bind:this={strip} {@attach policies ? followResize : undefined}
				data-tool-group role="group" aria-label="Follow a request">
				{#if !policies}<span class="replay"><PixelIcon name="Film" size={18} /></span>{/if}
				{#each tickets as trace, i}
					{@const sent = trace.initial !== undefined}
					{@const name = ticketName(trace, program.options)}
					{@const label = jobs ? name + ' #' + trace.key : name}
					{@const done = time >= (trace.outcome?.at ?? trace.end)}
					{@const failed = done && failedTicket(trace)}
					{@const status = !done ? '' : failed ? '×' : trace.outcome?.stage === 'Refused' ? '↩' : '✓'}
					{@const action = 'Follow request ' + (i + 1) + ' · ' + label + (jobs ? '' : requestDetail(trace)) + ' at ' + trace.at + ' ms'}
					{@const read = originReadAt(trace, time)}
					{@const inlet = trace.steps[0]}
					{@const job = production?.forTrace(trace)}
					{@const proof = job && production?.proof(job, time)}
					{@const warn = proof && proof !== 'Ready'}
					{@const tip = read ? action + ' · ' + readStamp(read)
						: jobs && done && trace.outcome ? trace.outcome.text + (proof ? ' · ' + proof : '') : action}
					{@const load = renditionFrame(trace.submission, job && production?.printed(job, time))}
					{@const frame = load ?? (done && !job ? kitFrame(trace.value, sent && trace.value !== undefined, jobs, trace.stamp) : kitFrame(trace.initial, false, jobs, trace.stamp))}
					{#snippet ticket(id?: string)}
						<button aria-pressed={cursor?.trace.key === trace.key && (!!host.tickets || cursor?.trace === trace)} class:failed class:warn
							aria-label={id ? '#' + (i + 1) + ' ' + label + (done ? failed ? ' · Failed' : ' · Delivered' : '') : action}
							aria-describedby={id ?? (job || read ? ticketId + '-read-' + i : undefined)}
							title={id ? undefined : tip}
							onclick={event => {
								if (policies) {
									dismissTools();
									center(event.currentTarget);
								}
								if (production) production.following = job;
								seek(trace.cache?.focusAt ?? trace.records?.focusAt ?? (inlet ? (inlet.start + (inlet.blockedAt ?? inlet.end)) / 2 : trace.at));
							}}>
							<span class="cargo" aria-hidden="true" style:--frame={frame}></span>
							<span class="ordinal">{jobs ? '#' + trace.key : policies ? i + 1 : '#' + (i + 1)}</span>
							<span class="stamp">{status}</span>
							{#if job}
								<span hidden id={ticketId + '-read-' + i}>{done ? failed ? 'No receipt' : 'Receipt' : 'Pending'} · {proof ?? 'Pending'}</span>
								{#if proof}<span aria-hidden="true" class="proof">{warn ? '!' : '◆'}</span>{/if}
							{:else if read}
								<span class="punch" class:excess={allowance !== undefined && read > allowance} aria-hidden="true"></span>
								<span hidden id={ticketId + '-read-' + i}>{readStamp(read)}</span>
							{/if}
							{#if !icons}{name}{/if}
						</button>
					{/snippet}
					{#if policies && !icons}
						{@render ticket()}
					{:else}
						<HelpTip text={tip} target={ticket} />
					{/if}
				{/each}
			</div>
			{/if}
			{#if jobs}
				<div class="handoff">
					{#if handoff}
						<button class="pilot" title="View this request in Customers" onclick={() => handoff && oncustomer(handoff.customer.id, handoff.start, handoff.submission)}>
							{handoff.receipt}
							<span class:warn={handoff.proof && handoff.proof !== 'Ready'}>{handoff.state}</span>
						</button>
					{:else}
						<span>✓ Queue receipt only<br />Workers finish the job.</span>
					{/if}
					<button onclick={onservice}>Follow workers ↗</button>
				</div>
			{/if}
			{/if}
		{/snippet}
	</ProgramFloor>
</div>

<style>
	.bench { display: grid; align-items: center; height: calc(100dvh - 110px); }
	/* Keep the same camera throughout a run. Leave the crane and its
	   delivery button clear of the expanded results above the yard. */
	@media (min-width: 960px) {
		.clearance {
			--clearance: 100px;
			margin-top: var(--clearance);
			height: calc(100dvh - 110px - var(--clearance));
			align-items: safe center;
		}
		.uplink.clearance { --clearance: 96px; }
	}
	@media (min-width: 960px) and (max-width: 1169px) {
		/* The ticket wraps under the goal at this width. */
		.clearance { --clearance: 152px; }
	}
	.settings { display: grid; grid-template-columns: 1fr 1fr; gap: 0; margin: 0; }
	.settings button { padding-inline: 3px; font-size: 12px; gap: 4px; }
	.settings button:last-child:nth-child(odd) { grid-column: 1 / -1; }
	.settings strong { color: var(--lunar-sand); font-weight: normal; }
	.policies .settings strong { color: var(--lunar-sand); }
	.policies .settings .switched { background: var(--lunar-selected); }
	.policies .settings .switched strong { color: var(--lunar-light); }
	.handoff { display: flex; align-items: center; gap: 4px; margin-top: 3px; font-size: 11px; }
	.handoff span { flex: 1 1 auto; }
	.handoff button { font-size: 12px; min-height: 44px; color: var(--lunar-sand); }
	.handoff .pilot { flex: 1 1 50%; min-width: 0; padding: 1px; font-size: 11px; flex-direction: column; color: var(--lunar-light); }
	.pilot span { flex: none; color: var(--lunar-mint); }
	.jobs .tickets button.warn, .pilot .warn { color: var(--lunar-coral); }
	.proof { position: absolute; top: 16px; right: 2px; color: var(--lunar-mint); }
	.warn .proof { color: var(--lunar-coral); }
	.tickets { position: relative; display: flex; overflow-x: auto; gap: 2px; padding-top: 2px; }
	button {
		display: flex; align-items: center; justify-content: center; flex: 1 0 auto; min-height: 44px; background: var(--lunar-raised);
		color: var(--lunar-light); padding: 0 3px;
		font: var(--game-label); cursor: pointer;
	}
	.replay { display: grid; place-items: center; padding-inline: 3px; }
	.bench:not(.policies) .tickets > :global(.help-tip) { flex: 1 0 80px; }
	.bench:not(.policies) .tickets button {
		position: relative; padding: 0 2px; font-size: 11px; gap: 0;
	}
	.bench:not(.policies) .tickets .cargo {
		flex-shrink: 0; height: calc(32 * var(--u));
		background-size: auto calc(40 * var(--u)); background-position-y: calc(-4 * var(--u));
	}
	@container program (max-width: 1050px) {
		.bench:not(.policies) .tickets > :global(.help-tip) { flex-basis: 64px; }
		.bench:not(.policies) .tickets button { flex-direction: column; font-size: 10px; }
	}
	.cargo {
		--u: max(var(--physical-pixel), round(nearest, 0.92px, var(--physical-pixel)));
		width: calc(32 * var(--u)); height: calc(40 * var(--u));
		background: url('/machines/grid-cargo.png') calc(-32 * var(--u) * var(--frame)) 0 / auto 100% no-repeat;
		image-rendering: pixelated;
	}
	button:hover, button:focus-visible, button[aria-pressed=true] { background: var(--lunar-inset); color: var(--lunar-sand); }
	button[aria-pressed=true] { border-color: var(--desktop-pressed); }
	button.failed { color: var(--lunar-coral); }
	@media (max-width: 959px) {
		.bench { height: max(452px, 100dvh - 282px); }
	}
	@container program (min-width: 651px) and (max-width: 1000px) {
		button { font-size: 11px; padding-inline: 1px; }
	}
	@media (max-width: 665px) {
		.bench { height: auto; }
	}
	@media (min-width: 560px) and (max-width: 959px) and (max-height: 520px) {
		/* Keep the host tabs above the deck and the transport below it. */
		.bench { height: calc(100dvh - 110px); }
	}
	@media (min-width: 960px) and (max-width: 1169px) and (max-resolution: 1.15dppx) {
		/* At 1× the full-size deck needs clearance above the replay bar. */
		.policies.clearance { --clearance: clamp(60px, 100dvh - 505px, 152px); }
		.uplink.clearance { --clearance: clamp(56px, 100dvh - 535px, 152px); }
		.jobs.clearance { --clearance: clamp(60px, 100dvh - 530px, 152px); }
	}
	@media (max-width: 665px), (max-width: 959px) and (max-height: 520px), (min-width: 960px) and (max-height: 740px) {
		/* Give the press its own switch beside the ingredients, leaving the
		   ticket strip directly below the settings without a second scroll. */
		.policies .settings { grid-template-columns: repeat(auto-fit, minmax(52px, 1fr)); gap: 2px; margin-bottom: 3px; }
		.policies .settings button:last-child:nth-child(odd) { grid-column: auto; }
		.policies .settings button {
			flex-direction: column; gap: 1px; padding: 2px 0;
			font-size: 10px; line-height: 1.15;
		}
		.policies .tickets { padding-top: 0; border-top: 0; gap: 2px; }
		.policies .tickets button { padding: 1px 4px; min-height: 36px; font-size: 11px; }
		.policies .cargo {
			height: calc(30 * var(--u)); background-position-y: calc(-5 * var(--u));
			background-size: auto calc(40 * var(--u));
		}
	}
	/* A returning visitor can use the same address at several points on
	   the tour. Keep the visit number and outcome next to the actual kit. */
	.uplink .settings { grid-template-columns: repeat(4, minmax(0, 1fr)); }
	.cache .settings { grid-template-columns: repeat(auto-fit, minmax(72px, 1fr)); }
	.cache .settings button:last-child:nth-child(odd) { grid-column: auto; }
	.uplink .settings button, .cache .settings button { flex-direction: column; gap: 2px; font-size: 11px; }
	.policies .tickets button {
		position: relative; flex-direction: column; gap: 0; padding: 0 0 2px;
		min-width: 44px; min-height: 44px; font-size: 11px;
	}
	.policies .tickets button[aria-pressed=true] { border-color: var(--lunar-sand); background: var(--lunar-selected); }
	/* Keep whole captions in view when the selected request is centered. */
	.tickets.packing:not(.icons) button { flex-basis: calc((100% - 8px) / 5); min-width: 0; }
	.tickets.icons > :global(.help-tip) { flex: 1 0 32px; }
	.policies .tickets.icons button { flex-shrink: 1; min-width: 0; min-height: 40px; padding: 4px 0 0; }
	.tickets.icons .cargo {
		--u: max(var(--physical-pixel), round(down, 1px, var(--physical-pixel)));
		height: calc(32 * var(--u)); background-position-y: calc(-4 * var(--u));
		background-size: auto calc(40 * var(--u));
	}
	.jobs .tickets { padding-top: 0; border-top: 0; }
	.jobs .tickets button { min-width: 54px; }
	.ordinal, .stamp { position: absolute; top: 1px; font-size: 10px; }
	.ordinal { left: 2px; color: var(--lunar-muted); }
	.stamp { right: 2px; }
	/* Leave the delivery check intact when a correct copy cost an extra read. */
	.punch { position: absolute; top: 16px; left: 2px; width: 5px; height: 8px; background: var(--lunar-sand); }
	.punch.excess { background: var(--lunar-coral); height: 14px; }
	@media (min-width: 960px) {
		.bench .settings {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: var(--ui-gap) var(--ui-inset);
			padding: var(--ui-gap);
			margin: 0;
		}
		.cache .settings { grid-template-columns: 1fr 1.4fr 1fr; }
		.settings .cargo { grid-row: 1 / 3; }
		.bench:not(.cache) .settings :global(label:last-child:nth-child(odd)) {
			grid-column: 1 / -1;
			grid-template-columns: 1fr 1fr;
			column-gap: var(--ui-inset);
		}
		.bench:not(.cache) .settings :global(label:last-child:nth-child(odd) > span) { grid-column: 1; }
	}
	@media (min-width: 960px) and (pointer: fine) {
		.bench .settings { gap: var(--ui-seam) var(--ui-gap); padding: var(--ui-seam); }
		.settings button, .handoff button, .tickets button { min-height: var(--ui-tool-size); }
	}
</style>
