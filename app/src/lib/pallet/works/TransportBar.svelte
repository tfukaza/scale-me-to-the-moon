<script lang="ts">
	import type { Snippet } from 'svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { hour } from '../../game/resources/portfolio';
	import { detailSlowdown } from './fleet-trace';
	import { hourLabel } from './calendar-replay';
	import { timestamp } from '$lib/pallet/works/playback';
	import type { RoofSize } from '../../game/resources/node-program';
	import type { Layout } from './construction';
	import type { DispatchWindow } from './dispatch-trace';
	import type { JobTrack } from './job-trace';
	import type { OwnerWindow } from './migration-trace';
	import type { ReadWindow } from './read-trace';
	import type { RowWindow } from './roof-program';
	import type { Lesson } from './tutorial';
	import type { PaceClock } from '$lib/game/pace';
	import type { Shift } from '$lib/pallet/works/catalog';
	import type { ForecastTrace } from '$lib/pallet/works/fleet-trace';
	import type { worksArt } from '$lib/pallet/works/floor';
	import type { Playback } from '$lib/pallet/works/playback';
	import type { OrderCard, Receipt } from '$lib/pallet/works/types';
	import type { MediaQuery } from 'svelte/reactivity';

	let {
		chapterPicker,
		action,
		art,
		at,
		campaign,
		card,
		clock,
		description,
		dispatchFocus,
		dispatchPane,
		end,
		followingJob,
		iconControls,
		items,
		lesson,
		logEntry,
		magnify,
		missingDock,
		play,
		projector,
		readerFocus,
		receipt,
		reset,
		reusable,
		roofRepair,
		rowFocus,
		running,
		time,
		tracingAddress,
		track,
		undoCount,
		watched,
		watchingHours,
		watchRead,
		watchUntil,
		workerLine,
		clearTool,
		customers,
		finish,
		receipts,
		refitSavedRoof,
		restart,
		revealOrders,
		seekFloor,
		toggle,
		undo,
		zoomPacket,
		details = $bindable(),
		panel = $bindable(),
		speed = $bindable(),
	}: {
		chapterPicker: Snippet;
		action: "Replay" | "Pause" | "Resume" | "Run";
		art: Awaited<ReturnType<typeof worksArt>> | undefined;
		at: number;
		campaign: readonly Shift[] | undefined;
		card: OrderCard;
		clock: PaceClock;
		description: string | undefined;
		dispatchFocus: DispatchWindow | undefined;
		dispatchPane: HTMLElement | undefined;
		end: boolean;
		followingJob: JobTrack | undefined;
		iconControls: MediaQuery;
		items: string | undefined;
		lesson: Lesson | undefined;
		logEntry: string | undefined;
		magnify: boolean;
		missingDock: boolean;
		play: Playback;
		projector: number | undefined;
		readerFocus: ReadWindow | undefined;
		receipt: Receipt;
		reset: "Starter" | "Reset";
		reusable: readonly number[] | undefined;
		roofRepair: boolean;
		rowFocus: RowWindow | undefined;
		running: boolean;
		time: number;
		tracingAddress: boolean;
		track: ForecastTrace | undefined;
		undoCount: number;
		watched: { logged: number; counted: number; pending: number; oldestPendingMs: number | undefined; stroke: number | undefined; processing: number; counter: boolean; connected: boolean; } | undefined;
		watchingHours: boolean;
		watchRead: OwnerWindow | undefined;
		watchUntil: number;
		workerLine: HTMLElement | undefined;
		clearTool: () => void;
		customers: () => void;
		finish: () => void;
		receipts: () => void;
		refitSavedRoof: () => void;
		restart: (pins?: readonly number[], sites?: Layout, size?: RoofSize | undefined) => void;
		revealOrders: () => Promise<void>;
		seekFloor: (t: number) => void;
		toggle: () => void;
		undo: () => void;
		zoomPacket: () => void;
		details: boolean;
		panel: 'chapters' | 'targets' | 'receipts' | 'clients' | 'result' | 'intro' | undefined;
		speed: number;
	} = $props();
</script>

<div class="row">
	{#if campaign}{@render chapterPicker()}{/if}
	<button class="play" class:resume={!!lesson && !!time && !end && !running} disabled={!art || missingDock || roofRepair} onclick={toggle} aria-label={action}
		title={roofRepair ? 'Refit the saved roof first' : missingDock ? 'Place the launch dock first' : action}>
		<PixelIcon
				name={running ? 'Pause' : end ? 'Replay' : 'Play'}
				size={18}
			/>
	</button>
	<button class="speed" aria-label="Speed" disabled={watchingHours} title="Playback speed" onclick={() => (speed = speed === 4 ? 0.25 : speed * 2)}
		>{watchingHours ? '1/' + detailSlowdown : speed}×</button
	>
	<button disabled={!undoCount} aria-label="Undo" title="Undo" onclick={undo}>
		<PixelIcon name="Undo" size={18} />
	</button>
	<button data-reset onclick={() => restart()} title={reset} aria-label={reset}>
		<PixelIcon name="RotateCcw" size={18} />
	</button>
	{#if !campaign || !card.site}
		<button onclick={receipts} aria-label="Receipts" title="Receipts" disabled={!!campaign && at < 0}>
			<PixelIcon name="Receipt" size={18} />
		</button>
	{/if}
	{#if campaign && !card.site && receipt.clients?.length}
		<button onclick={customers} aria-label="Customers" title="Customers">
			<PixelIcon name="Users" size={18} />
		</button>
	{/if}
	{#if campaign && !card.site && end}
		<button onclick={() => { if (running) seekFloor(clock.playhead); panel = 'result'; }}
			aria-label="Result" title="Result" class:missed={!play.passed}>
			<PixelIcon name={play.passed ? 'Check' : 'X'} size={18} />
		</button>
	{/if}
	{#if !campaign && reusable}<button onclick={() => restart(reusable)}>Try prior build</button>{/if}
	{#if campaign}
		<button
			data-settings
			aria-label="Show settings"
			aria-pressed={details}
			class:chosen={details}
			title="Show settings (Alt)"
			onclick={() => (details = !details)}><PixelIcon name="Layers3" size={18} /></button
		>
	{/if}
</div>
<div class="row measure">
	{#if roofRepair}<button onclick={refitSavedRoof} title="Make room for the separate modules, then refit the saved roof.">Refit saved modules</button>{/if}
	{#if dispatchPane || (workerLine && projector !== undefined)}
		<button class="order-jump" title="Orders ↓" aria-label="Orders ↓" onclick={revealOrders}>
			<PixelIcon name="Boxes" size={18} /><span>Orders</span><span>↓</span>
		</button>
	{/if}
	{#if campaign && card.cargo && !watched}
		<span hidden id="packet-description">{logEntry || items || description || 'Requested parts'}</span
		>
		<button
			class:chosen={magnify}
			title={magnify ? 'Back to floor' : logEntry ? 'Inspect receipt' : 'Inspect pallet'}
			aria-label={magnify ? 'Back to floor' : logEntry ? 'Inspect receipt' : 'Enlarge packet'}
			aria-describedby="packet-description"
			onclick={zoomPacket}><PixelIcon name="Search" size={18} /></button
		>
	{/if}
	<div class="scrub">
		<output title="Simulated time. The double arrow marks faster playback between detailed passes.">
		{#if running && !(watchRead && watchUntil) && !((readerFocus || dispatchFocus || rowFocus || tracingAddress || followingJob) && watchUntil) && play.pace.compressed(time)}<span class="catchup" aria-hidden="true">»</span>{/if}
			{track && time >= hour ? hourLabel(time) : timestamp(time)}
		</output>
		<input
			aria-label="Replay"
			disabled={missingDock || roofRepair}
			type="range"
			min="0"
			max={receipt.duration}
			step="any"
			value={time}
			oninput={(e) => seekFloor(e.currentTarget.valueAsNumber)}
		/>
	</div>
	<button
		class="finish"
		disabled={!art || missingDock || roofRepair}
		title={roofRepair ? 'Refit the saved roof first' : missingDock ? 'Place the launch dock first' : 'Finish'}
		aria-label="Finish"
		onclick={() => {
			clearTool();
			finish();
		}}
		><PixelIcon name="StepForward" size={18} />{#if campaign && !iconControls.current}<span>Finish</span>{/if}</button
	>
</div>

<style>
	.catchup {
		color: var(--lunar-mint);
	}
	:global(.transport) output {
		text-align: right;
		min-width: 106px;
	}
	:global(.transport) button {
		min-height: 36px;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 7px;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	button,
	input {
		font: var(--game-label);
		background: var(--lunar-raised);
		color: var(--lunar-light);
		border: 0;
		padding: 2px 5px;
	}
	button {
		cursor: pointer;
	}
	button:hover:enabled,
	button.chosen,
	button:focus-visible {
		border-color: var(--lunar-sand);
		color: var(--lunar-sand);
	}
	button:disabled {
		opacity: 0.48;
		cursor: default;
	}
	.row {
		flex-wrap: wrap;
		gap: 6px;
	}
	.play {
		background: var(--lunar-selected);
		border-color: var(--lunar-sand);
		min-width: 92px;
	}
	output {
		margin-left: auto;
		color: var(--lunar-sand);
	}
	input[type='range'] {
		box-sizing: border-box;
		display: block;
		width: 100%;
		margin: 4px 0;
		accent-color: var(--lunar-sand);
		cursor: pointer;
		padding: 0;
	}
	:global(.workbench .game-keys) button:is(.chosen, [aria-pressed=true]) {
		background: var(--desktop-title);
		color: white;
	}
	:global(.workbench .transport) .row { gap: var(--ui-seam); }
	:global(.workbench .transport) .measure { flex: 1 1 170px; max-width: 360px; }
	:global(.workbench .transport) .scrub { min-width: 0; }
	:global(.workbench .transport) button { display: grid; place-items: center; }
	:global(.workbench .transport) .play,
	:global(.workbench .transport) .finish {
		background: var(--desktop-title);
		color: white;
	}
	:global(.workbench) *:is(:global(.bench-target), :global(.transport button), :global(.stepper button), :global(.comparison button), :global(header button)) {
		min-width: var(--ui-key-height);
		min-height: var(--ui-key-height);
		padding: var(--ui-key-padding);
	}
	.missed {
		color: var(--lunar-coral);
	}
	@media (max-width: 740px) {
		button {
			font-size: 12px;
			padding: 7px 6px;
		}
		.row {
			gap: 4px;
		}
		output {
			font: var(--game-label);
			font-size: 11px;
		}
		.play {
			min-width: 67px;
		}
	}
	:global(.flight .transport) .row {
		pointer-events: auto;
		box-sizing: border-box;
		height: 39px;
		flex-wrap: nowrap;
		gap: 2px;
		padding: 0;
		border: 0;
		background: var(--lunar-panel);
	}
	:global(.flight .transport) button {
		min-width: 36px;
		padding: 0 var(--ui-gap);
		height: 100%;
		background: var(--lunar-panel);
	}
	:global(.flight .transport) button:enabled:hover {
		background: var(--lunar-inset);
		color: var(--desktop-title);
	}
	:global(.flight .transport) .play {
		background: var(--desktop-title);
		color: white;
	}
	:global(.flight .transport) button:active { border-color: var(--desktop-pressed); }
	:global(.flight .transport) .play:is(:hover, :focus-visible) {
		background: var(--lunar-light);
		border-color: var(--lunar-rim);
	}
	@media (min-width: 500px) and (max-height: 500px) {
		:global(.flight .transport) .play.resume:global([data-cue])::after {
			content: attr(aria-label);
		}
	}
	:global(.flight .transport) .finish {
		background: var(--desktop-title);
		color: white;
	}
	@media (max-width: 499px) {
		:global(.flight .transport) .order-jump :global(svg) { display: none; }
		:global(.flight .transport) button.order-jump { font-size: 10px; flex-direction: column; gap: 0; padding-inline: 1px; }
	}
	:global(.flight .transport) .finish:enabled:is(:hover, :focus-visible) {
		background: var(--lunar-inset);
		color: var(--desktop-title);
	}
	.scrub {
		flex: 1;
	}
	.measure .scrub {
		display: flex;
		align-items: center;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	:global(.flight .transport) output {
		min-width: 0;
		margin: auto;
		font: var(--game-label);
		white-space: nowrap;
	}
	:global(.flight) .scrub input {
		margin: 0;
		width: 96px;
		height: 17px;
	}
	@media (min-width: 960px) and (pointer: fine) {
		:global(.flight .transport) .row { height: var(--ui-tool-size); }
		:global(.flight .transport) button {
			min-width: var(--ui-tool-size);
			min-height: var(--ui-tool-size);
			padding: var(--ui-key-padding);
			gap: var(--ui-seam);
		}
		:global(.flight) .measure .scrub { gap: 0; }
		:global(.flight .transport) output { line-height: 14px; }
		:global(.flight) .scrub input { height: calc(var(--ui-tool-size) - 14px); padding: 0; }
	}
	@media (max-width: 940px) {
		:global(.flight .transport) button {
			min-width: 33px;
			padding: 4px;
		}
		:global(.flight .transport) .finish span {
			display: none;
		}
		:global(.flight) .scrub input {
			width: 76px;
		}
	}
	@media (max-width: 810px) {
		:global(.flight .transport) .row { height: 42px; }
		:global(.flight .transport) .finish span {
			display: inline;
		}
	}
	@media (max-width: 500px) {
		:global(.flight .transport) button {
			min-width: 32px;
			padding: 3px;
		}
		:global(.flight .transport) .finish span {
			display: none;
		}
		:global(.flight) .scrub input {
			width: clamp(60px, calc(100vw - 316px), 96px);
		}
		:global(.flight .transport) output {
			font-size: 11px;
		}
	}
	@media (max-width: 365px) {
		:global(.flight .transport) .row { gap: 1px; }
		:global(.flight .transport) button {
			min-width: 28px;
			padding: 1px;
		}
		:global(.flight) .scrub input {
			width: 56px;
		}
	}
	@media (max-width: 415px) {
		:global(.flight .transport:has(.order-jump)) button.speed { font-size: 10px; padding-inline: 0; }
		:global(.flight) .measure:has(.order-jump) .scrub input { width: clamp(54px, calc(100vw - 334px), 81px); }
		:global(.flight) .measure:has(.order-jump) output { max-width: 68px; font-size: 10px; white-space: normal; text-align: center; }
	}
	@media (max-width: 385px) {
		:global(.flight .transport:has(.order-jump)) .row { gap: 1px; }
		:global(.flight .transport:has(.order-jump)) button { min-width: 28px; padding-inline: 1px; }
	}
	@media (max-width: 345px) {
		:global(.flight .transport:has(.order-jump)) button.speed { font-size: 9px; }
		:global(.flight) .measure:has(.order-jump) .scrub input { width: 41px; }
		:global(.flight) .measure:has(.order-jump) output { font-size: 9px; max-width: 41px; }
		:global(.flight .transport) button.order-jump { font-size: 9px; }
	}
	:global(.expanse) .missed { color: var(--lunar-coral); }
	:global(.transport) button.missed { color: var(--lunar-coral); }
</style>
