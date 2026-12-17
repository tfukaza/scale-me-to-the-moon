<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import { deliveryTime } from './delivery-time';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { PlacementPreview } from './platform-floor';
	import CoreMounts from './CoreMounts.svelte';
	import CraneTarget from './CraneTarget.svelte';
	import BrokerTarget from './BrokerTarget.svelte';
	import CeleryTarget from './CeleryTarget.svelte';
	import VaultTarget from './VaultTarget.svelte';
	import { postgresPads } from '../vault-mounts';
	import { fiberPitchLimit } from './cable-key';
	import { switchSites, toggleSwitch, type FiberSwitch } from './fiber-switches';
	import ConstructionTools from './ConstructionTools.svelte';
	import { foundations, inventory, dismantle, sitePlan, hasJack, sharedFiber, wireSlot, type CutHandle, type Floor, type Layout, type Tool } from './construction';
	import { buildingTiles, taskFootprint } from './workshop-deck';
	import type { Highlight } from './registration';
	import type { Point } from '../../game/polyline';
	import { ChamberTarget } from './chamber-targets';
	import ModuleDeck from './ModuleDeck.svelte';
	import LocalTool from './LocalTool.svelte';
	import type { LocalBay } from './local-bay';
	import { localRise, localSeat } from './local-machine';
	import WorkshopCue from './WorkshopCue.svelte';
	import PowerTapTarget from './PowerTapTarget.svelte';
	import { powerTap } from './power-tap';
	import PodTargets from './PodTargets.svelte';
	import PodGaugeTargets from './PodGaugeTargets.svelte';
	import { podGauge, rackRoof, tryFit, type Detent, type PodPreview } from './pod-gauge';
	import { podPanel } from './pod-panel';
	import type { Lesson, Cue } from './tutorial';
	import { isDispatch, routePin, platformsFor, platformMount, readFilter, tierRise } from './platform';
	import { modelArt, recipeModel } from './model-art';
	import RecipeTrace from './RecipeTrace.svelte';
	import FloorControls from './FloorControls.svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import { mountShellLoop } from '$lib/ui/GameShell.svelte';
	import { packetContents } from '$lib/game/packet-mark';
	import { PaceClock } from '$lib/game/pace';
	import { alignedSpan, pixelDensity } from '$lib/factory/pixel-density';
	import {
		extras,
		playable,
		kitShifts,
		juniorKits,
		gradKits,
		experiments,
		cronLab,
		urlFor,
		type Shift,
	} from '$lib/pallet/works/catalog';
	import {
		Playback,
		amount,
		comparison,
		evidence,
		measure,
		outcome,
		missed,
		passes,
		timestamp,
		goalText,
	} from '$lib/pallet/works/playback';
	import { frames as pieces } from '$lib/pallet/works/parts.json';
	import { examine, geometry, hasPress, worksArt, printFloor } from '$lib/pallet/works/floor';
	import type { Check, Mark, Receipt } from '$lib/pallet/works/types';
	import { poolEntry, poolReplay } from './pool-replay';
	import { names } from '$lib/pallet/works/packages';
	import parts from '$lib/pallet/works/switchbank.json';
	import WorkshopSky from './WorkshopSky.svelte';
	import MachineBadge from '$lib/factory/MachineBadge.svelte';
	import { chapterIndex, chapterMatches } from './chapter-index';
	import { record, resume } from './progress';

	let { campaign: course, tutorial, storage, lab = false }: { campaign?: readonly Shift[]; tutorial?: readonly Lesson[]; storage?: Pick<Storage, 'getItem' | 'setItem'>; lab?: boolean } =
		$props();
	const campaign = $derived(tutorial ?? course);
	const lesson = $derived(tutorial?.find((s) => s === shift));
	let selection = $state<string>();
	let core = $state(-1);
	let inspected = $state(false);
	const boards = $derived(
		campaign?.flatMap((s) => {
			const extra = extras.get(s);
			return extra ? [s, extra] : [s];
		}) ?? [],
	);
	let stored = $state(false);
	let restored = $state(false);
	let memory = new Map<string, readonly number[]>();
	const clock = new PaceClock();
	let field = $state<HTMLDivElement>()!;
	let canvas: HTMLCanvasElement;
	let caseView = $state<HTMLCanvasElement>();
	let magnify = $state(false);
	let collapsed = $state(false);
	let showGoals = $state(false);
	let deckSurface = $state<HTMLCanvasElement>();
	let saved = $state(false);
	let sheet = $state(0);
	let inside = $state(false);
	let carry = $state('');
	let unit = $state(1);
	let split = $state(false);
	function camera() {
		if (!field) return;
		const dpr = devicePixelRatio || 1;
		split = magnify && field.clientWidth < 740;
		const span = split ? 160 : 316;
		const max = magnify
			? Math.min(3.6, (innerHeight * 0.61) / (split ? 104 * play.drawerRows : 104))
			: field.clientWidth < 740
				? 1.4
				: (field.clientWidth * 0.44) / 320;
		let pixels = Math.max(1, Math.floor(Math.min((field.clientWidth - 1) / span, max) * dpr));
		while (pixels > 1 && (alignedSpan(span, pixels / dpr) * pixels) / dpr > field.clientWidth) pixels--;
		unit = pixels / dpr;
	}
	function zoomPacket() {
		if (!magnify && logEntry) return receipts();
		showGoals = collapsed = false;
		magnify = !magnify;
		resize();
		showPacket();
	}
	function showPacket() {
		void tick().then(() => {
			if (campaign) brief?.parentElement?.scrollIntoView({ block: 'start' });
			else if (brief?.previousElementSibling)
				window.scrollBy(0, brief.previousElementSibling.getBoundingClientRect().bottom);
		});
	}

	let panel = $state<'chapters' | 'targets' | 'receipts'>();
	function targets() {
		if (running) seek(clock.playhead);
		panel = 'targets';
	}
	let receiptFocus = $state<number>();
	function inspectMiss(index: number) {
		const mark = receipt.marks[index];
		visit(mark.diagnosis?.pad ?? mark.pad);
		receiptFocus = index;
		receipts();
	}
	function receipts() {
		if (running) seek(clock.playhead);
		panel = 'receipts';
		if (campaign)
			void tick().then(() => {
				const item = document.querySelector<HTMLElement>('.entry.chosen');
				if (receiptFocus !== undefined) item?.focus({ preventScroll: true });
				item?.scrollIntoView({ block: 'center' });
			});
	}
	function dismiss() {
		receiptFocus = undefined;
		panel = undefined;
	}
	let bench = $state<HTMLElement>();
	let platform = $state<HTMLDivElement>();
	let baseFloor = $state.raw<Floor>(geometry(1024, 800, 1, 3));
	let layouts = new Map<string, Layout>();
	let layout = $state.raw<Layout>([]);
	let tool = $state<Tool>();
	let modulePad = $state(-1);
	const floor = $derived(sitePlan(baseFloor, layout));
	const panels = $derived(floor.bases.map((base) => podPanel(floor.camera, base, card.sockets)));
	const hasPodPanels = $derived(panels.some(Boolean));
	const sharedControls = $derived.by(() => {
		const host = card.pads.find(p => p.controlHost !== undefined)?.controlHost;
		if (host === undefined) return;
		const names = card.pads.filter(p => p.controlHost === host).map(p => p.name);
		return names.join(' and ') + ' share slots on ' + card.pads[host].name + '.';
	});
	const taps = $derived(floor.bases.map(base =>
		powerTap(floor.camera, base, receipt.fitted?.[base.pad]?.host, card.sockets)));
	const gauges = $derived(floor.bases.map((base) => podGauge(floor.camera, base, card.sockets)));
	const sizing = $derived(gauges.some(Boolean));
	const minimum = $derived(gauges.find(g => g?.axis === 'minimum'));
	// Pod placement belongs to the scheduler. Both lids point to the same
	// service, while the side of the rental keeps its own lease controls.
	function revealStamps() {
		if (!minimum) return;
		if (running) seek(clock.playhead);
		selected = slot = -1;
		const count = minimum.stops[play.pins[minimum.index]];
		field.querySelector<HTMLButtonElement>('[data-gauge="minimum-' + count + '"]')?.focus();
	}
	let projection = $state.raw<PodPreview>();
	function gaugePreview(choice?: Detent) {
		if (choice && running) seek(clock.playhead);
		projection = choice ? tryFit(play, choice, end ? 0 : time, floor.camera, floor.bases) : undefined;
	}
	function reservationAt(pad: number) {
		void time;
		return projection?.hosts[pad]?.reservation ?? play.stations[pad].reservation;
	}
	function podState(pad: number) {
		if (gauges[pad] && gauges[pad].axis !== 'units' || play.receipt.fitted?.[pad]?.fixedPods ||
			card.pads[pad].controlHost !== undefined) {
			if (projection) return projection.templates[pad];
			if (!time) return play.receipt.fitted?.[pad]?.controller?.[0];
		}
		void time;
		return play.stations[pad].pods;
	}
	let art = $state.raw<Awaited<ReturnType<typeof worksArt>>>();
	let render = $state.raw<ReturnType<typeof printFloor>>();
	let cuts = $state.raw<readonly CutHandle[]>([]);
	let cutting = $state(-1);
	let play = $state.raw(new Playback(playable[0], playable[0].card.start));
	const width = $derived(alignedSpan(split ? 160 : 316, unit)),
		height = $derived(alignedSpan(split ? 104 * play.drawerRows : 104, unit));
	let shift = $derived(play.shift),
		card = $derived(shift.card),
		receipt = $derived(play.receipt);
	const sharedRack = $derived(sizing && receipt.fitted?.some(s => s.fixedPods));
	const shifts = $derived(
		campaign ?? (shift.level ? (shift.rank === 'Junior' ? juniorKits : gradKits) : playable),
	);
	const chapters = $derived(shift.level ? shifts.findLast((s) => s.rank === shift.rank)?.level : undefined);
	const other = $derived(
		(shift.level ? playable : kitShifts).find((s) => s.card.id === card.id && s.card.goal === card.goal),
	);
	let running = $state(false),
		time = $state(0),
		speed = $state(1),
		at = $state(-1);
	let source = $state(-1);
	let linkSlot = $state(-1);
	let leadPreview = $state(-1);
	let preview = $state.raw<PlacementPreview>();
	let details = $state(false);
	let info = $state(false);
	const modules = $derived(!!campaign && card.sockets.some((s) => !!s.module));
	const hosts = $derived(platformsFor(card));
	const building = $derived(!!campaign && card.sockets.some((s) => s.jack !== undefined));
	// Lessons can start with no source on the deck. A disconnected dock
	// can lose a pallet, but nothing can leave a dock that is not built.
	const missingDock = $derived(!!lesson && card.pads.some(p => p.kind === 'client') &&
		!card.pads.some((p, i) => p.kind === 'client' && layout[i]));
	const movable = $derived(inventory(card));
	const attached = $derived(new Set(play.wires.flat()));
	const stock = $derived(modules && !magnify && !details && !running && (!building || modulePad >= 0));
	const installedHosts = $derived(hosts.filter((h) => layout[h.pad]));
	const moduleTargets = $derived(new Map(installedHosts.filter(h => h.bays[0].patch >= 0)
		.map(h => [h.pad, [0, 1, 2].map(tile => new ChamberTarget(tile))])));
	const platformPads = $derived(new Set(hosts.map((h) => h.pad)));
	const readFloor = $derived(hosts.find((h) => h.bays[0].module.input === 'read-cpu'));
	const processors = $derived(play.stations.some(s => s.cores));
	const stampFloor = $derived(hosts.some((h) => h.bays[0].module.input === 'stamp-cpu'));
	const outputs = $derived.by(() => {
		const port = card.sockets[leadPreview]?.module;
		return isDispatch(port?.input) ? port?.outputs : undefined;
	});
	function toggleRoute(i: number) {
		const host = outputs?.indexOf(i) ?? -1;
		if (host < 0) return false;
		place(leadPreview, routePin(play.pins[leadPreview], host));
		return true;
	}
	const cpuLease = $derived(modules ? receipt.checks.find((c) => c.resource === 'cpu') : undefined);
	const moduleFrame = $derived.by(() => {
		// Trace and free scrubbing can land at the very same millisecond.
		void stepped;
		void at;
		void time;
		return play.modules;
	});
	function outage(i: number) {
		// Playback mutates station observations in place on every seek.
		void time;
		const phase = minimum && reservationAt(i)?.phase;
		if (phase) return phase === 'offline' || phase === 'unavailable';
		return moduleFrame?.hosts[i]?.offline || !!play.stations[i].loss;
	}
	const direct = $derived(!!campaign && !!card.controls && !details);
	const wiring = $derived(tool === 'fiber');
	const fittings = $derived(switchSites(play, layout, floor.positions));
	const ghosts = $derived(tool === 'switch' ? fittings.choices.filter(s => s.owner === linkSlot) : undefined);
	const switchable = $derived(new Set(fittings.choices.map(s => s.owner)));
	function fitSwitch(s: FiberSwitch) {
		history.push({ play, layout });
		if (history.length > 32) history.shift();
		undoCount = history.length;
		layout = toggleSwitch(layout, s);
		clearTool();
		saveBuild();
	}
	const operable = $derived(play.pinsByPad.map((indices) =>
		indices.filter((j) => {
			const s = card.sockets[j];
			return !campaign || (!s.local && (s.jack === undefined || (s.dial && play.pins[j] > 0)));
		})));
	const ports = $derived(
		operable.map((indices) => {
			const primary = indices.filter((j) => card.sockets[j].faces);
			if (primary.length) return primary;
			const dials = indices.filter((j) => card.sockets[j].dial && !card.sockets[j].module);
			return dials.length === 1 || dials.some(j => card.sockets[j].cpuSpeed) ? dials : [];
		}),
	);

	let selected = $state(-1),
		slot = $state(-1),
		hover = $state(-1),
		hint = $state(''),
		reduced = $state(false);
	const fiberSlot = (a: number, b: number) => wireSlot(card, a, b, receipt.fitted);
	const candidate = $derived.by((): [number, number] | undefined => {
		const start = wiring ? linkSlot : source;
		if (start < 0 || hover < 0 || fiberSlot(start, hover) < 0 || !layout[start] || !layout[hover]) return;
		return [Math.min(start, hover), Math.max(start, hover)];
	});
	const fiberGroup = $derived.by(() => {
		const index = cutting >= 0 ? cutting : candidate ? fiberSlot(...candidate) : -1;
		if (index < 0) return;
		const group = sharedFiber(card, index, receipt.fitted);
		if (group) return {
			members: group.members,
			hint: (play.pins[index] ? 'Cut ' : 'Connect ') + group.label,
			removing: !!play.pins[index],
		};
	});
	let search = $state(''),
		rank = $state('New Grad');
	let history: { play: Playback; layout: Layout }[] = [];
	let undoCount = $state(0);
	let previous = $state.raw<Receipt>();
	let benchmark = $state.raw<Receipt>();
	let completed = $state<string[]>([]);
	let opened = $state(false);
	const base = $derived(shift.bonus ? shifts.find((s) => extras.get(s) === shift)! : shift);
	const extra = $derived(extras.get(base));
	// A previously absent workshop size can already have a rule in each
	// saved filter. Point out the newly exposed switches before dispatch.
	const newRoute = $derived.by(() => {
		if (!shift.bonus || !direct || running || time || !card.controls) return;
		let size: number | undefined;
		const enabled: string[] = [];
		for (const [i, rail] of card.controls.entries()) {
			const previous = base.card.controls?.[i];
			if (rail.kind !== 'filter' || previous?.kind !== 'filter') continue;
			const key = rail.keys.find((k) => k.size && !previous.keys.some((p) => p.size === k.size));
			if (!key?.size || (size && size !== key.size)) continue;
			size = key.size;
			if (!(rail.masks[play.pins[i]] & key.bit)) continue;
			if (card.sockets[i].readSelection && readFilter(readFloor, play.pins) !== 'ready') continue;
			enabled.push(rail.label);
		}
		if (size) return { size, label: enabled.join(' + ') || 'No route' };
	});
	const previousShift = $derived(shift.bonus ? base : shifts[shifts.indexOf(base) - 1]);
	const reusable = $derived.by(() => {
		if (previousShift?.card.id !== card.id || previousShift.card.sockets.length !== card.sockets.length)
			return;
		if (card.sockets.every((s, i) => s === previousShift.card.sockets[i]))
			return memory.get(previousShift.key);
	});
	const cpuLab = $derived(
		campaign?.map((s) => extras.get(s)).find((s) => s?.card.sockets.some((p) => p.module?.input === 'cpu')),
	);
	const next = $derived(shifts[shifts.indexOf(base) + 1]);
	const cleared = $derived(campaign?.filter((s) => completed.includes(s.key)).length ?? 0);
	const unfinished = $derived(campaign?.find((s) => !completed.includes(s.key)));
	const nextLabel = $derived(
		tutorial
			? 'lesson'
			: next && next.rank !== shift.rank && campaign
				? next.rank
				: next?.card.id === card.id
					? 'goal'
					: 'chapter',
	);
	const nextExtra = $derived.by(() => {
		if (!shift.bonus || next?.card.id !== card.id) return;
		const linked = extras.get(next);
		if (linked?.card.sockets === card.sockets) return linked;
	});
	const end = $derived(time >= receipt.duration);
	const stamp = $derived(receipt.marks[at]);
	const socket = $derived(card.sockets[slot]);
	const bay = $derived(campaign && !receipt.fitted?.[selected]?.offline ? play.bays[selected] : undefined);
	const linkedTool = $derived(bay && play.bays.some((other, i) =>
		i !== selected && other?.slot === bay?.slot && layout[i] && !receipt.fitted?.[i]?.offline));
	let carrying = $state.raw<LocalBay>();
	const aiming = $derived(!!bay && carrying === bay);
	$effect(() => {
		if (carrying !== bay) carrying = undefined;
	});
	function selectLocal(b: LocalBay) {
		// Forwarding builds uses the physical fiber. A module button can
		// pick up the right tool but cannot place a broker or wire it.
		if (b.installed && b.cable !== undefined) {
			if (!layout[b.cable]) chooseTool(b.cable);
			else {
				chooseTool('fiber');
				linkSlot = b.host;
			}
			return;
		}
		carrying = aiming ? undefined : b;
	}
	function commitLocal(b: LocalBay) {
		carrying = undefined;
		place(b.slot, b.installed ? 1 - b.value : b.value);
	}
	const cue = $derived.by((): Cue | undefined => {
		if (!lesson || panel || collapsed) return;
		if (magnify) {
			if (returnToMiss && delivery !== incident)
				return { text: 'This is a different pallet. Return to the floor to check the marked bay.', target: '.enlarge' };
			if (delivery?.input && !inspected && !running) {
				if (!inside)
					return {
						text: 'Check ' + delivery.input.label + ' for the stored contents.',
						target: '[data-input]',
					};
				return { text: 'Now compare the parts that actually came back.', target: '[data-delivery]' };
			}
			return { text: 'Tap the pallet to return to the floor.', target: '.enlarge' };
		}
		if (details)
			return {
				text: 'Step through individual receipts below. Close settings to return to the machines.',
				target: '[data-settings]',
			};
		if (running) return { text: lesson.watch(stamp) };
		if (end && play.passed) return { text: card.lesson };
		if (at >= 0 && !end && (benchmark !== receipt || play.passed))
			return { text: 'Resume to watch the rest, or finish to see every check.', target: '.transport .play' };
		const tip = lesson.guide({
			pins: play.pins,
			selection,
			aiming,
			core,
			lead: linkSlot,
			tool, layout, stock,
			slot,
			selected,
			ran: benchmark === receipt,
			attempted: !!benchmark,
		});
		if (selected >= 0 && !tip.fitting) {
			return { text: 'Close the parts tray to see the next move.', target: '.fitter .close' };
		}
		if (building && modulePad >= 0 && (tip.target?.startsWith('[data-build=') || tip.target === '[data-fiber]'))
			return { text: 'Close the module tray to use the construction tools.', target: '[data-close-stock]' };
		return tip;
	});
	const control = $derived(campaign ? card.controls?.[slot] : undefined);
	function mounted(j: number) {
		const port = card.controls?.[j];
		if (campaign && port?.kind === 'filter' && !card.sockets[j].symbols) {
			const mask = port.masks[play.pins[j]];
			const enabled = port.keys.filter((k) => mask & k.bit);
			return enabled.length ? enabled.map((k) => k.size).join(' + ') + ' crews' : 'None';
		}
		return card.sockets[j].options[play.pins[j]];
	}
	const dispatches = $derived(receipt.fitted?.[selected]?.dispatches);
	// Open parts beside the nearest edge so the selected machine stays visible.
	const above = $derived(
		!modules && floor.b.compact && selected >= 0 && floor.positions[selected]?.y < floor.b.h * 0.46,
	);
	const compared = $derived(comparison(receipt, previous));
	const check = $derived(compared.check);
	const prior = $derived(compared.before);
	const replies = $derived(receipt.stops ?? play.boxes);
	// More than one held order can be reported at the exact closing time.
	// An explicit step at that time must take precedence over the summary.
	let stepped = $state(false);
	const bill = $derived(end && !stepped && !play.passed ? check.bill : undefined);
	const showTrace = $derived(details || (!running && (time > 0 || stepped || end || benchmark === receipt)));
	const compact = $derived(!!campaign && !magnify && !!card.cargo);
	const twoRows = $derived(!!campaign && !card.site && card.cargo === 'order' && card.pads.length >= 5);
	const showingResult = $derived(end && !stepped && play.resultBox >= 0);
	const incident = $derived(receipt.marks[play.problem]);
	// Browsing a successful receipt or scrubbing away from a failed read
	// must leave a route back to the exact delivery the lesson is comparing.
	const returnToMiss = $derived(
		!!lesson && benchmark === receipt && !running && !play.passed && !!incident?.input && !inspected,
	);
	// A traced delivery keeps its own evidence, even when several replies share a timestamp.
	const fault = $derived(
		campaign && !running
			? stepped && stamp && (missed(stamp) || (benchmark === receipt && !play.passed && at === play.problem))
				? stamp
				: end && !stepped && !play.passed
					? incident
					: undefined
			: undefined,
	);
	// A bill, queue or outage has a journal entry of its own. The previous
	// package may belong to another customer, or even another forecast.
	const jobVisit = $derived(stepped && stamp?.inFlight && time < receipt.duration ? stamp : undefined);
	const logEntry = $derived.by(() => {
		if (!campaign || running || jobVisit) return;
		const entry = fault ?? (stepped ? stamp : undefined);
		if (recipe && entry?.op === 'wait') return entry;
		return card.cargo === 'order' && !entry?.order ? entry : undefined;
	});
	const selectedMark = $derived(showingResult ? play.resultBox : logEntry && !stepped ? play.problem : at);
	const fleetBill = (m: Mark) => m.stage === 'Ledger' && m.op === 'work' && !m.order;
	const stationName = (m: Mark) => (fleetBill(m) ? 'Fleet' : card.pads[m.pad].name);
	const pickedOrder = $derived(!running && stepped && stamp?.order && stamp.at === time);
	const pending = $derived(time < receipt.duration && !pickedOrder ? play.pendingOrder : undefined);
	const displayed = $derived.by(() => {
		if (pending) return;
		if (showingResult) return play.resultBox;
		if (pickedOrder) return at;
		return replies.findLast((i) => i <= at);
	});
	const delivery = $derived(displayed === undefined ? undefined : receipt.marks[displayed]);
	// The grade refers to an earlier reply. The shelves at the finish may
	// have caught up already. Rewind before showing their live revisions.
	const receiptRoute = $derived(card.sockets.find(s => s.receiptRoute));
	const postgres = $derived(postgresPads(card.pads));
	const replicated = $derived(play.stations.some(s => s.hasOutbox));
	const recordKey = $derived(!running && replicated && time > 0 && !showingResult
		? (pending ?? delivery)?.key : undefined);
	const readback = $derived(fault ?? (!running && !end ? delivery : undefined));
	const staleRoute = $derived(receiptRoute && readback?.request?.operation === 'Read' &&
		readback.input && !readback.slip?.complete && readback.diagnosis ? receiptRoute : undefined);
	// A wrong version is a failed delivery, even when the trip was fast.
	const deliveryMiss = $derived(!end && delivery && delivery.at <= time && (
		!!staleRoute || (delivery.op === 'reply' &&
			(!!delivery.models?.recipe ||
				(delivery.contents === 'receipts' && delivery.request?.operation === 'Read' && !!delivery.input)) &&
			missed(delivery))
	));
	const showingOrder = $derived(!delivery || saved);
	const input = $derived(inside ? delivery?.input : undefined);
	const request = $derived(showingOrder ? (pending ?? delivery ?? play.preview)?.request : undefined);
	// A full buffer rejected the incoming pallet before a reply could exist.
	const dropped = $derived(delivery?.bufferFull ? delivery.request : undefined);
	const film = $derived(delivery?.product === 'rendered' ? 'Film #' + delivery.key : undefined);
	const stage = $derived(dropped ? 'Dropped' : film ?? delivery?.stage);
	const inspectedStage = $derived(input?.at === undefined ? stage : input.label);
	const order = $derived(input?.order ?? request?.order ?? dropped?.order ?? (delivery ?? play.preview)?.order);
	const pageCount = $derived(Math.max(1, Math.ceil((order?.wells.length ?? 0) / 6)));
	const orderPage = $derived(Math.min(pageCount - 1, sheet));
	const lookupStamps = $derived(
		delivery?.stage === 'Incoming' &&
			delivery.request?.operation === 'Read' &&
			delivery.order === delivery.request.order &&
			!!delivery.order.actual.length,
	);
	const items = $derived(
		film && !showingOrder && !input ? 'Rendered film #' + delivery?.key :
		order?.wells
			.slice(orderPage * 6, orderPage * 6 + 6)
			.flatMap((w) => {
				if (w.reference) {
					const { part, key } = w.reference;
					return [(part === undefined ? 'Linked row ' : names[part] + ' tag ') + key];
				}
				const p = showingOrder ? w.wanted : w.actual;
				if (p?.stamp || packetContents(pending ?? delivery ?? play.preview, showingOrder) === 'receipts') {
					if (!p) return w.wanted ? ['Empty'] : [];
					if (p.stamp) {
						const need = !showingOrder && !w.fits && w.wanted?.stamp;
						return ['#' + p.key + ' · ' + p.stamp + (need ? ' (need ' + need + ')' : '')];
					}
					const via = p.via === 'secondary' ? 'box' : p.via === 'cache' ? 'Redis' : 'direct';
					return [
						'#' +
							p.key +
							(showingOrder || delivery?.stage ? '' : ' ' + via) +
							(!showingOrder && !w.fits && w.wanted ? ' (need #' + w.wanted.key + ')' : ''),
					];
				}
				if (!p) return w.wanted ? ['Missing ' + names[w.wanted.part] + ' ' + w.wanted.key] : [];
				return [
					(showingOrder || w.fits ? '' : '× ') +
						names[p.part] +
						' ' +
						p.key +
						(p.revision === 1 && (request || lookupStamps) ? '' : ' v' + p.revision) +
						(!showingOrder && !input && !w.fits && w.wanted
							? ' (need ' +
								(w.wanted.part === p.part && w.wanted.key === p.key
									? 'v' + w.wanted.revision
									: names[w.wanted.part] + ' ' + w.wanted.key) +
								')'
							: ''),
				];
			})
			.join(' · '),
	);
	const editSteps = $derived(receipt.marks.flatMap((m, i) => (m.models?.edit ? [i] : [])));
	// A read can start after an early save. Only the edit's own records
	// identify its original and confirmed parts across rewinds.
	const recipe = $derived(receipt.marks[editSteps[0]]?.models?.recipe ?? play.preview?.models?.recipe);
	const sample = $derived(recipe ? recipeModel(play.preview?.models, delivery?.models) : 0);
	const recipeSheet = $derived(recipe && art ? 'url("' + art.all[modelArt].src + '")' : undefined);
	const spare = $derived(!!delivery?.models?.engineOnly && !stamp?.models?.edit);
	const confirmation = $derived(recipe && receipt.marks.find((m) => m.models?.edit === 'commit'));
	const savedRecipe = $derived(confirmation && time >= confirmation.at ? confirmation.models?.recipe : undefined);
	const editing = $derived(!!stamp?.models?.edit);
	// While a recipe is in progress, the last delivered rocket can still
	// be the warmup. Keep the current step until the next measured event.
	const recipeStep = $derived(recipe && !end && stamp?.at <= time && stamp !== delivery && stamp.op !== 'reply');
	const viewingRows = $derived(card.cargo === 'models' && (editing || saved || !delivery));
	const nextStep = $derived(editSteps.find((i) => i > at));
	const prevStep = $derived(editSteps.findLast((i) => i < at));
	const pairing = $derived(play.steps.length > 0 && (running || time > 0) && !end);
	const joint = $derived(stamp?.pair ?? stamp?.comparison);
	const pairStep = $derived(joint ? play.comparisons.indexOf(joint) : -1);
	const previousPair = $derived(joint ? play.steps[pairStep - 1] : delivery ? play.steps.at(-1) : undefined);
	const nextPair = $derived(play.steps[pairStep + 1]);
	const description = $derived(
		joint
			? stamp?.text
			: editing || (recipeStep && !saved)
				? stamp?.text
				: viewingRows
					? (inside || spare) && recipe
						? (delivery?.models?.recipe ?? recipe).engines.length + (spare || play.preview?.models?.linkedRight ? ' shared engine rows' : ' embedded engines')
						: (delivery?.models ?? play.preview?.models)?.description
					: saved && delivery?.stored
						? delivery.stored.text
						: request
							? jobVisit?.text ?? request.operation + ' · ' + request.object + ' ' + request.address
							: saved && delivery?.order
								? 'Requested parts'
								: lookupStamps && !input
									? 'Lookup stamps · ' + delivery?.text
									: (input?.text ?? delivery?.text),
	);
	const earlier = $derived(
		replies.findLast((i) => (logEntry ? i < selectedMark : pending ? i <= at : i < (displayed ?? -1))),
	);
	const later = $derived(replies.find((i) => i > selectedMark));
	const result = $derived(end || (benchmark === receipt && !!fault && at === play.problem));
	const faultPad = $derived.by(() => {
		if (bill) return bill.pad;
		if (!fault) return;
		if (fault.diagnosis) return fault.diagnosis.pad;
		if (fleetBill(fault)) return;
		if (fault.routeFault) return fault.routeFault.pad;
		const serving = play.moduleTrace?.worker(fault);
		return (
			play.moduleTrace?.rejectedAt(fault) ?? (serving === undefined ? fault.pad : card.sockets[serving].pad)
		);
	});
	function canWire(i: number) {
		if (tool === 'switch') return switchable.has(i);
		if (!wiring) return false;
		if (linkSlot >= 0) return fiberSlot(linkSlot, i) >= 0;
		return hasJack(card, receipt.fitted, i, layout);
	}
	// Pointer and keyboard targets are transparent hit areas. Project all
	// feedback onto the registered machine feet in the floor depth pass.
	const marks = $derived.by(() => {
		if (running || panel || magnify) return;
		return card.pads.map((_, i): Highlight | undefined => {
			if (fiberGroup?.members.has(i)) return fiberGroup.removing ? 'remove' : 'selected';
			if (tool === 'remove' && movable.has(i)) return 'remove';
			// Aiming a part moves the bracket from the deck to its bay.
			if (modulePad === i && preview?.marks.has(i)) return;
			if (linkSlot === i || selected === i || modulePad === i || source === i) return 'selected';
			if (cue?.target === '[data-pad="' + i + '"]') return 'available';
			if (hover === i && (tool === undefined || canWire(i))) return 'hover';
			if (faultPad === i) return 'remove';
			if (card.site && wiring && linkSlot >= 0 && canWire(i) && play.pins[fiberSlot(linkSlot, i)]) return 'remove';
			if (canWire(i) || outputs?.includes(i) || (source >= 0 && fiberSlot(source, i) >= 0)) return 'available';
		});
	});
	const worker = $derived(
		!running && (stepped || showingResult) ? play.moduleTrace?.worker(stepped ? stamp : delivery) : undefined,
	);
	const lowerWorker = $derived(
		worker !== undefined && !!play.moduleTrace?.isLower(stepped ? stamp : delivery),
	);
	const action = $derived(running ? 'Pause' : end ? 'Replay' : time ? 'Resume' : '▶ Run');
	const reset = $derived(shift.level ? 'Starter' : 'Reset');
	const chapter = $derived(
		(shift.level ? shift.rank + (campaign ? ' · ' : ' kits · ') + shift.level + '/' + chapters : shift.rank) +
			' · ' +
			shift.chapter,
	);
	const goals = $derived(
		shifts
			.filter((g) => g.card.id === card.id)
			.map((g) => {
				const lab = extras.get(g);
				return shift.bonus && lab?.card.sockets === card.sockets ? lab : g;
			}),
	);
	const groupGoals = $derived(compact && goals.length > 3);
	const inspecting = $derived(!running && !!stamp?.slip && !end);
	let brief = $state<HTMLElement>();
	const menu = $derived(chapterIndex(campaign ?? (rank.endsWith(' kits') ? kitShifts : playable)));
	const searching = $derived(!!search.trim());
	const groups = $derived(chapterMatches(menu, rank.replace(' kits', ''), search));
	function visit(pad: number, center = false) {
		const viewport = field.closest('main')!;
		const target = floor.positions[pad];
		const bounds = field.getBoundingClientRect();
		const frame = viewport.getBoundingClientRect();
		const header = brief?.parentElement?.offsetHeight ?? 0;
		viewport.scrollBy({
			left: bounds.left - frame.left + (center ? floor.b.w / 2 : target.x) * floor.unit - viewport.clientWidth / 2,
			top: bounds.top - frame.top + (target.y - 16) * floor.unit - (viewport.clientHeight + header) / 2,
		});
	}
	const site = $derived(card.site && poolReplay(card.site, receipt));
	const entryText = (mark: Mark) => site ? poolEntry(mark, time) : mark.text;
	const leads = $derived(card.site ? play.pinsByPad.map((ports) => {
		const labels: string[] = [];
		for (const pin of ports) {
			const { jack } = card.sockets[pin];
			if (jack !== undefined && play.pins[pin]) labels.push(card.pads[jack].name);
		}
		return labels.join(' · ');
	}) : undefined);
	function resize() {
		if (!field) return;
		camera();
		// The dock sits outside the field. Keep the same framing during playback.
		const room = modules && field.clientWidth > 810 ? innerHeight - (tutorial ? 244 : 168) : undefined;
		const roomPlan = geometry(
			card.site ? field.closest('main')!.clientWidth : field.clientWidth,
			innerHeight,
			devicePixelRatio || 1,
			card.pads.length,
			card.pads[0].kind === 'client' && card.cargo !== 'order',
			!!campaign,
			!!campaign && !!card.controls,
			room,
			stampFloor ? 'stamps' : hosts.length > 0,
			processors
				? play.stations.flatMap(({ cores }, i) => cores && cores.bank.count > (cores.bank.stackOnly ? 1 : 2) ? [i] : [])
				: hosts.filter((h) => h.scale >= 0 && play.pins[h.scale]).map((h) => h.pad),
			processors,
			play.receipt.fitted?.[0]?.localCpus ? 3 : 0,
			card.site,
		);
		baseFloor = { ...roomPlan, tiles: card.pads.map((p, i) => hosts.some((h) => h.pad === i) ? 4 : buildingTiles(p)) };
		if (!magnify && ((stampFloor && floor.b.compact) || readFloor)) unit = floor.unit;
	}
	function saveBuild(visitOnly = false) {
		if (!campaign) return;
		const pins = visitOnly ? undefined : play.pins;
		if (pins) {
			memory.set(shift.key, pins);
			if (building) layouts.set(shift.key, layout);
		}
		try {
			completed = record(storage ?? localStorage, shift, pins, completed, boards, lab ? 'lab' : !!tutorial, building ? layout : undefined);
			stored = true;
		} catch {
			stored = false;
		}
	}
	function seek(t: number, index?: number) {
		stepped = index !== undefined && index >= 0;
		if (card.cargo === 'order' && t >= receipt.duration) saved = false;
		sheet = 0;
		inside = false;
		running = false;
		time = Math.min(receipt.duration, Math.max(0, t));
		at = index ?? (time === 0 && card.cargo === 'order' ? -1 : play.at(time));
		clock.reset(time);
		play.seek(time, stepped ? at : -1);
		render?.(time, reduced);
		if (end) benchmark = receipt;
		if (magnify && logEntry) zoomPacket();
		if (end && play.passed && !completed.includes(shift.key)) {
			completed = [...completed, shift.key];
			saveBuild();
		}
	}
	function finish() {
		showGoals = collapsed = false;
		seek(receipt.duration);
		// Fitting a machine can scroll the header away. On wide floors the
		// receipt sits beside that header, above the order. Reveal both on
		// Finish, keeping manual scrubbing in place.
		if (campaign && !magnify && !card.site)
			void tick().then(() => {
				const hud = brief?.parentElement;
				if (hud && hud.getBoundingClientRect().top < 0) hud.scrollIntoView({ block: 'start' });
			});
	}
	function install(p: Playback, t = 0, sites = layout, intent: 'visit' | 'edit' = 'visit') {
		projection = undefined;
		// The original comparison bench has no construction tray. Keep
		// every machine accessible there even with all fibers unplugged.
		layout = campaign ? foundations(p.shift.card, p.pins, sites) : p.shift.card.pads.map(() => ({ x: 0, y: 0 }));
		const heightsChanged = p.shift.card.sockets.some((s, i) => (s.floorScale || s.coreSizes) && p.pins[i] !== play.pins[i]);
		stepped = false;
		play = p;
		inspected = false;
		if (heightsChanged) resize();
		inside = false;
		carry = '';
		sheet = 0;
		saved = false;
		running = false;
		time = campaign && t >= p.receipt.duration ? 0 : Math.min(t, p.receipt.duration);
		at = time ? p.at(time) : -1;
		clock.reset(time);
		p.seek(time);
		hint = '';
		leadPreview = -1;
		if (end) benchmark = receipt;
		if (!campaign && end && play.passed && !completed.includes(shift.key))
			completed = [...completed, shift.key];
		// Scenario goals inherit the closest earlier checkpoint until an
		// edit or a first win. Practice boards keep independent saves.
		const preview = intent === 'visit' && 'premise' in shift;
		restored = preview && memory.has(shift.key);
		saveBuild(preview);
	}
	function open(s: Shift, advancing = false) {
		dismiss();
		info = false;
		clearTool();
		magnify = false;
		showGoals = collapsed = false;
		if (!campaign) memory.set(shift.key, play.pins);
		selected = slot = -1;
		benchmark = previous = undefined;
		history = [];
		undoCount = 0;
		const continuing = advancing && (!!s.level || cronLab.includes(s)) && shift.card.id === s.card.id;
		// A chapter can have a second bench with different equipment. Keep
		// each build on its own bench when moving between successive goals.
		const compatible = (from?: Shift) =>
			from?.card.id === s.card.id &&
			s.card.sockets.length === from.card.sockets.length &&
			s.card.sockets.every((v, i) => v === from.card.sockets[i]);
		const previousBench = shift.bonus
			? base
			: s.bonus && previousShift
				? extras.get(previousShift)
				: undefined;
		const carried = continuing
			? compatible(shift)
				? play.pins
				: previousBench && compatible(previousBench)
					? memory.get(previousBench.key)
					: undefined
			: undefined;
		const remembered = memory.get(s.key);
		const useCurrent = !s.level && s.bonus && base === shift && s.card.sockets.length === play.pins.length;
		install(new Playback(s, remembered ?? carried ?? (useCurrent ? play.pins : s.card.start)), 0,
			layouts.get(s.key) ?? (carried && compatible(shift) ? layout : []));
		if (continuing)
			carry = campaign
				? remembered
					? 'Build restored'
					: carried
						? 'Build carried over'
						: 'New equipment'
				: remembered
					? 'Restored your earlier build.'
					: carried
						? 'Your build carried over. ' + (s.level ? 'Starter' : 'Reset') + ' loads the example fault.'
						: 'New equipment for this experiment.';
		resize();
		replaceState(
			tutorial
				? '/tutorial?lesson=' + encodeURIComponent(s.key)
				: campaign
					? '/campaign' + urlFor(s).replace('&mode=kits', '')
					: '/preview/pallet-works' + urlFor(s),
			page.state,
		);
		if (campaign) field.closest('main')?.scrollTo(0, 0);
		else if (s.level || cronLab.includes(s)) window.scrollTo(0, 0);
	}
	function restart(pins: readonly number[] = card.start, sites: Layout = []) {
		history.push({ play, layout });
		if (history.length > 32) history.shift();
		undoCount = history.length;
		previous = benchmark;
		clearTool();
		install(new Playback(shift, pins), 0, sites, 'edit');
		selected = slot = -1;
	}
	function place(index: number, value: number) {
		if (running) seek(clock.playhead);
		selected = card.sockets[index].pad;
		slot = index;
		fit(value);
		selected = slot = linkSlot = -1;
	}
	function clearTool() {
		tool = undefined;
		modulePad = selected = slot = linkSlot = hover = source = cutting = -1;
		hint = '';
	}
	function chooseTool(next: Tool) {
		const cancel = next === tool;
		clearTool();
		if (!cancel) tool = next;
	}
	function put(i: number, by: Point) {
		if (layout[i] || tool !== i) return;
		clearTool();
		rebuild(play.pins, layout.with(i, by));
	}
	function cut(index: number) {
		clearTool();
		place(index, 0);
	}
	function connect(a: number, b: number) {
		const index = fiberSlot(a, b);
		if (index < 0 || !layout[a] || !layout[b]) {
			hint = 'No matching sockets';
			return;
		}
		clearTool();
		place(index, play.pins[index] ? 0 : 1);
	}
	function openMachine(i: number, keyboard: boolean) {
		focus(i);
		if (keyboard && selected === i) void tick().then(() => {
			if (selected !== i || !bench) return;
			const choice = bench.querySelector<HTMLButtonElement>('.choices button[aria-pressed="true"]')
				?? bench.querySelector<HTMLButtonElement>('button:enabled');
			choice?.focus();
		});
	}
	function closeParts() {
		const machine = selected;
		clearTool();
		void tick().then(() => field?.querySelector<HTMLButtonElement>('[data-pad="' + machine + '"]')?.focus());
	}
	function focus(i: number) {
		if (tool === 'switch') {
			linkSlot = linkSlot === i ? -1 : i;
			return;
		}
		if (tool === undefined && toggleRoute(i)) return;
		if (wiring) {
			if (linkSlot === i) linkSlot = -1;
			else if (linkSlot < 0) linkSlot = i;
			else connect(linkSlot, i);
			return;
		}
		if (tool === 'remove') {
			if (movable.has(i)) {
				clearTool();
				rebuild(dismantle(card, play.pins, i), layout.with(i, null));
			}
			return;
		}
		if (tool !== undefined) return;
		if (minimum && receipt.fitted?.[i]?.host && !operable[i].length && !details)
			return revealStamps();
		if (running) seek(clock.playhead);
		hint = '';
		if (platform && !details && platformPads.has(i)) {
			selected = slot = -1;
			modulePad = modulePad === i ? -1 : i;
			return;
		}
		modulePad = -1;
		if (building && (!play.bays[i] || receipt.fitted?.[i]?.offline) && (!operable[i].length || card.site) && !details &&
			hasJack(card, receipt.fitted, i, layout)) {
			chooseTool('fiber');
			linkSlot = i;
			return;
		}
		if (selected === i) {
			selected = slot = -1;
			return;
		}
		selected = i;
		slot = operable[i][0] ?? -1;
	}
	function fit(i: number) {
		if (slot < 0 || i === play.pins[slot] || i < 0 || i >= socket.options.length) return;
		const pins = [...play.pins];
		pins[slot] = i;
		rebuild(pins);
	}
	// A move between bays is one edit, including when the CPUs trade places.
	function rebuild(pins: readonly number[], sites = layout) {
		if (running) seek(clock.playhead);
		const fresh = new Playback(shift, pins);
		history.push({ play, layout });
		if (history.length > 32) history.shift();
		undoCount = history.length;
		previous = benchmark;
		install(fresh, end || sites !== layout || (lesson && benchmark === receipt) ? 0 : time, sites, 'edit');
	}
	function undo() {
		const last = history.pop();
		if (!last) return;
		undoCount = history.length;
		previous = benchmark;
		clearTool();
		if (last.play === play) {
			layout = last.layout;
			saveBuild();
		} else install(last.play, end ? 0 : time, last.layout, 'edit');
	}
	// Keep like-for-like comparisons open when stepping through the tray.
	// An event without that view falls back to its own delivery.
	function browseBox(i: number) {
		const row = !!input;
		const order = saved && card.cargo === 'order';
		jump(i);
		if (row && receipt.marks[i]?.input) inside = true;
		if (order && receipt.marks[i]?.request) saved = true;
	}
	function jump(i: number) {
		dismiss();
		if (card.cargo === 'order') saved = false;
		if (i < 0) {
			seek(0, -1);
			return;
		}
		if (i >= receipt.marks.length) {
			seek(receipt.duration);
			return;
		}
		seek(receipt.marks[i].at, i);
		if (
			(receipt.marks[i].slip ||
				receipt.marks[i].stage ||
				receipt.marks[i].comparison ||
				receipt.marks[i].pair ||
				receipt.marks[i].models?.edit) &&
			(floor.b.compact || card.cargo)
		) {
			selected = slot = -1;
			showPacket();
		}
	}
	function toggle() {
		clearTool();
		sheet = 0;
		inside = false;
		if (running) {
			seek(clock.playhead);
			return;
		}
		if (end) seek(0, -1);
		if (card.cargo === 'order') saved = false;
		if (card.cargo && (!campaign || (readFloor && !time && floor.b.compact))) showPacket();
		if (stampFloor && !time && floor.b.compact) {
			const module = platform?.querySelector('[data-tile="2"]');
			if (module && module.getBoundingClientRect().top > innerHeight - 86)
				module.scrollIntoView({ block: 'center' });
		}
		selected = slot = -1;
		running = true;
	}
	function grab(event: DragEvent, i: number) {
		event.dataTransfer?.setData('application/x-factory-lead', String(i));
		source = i;
	}
	function drop(event: DragEvent, i: number) {
		event.preventDefault();
		hover = -1;
		if (event.dataTransfer?.getData('application/x-moon-module') && toggleRoute(i)) return;
		const cable = event.dataTransfer?.getData('application/x-factory-lead');
		if (cable) {
			source = -1;
			connect(Number(cable), i);
			return;
		}
		const raw = event.dataTransfer?.getData('application/x-factory-part');
		if (!raw || selected < 0) return;
		if (i !== selected) {
			hint = 'Fit this part to ' + card.pads[selected].name + '.';
			return;
		}
		fit(Number(raw));
	}
	function choiceStyle(i: number, shape = false) {
		const [sx, sy, w, h] = shape ? pieces[i][5] : parts[i % parts.length][0];
		return (
			'width:calc(' +
			w +
			' * var(--art-unit));height:calc(' +
			h +
			' * var(--art-unit));background-position:calc(-' +
			sx +
			' * var(--art-unit)) calc(-' +
			sy +
			' * var(--art-unit));'
		);
	}
	$effect(() => {
		if (!art) return;
		const a = art,
			p = play,
			view = caseView;
		const handles: CutHandle[] = [];
		const draw = printFloor(canvas, floor.b, floor, a, p, deckSurface, {
			layout: building ? layout : undefined,
			candidate,
			moduleTargets,
			switches: fittings.installed,
			ghosts,
			removing: tool === 'remove',
			cuts: tool === 'remove' ? handles : undefined,
		});
		cuts = handles;
		render = (now, still) => {
			draw(now, still, preview, marks, cutting, aiming ? selected : -1, recordKey, projection);
			if (view) examine(view, a, p, now, still, saved, sheet, inside, showingResult);
		};
	});
	$effect(() => {
		if (caseView && art) {
			void width;
			void height;
			if (!running) examine(caseView, art, play, time, reduced, saved, orderPage, inside, showingResult);
		}
	});
	$effect(() => {
		if (!running) {
			play.seek(time, stepped ? at : -1);
			render?.(time, reduced);
		}
	});
	$effect(() => {
		if (bench && selected >= 0 && !running) {
			void slot;
			bench.scrollIntoView({ block: above ? 'start' : 'nearest' });
		}
	});
	// Seeking can reflow the goal between animation frames, even while paused.
	let snapDeck: (() => void) | undefined;
	$effect(() => {
		void showTrace;
		void compact;
		void collapsed;
		void end;
		snapDeck?.();
	});
	onMount(() => {
		const query = new URLSearchParams(location.search);
		const id = query.get('chapter'),
			goal = Number(query.get('goal')) || 1;
		const course = campaign ?? (query.get('mode') === 'kits' ? kitShifts : playable);
		let recent: Shift | undefined;
		if (campaign) {
			try {
				const data = resume(storage ?? localStorage, boards, lab ? 'lab' : !!tutorial);
				completed = data.completed;
				memory = data.builds;
				layouts = data.layouts;
				if (!id) recent = boards.find((s) => s.key === data.last);
			} catch {
				// A private window can still play the entire course.
			}
		}
		const first =
			course.find((s) => s.card.id === id && s.card.goal === goal) ??
			course.find((s) => s.card.id === id) ??
			course[0];
		const initial =
			(tutorial && tutorial.find((s) => s.key === query.get('lesson'))) ??
			recent ??
			(query.get('extra') === '1' ? (extras.get(first) ?? first) : first);
		install(new Playback(initial, memory.get(initial.key) ?? initial.card.start), 0, layouts.get(initial.key) ?? []);
		rank = initial.rank;
		opened = true;
		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		const change = () => (reduced = motion.matches);
		change();
		motion.addEventListener('change', change);
		const obs = new ResizeObserver(resize);
		obs.observe(field);
		const viewport = field.closest('main')!;
		let dx = 0,
			dy = 0;
		function align() {
			const r = canvas.getBoundingClientRect();
			const step = alignedSpan(1, devicePixelRatio || 1);
			const snap = (n: number) => Math.round(n / step) * step - n;
			dx = snap(r.left + scrollX - dx);
			dy = snap(r.top + scrollY + viewport.scrollTop - dy);
			const stage = field.parentElement!;
			stage.style.left = dx + 'px';
			stage.style.top = dy + 'px';
		}
		snapDeck = align;
		const reg = new ResizeObserver(align);
		reg.observe(canvas);
		reg.observe(field.parentElement!);
		reg.observe(viewport);
		reg.observe(brief!.parentElement!);
		window.addEventListener('resize', align);
		window.addEventListener('resize', resize);
		resize();
		worksArt()
			.then((a) => (art = a))
			.catch((e) => (hint = String(e)));
		const loop = mountShellLoop(
			{
				active: () => running,
				pace: () => play.pace,
				speed: () => speed,
				busy: () => true,
				traffic: () => undefined,
				advance: (t) => {
					if (t >= receipt.duration) {
						finish();
						return receipt.duration;
					}
					// The overlaid module lights and the inspector belong to
					// the same frame as the cargo underneath them.
					play.seek(t);
					time = t;
					at = play.at(t);
					render?.(t, reduced);
					return t;
				},
			},
			clock,
		);
		return () => {
			loop.stop();
			snapDeck = undefined;
			reg.disconnect();
			window.removeEventListener('resize', align);
			obs.disconnect();
			window.removeEventListener('resize', resize);
			motion.removeEventListener('change', change);
		};
	});
</script>

<svelte:head
	><title
		>{tutorial ? 'Tutorial · ' : ''}{card.title} · {campaign ? 'Scale Me to the Moon' : 'Pallet Works'}</title
	></svelte:head
>
<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && !panel) {
			if (showGoals) showGoals = false;
			else if (magnify) zoomPacket();
			else if (selected >= 0) closeParts();
			else clearTool();
		}
		if (campaign && !panel && !e.repeat && e.key === 'Alt') {
			e.preventDefault();
			details = !details;
		}
	}}
/>
{#snippet review()}
	{#if compared.wait >= 0 && (play.passed || check.resource !== 'cpu') && (compared.delta || play.problem < 0 || (incident?.slip?.late && receipt.marks[compared.wait].queue))}
		<div class="row wait">
			<button onclick={() => jump(compared.wait)}>Longest wait</button>{compared.delta ||
				receipt.marks[compared.wait].text}
		</div>
	{/if}
	{#if play.passed}
		{#if !tutorial}<p>{card.lesson}</p>{/if}
		{#if play.inspect >= 0}<button onclick={() => jump(play.inspect)}>Inspect return</button>{/if}
		{#if shift.bonus && play.problem >= 0 && !card.cargo}
			<button onclick={() => jump(play.problem)}>Trace late reply</button>
		{/if}
	{/if}
{/snippet}
{#snippet verdict()}
	<div class="result" class:passed={play.passed} aria-live="polite">
		{#if campaign}
			<details>
				<summary>{play.passed ? 'Why it worked' : 'Review run'}</summary>
				{#if receipt.review?.note && (!receipt.review.onlyHere || receipt.review.box === delivery)}
					<p>{receipt.review.note}</p>
				{/if}
				{#if receipt.revision && incident?.models?.recipe && missed(incident)}
					<p>PostgreSQL began reading at {receipt.revision.read} ms. The new parts were saved at {receipt.revision.committed} ms. Assembly kept the parts it read.</p>
				{/if}
				{#if !play.passed && incident && evidence(incident) !== incident.text}<p>{incident.text}</p>{/if}
				{#if !recipe || !compact}
					<p>{goalText(check)} · {prior ? measure(prior) + ' → ' : ''}{measure(check)}</p>
				{/if}
				{@render review()}
			</details>
		{:else}
			<p>
				<strong>{play.passed ? 'Shipment cleared' : 'Try another arrangement'}</strong>
				{goalText(check)} · {prior ? measure(prior) + ' → ' : ''}{measure(check)}
			</p>
		{/if}
		{#if play.passed && nextExtra && (!campaign || magnify)}
			<button onclick={() => nextExtra && open(nextExtra, true)}>Extra shift · {nextExtra.card.title}</button>
		{/if}
		{#if play.passed && campaign && !unfinished}
			<strong
				>{tutorial ? 'Tutorial' : lab ? 'Lab' : 'Campaign'} complete · {cleared} / {campaign.length}
				{tutorial ? 'lessons' : 'goals'}</strong
			>
			{#if tutorial}<a href="/campaign">Play campaign</a>{/if}
			<a href="/">Main menu</a>
		{:else if play.passed && next && (!campaign || magnify)}<button onclick={() => open(next, true)}
				>Next {nextLabel} →</button
			>
		{:else if play.passed && !next && unfinished}
			<button onclick={() => unfinished && open(unfinished, true)}
				>First unfinished {tutorial ? 'lesson' : 'goal'} →</button
			>
		{:else if !play.passed && play.problem >= 0 && (!campaign || magnify)}<button
				onclick={() => jump(play.problem)}
				>{incident?.models?.edit
					? 'Trace edit'
					: incident?.models
						? 'Trace reply'
						: incident?.assemblies || incident?.pair || incident?.comparison
							? 'Trace joint'
							: incident?.stage === 'Held'
								? 'Trace hold'
								: incident?.slip
									? !incident.slip.complete
										? 'Trace gap'
										: incident.slip.late
											? 'Trace late reply'
											: incident.request?.operation === 'Read' ? 'Trace lookup' : 'Trace delivery'
									: 'Trace incident'}</button
			>{/if}
	</div>
	{#if !campaign}{@render review()}{/if}
	{#if play.passed}
		{#if extra && !shift.bonus}
			<button
				onclick={() => {
					if (extra) {
						open(extra, !!extra.level);
						brief?.scrollIntoView({ block: 'start' });
					}
				}}>Extra shift · {extra.card.title}</button
			>
		{/if}
	{/if}
{/snippet}
{#snippet chapterPicker()}
	<button
		class="pick"
		aria-label={tutorial ? 'Lessons' : 'Chapters'}
		title={tutorial ? 'Lessons and main menu' : 'Chapters and main menu'}
		onclick={() => {
			if (running) seek(clock.playhead);
			rank = campaign
				? shift.rank
				: shift.level
					? shift.rank + ' kits'
					: shift.rank === 'Lab'
						? 'Junior'
						: shift.rank;
			search = '';
			panel = 'chapters';
		}}
		>{#if campaign}<PixelIcon name="Menu" size={18} />{:else}▦ Chapters{/if}</button
	>
{/snippet}
{#snippet transport()}
	<div class="row">
		{#if campaign}{@render chapterPicker()}{/if}
		<button class="play" disabled={!art || missingDock} onclick={toggle} aria-label={action}
			title={missingDock ? 'Place the launch dock first' : action}>
			{#if campaign}<PixelIcon
					name={running ? 'Pause' : end ? 'Replay' : 'Play'}
					size={18}
				/>{:else}{action}{/if}
		</button>
		<button aria-label="Speed" title="Playback speed" onclick={() => (speed = speed === 4 ? 0.25 : speed * 2)}
			>{speed}×</button
		>
		<button disabled={!undoCount} aria-label="Undo" title="Undo" onclick={undo}>
			{#if campaign}<PixelIcon name="Undo" size={18} />{:else}Undo{/if}
		</button>
		<button data-reset onclick={() => restart()} title={reset} aria-label={reset}>
			{#if campaign}<PixelIcon name="RotateCcw" size={18} />{:else}{reset}{/if}
		</button>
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
		{#if campaign && card.cargo}
			<span hidden id="packet-description">{logEntry?.text || items || description || 'Requested parts'}</span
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
				{#if running && play.pace.compressed(time)}<span class="catchup" aria-hidden="true">»</span>{/if}
				{timestamp(time)}
			</output>
			<input
				aria-label="Replay"
				disabled={missingDock}
				type="range"
				min="0"
				max={receipt.duration}
				step="any"
				value={time}
				oninput={(e) => seek(e.currentTarget.valueAsNumber)}
			/>
		</div>
		<button
			class="finish"
			disabled={!art || missingDock}
			title={missingDock ? 'Place the launch dock first' : 'Finish'}
			aria-label="Finish"
			onclick={() => {
				clearTool();
				finish();
			}}
			>{#if campaign}<PixelIcon name="StepForward" size={18} />{/if}<span>Finish</span></button
		>
	</div>
{/snippet}

{#snippet cutCount(c: Check)}
	{#if !end && time < (c.dueAt ?? receipt.duration)}
		<span>{c.name} due {timestamp(c.dueAt ?? receipt.duration)}</span>
	{:else if !passes(c) && c.focus !== undefined && c.focus <= at && receipt.marks[c.focus]}
		{@const index = c.focus}
		<button class="missed" title={receipt.marks[index].text} onclick={() => inspectMiss(index)}
			>{c.name} {c.value}/{c.target}</button>
	{:else}
		<span class:good={passes(c)} class:missed={!passes(c)}>{c.name} {c.value}/{c.target}</span>
	{/if}
{/snippet}

<main style:--recipe-sheet={recipeSheet} use:pixelDensity class:above class:expanse={!!card.site} class:flight={!!campaign} class:stocked={stock}>
	<div class="ticket-space" class:sharing={sharedRack} class:stamped={!!minimum} class:twoRows
		class:reserve={compact && (twoRows || ((recipe || hasPodPanels || sizing) && !details))}>
	<div class="console" class:collapsed class:compact>
		{#if card.site}
			<header>
				<h1>{card.title}</h1>
				<button class="mission" aria-label="Targets" onclick={targets}>
					<PixelIcon name="Crosshair" size={16} />Brief
				</button>
				<div class="cut-slot" aria-live="polite">
					<span>{card.promise}</span>
					{#if site && time >= site.first && !end}
						<div class="live-cuts">
							{#each site.cuts as c}{@render cutCount(c)}{/each}
						</div>
					{/if}
				</div>
				<button class="logbook" aria-label="Receipts" title="Sample clips" onclick={receipts} disabled={!time}>
					<PixelIcon name="Receipt" size={16} />
				</button>
			</header>
		{:else}
		<header>
			{#if !campaign}{@render chapterPicker()}{/if}
			<div class="title" title={chapter}>
				{#if tutorial && lesson}
					<button
						class="lesson-list"
						onclick={() => {
							if (running) seek(clock.playhead);
							panel = 'chapters';
						}}>Tutorial {tutorial.indexOf(lesson) + 1}/{tutorial.length} · {lesson.topic} ▾</button
					>
				{:else if !campaign || details}<small>{chapter}</small>{/if}
				<h1>{card.title}</h1>
			</div>
			{#if groupGoals}
				<button
					class="goal-count"
					aria-expanded={showGoals}
					aria-label="Choose goal"
					title="Choose goal"
					onclick={() => (showGoals = !showGoals)}>{card.goal} / {goals.length}</button
				>
			{/if}
			{#if !tutorial && (!campaign || (goals.length > 1 && (!groupGoals || showGoals)))}<nav
					class:expanded={groupGoals}
					aria-label="Goals"
				>
					{#each goals as s}
						<button
							class:chosen={s === shift}
							title={s.card.title}
							aria-label={'Goal ' + s.card.goal}
							aria-pressed={s === shift}
							onclick={() => open(s)}>{completed.includes(s.key) ? '✓' : s.card.goal}</button
						>
					{/each}
				</nav>{/if}
			{#if campaign && !magnify}
				<button
					class="fold"
					aria-expanded={!collapsed}
					aria-label={collapsed ? 'Show goal' : 'Hide goal'}
					onclick={() => (collapsed = !collapsed)}>{collapsed ? '+' : '−'}</button
				>
			{/if}
		</header>
		{/if}
		<div
			class="brief"
			class:watch={!!card.cargo && running}
			class:withCase={!!card.cargo}
			class:pairing
			class:magnify
			bind:this={brief}
		>
			{#if site}
				<nav aria-label="Jump to room" class="rooms">
					{#each site.sections as section}
						{@const missing = time >= section.missedAt}
						<button onclick={() => visit(section.pads[0], true)} class:missed={missing}
							title={'Go to ' + section.name}>
							<span>{missing ? '×' : time >= site.last ? '✓' : ''}</span>{section.name}
						</button>
					{/each}
				</nav>
				{@const rent = receipt.checks.find((c) => c.bill)}
				{#if rent}<button class="rent" onclick={targets} class:missed={!passes(rent)}>
					{receipt.connected} online · ${rent.value} / ${rent.target}/hr
				</button>{/if}
			{:else if card.cargo}
				{#if !campaign || magnify}<div class="cutaway">
						<button
							class="enlarge"
							aria-label={magnify ? 'Reduce packet' : 'Enlarge packet'}
							aria-pressed={magnify}
							onclick={zoomPacket}
						>
							<canvas
								bind:this={caseView}
								{width}
								{height}
								style:width={width * unit + 'px'}
								style:height={height * unit + 'px'}
								aria-label={items || description || 'Requested parts'}
							></canvas>
						</button>
						<div class="stepper">
							{#if !campaign}
								<button
									class="play"
									disabled={!art}
									onclick={toggle}
									aria-label={running ? 'Pause packet' : end ? 'Replay packet' : 'Run packet'}
									>{running ? 'Pause' : end ? 'Replay' : time ? 'Resume' : '▶ Run'}</button
								>
							{/if}
							<button
								disabled={(previousPair ?? earlier) === undefined}
								aria-label={play.steps.length ? 'Previous pair' : 'Previous box'}
								onclick={() => browseBox((previousPair ?? earlier)!)}>‹</button
							>
							<button onclick={zoomPacket}
								>{joint
									? 'Pair ' + (pairStep + 1) + ' / ' + play.steps.length
									: editing
										? 'Edit · ' + timestamp(time)
										: displayed === undefined
											? card.cargo === 'order'
												? pending?.request
													? 'Order · ' + timestamp(pending.request.at)
													: 'Order'
												: 'Blueprint'
											: (viewingRows
													? 'Rows · '
													: saved
														? card.cargo === 'order'
															? 'Order · '
															: 'Saved · '
														: inspectedStage
															? inspectedStage + ' · '
															: showingResult
																? play.passed
																	? 'Check at '
																	: delivery?.slip?.late || !delivery?.slip?.complete
																		? 'Miss at '
																		: 'Trace at '
																: end && shift.level
																	? 'Last · '
																	: 'Box · ') + timestamp(input?.at ?? request?.at ?? receipt.marks[displayed].at)}
								{magnify ? '−' : '+'}</button
							>
							<button
								disabled={(delivery ? later : (nextPair ?? later)) === undefined}
								aria-label={nextPair !== undefined && !delivery ? 'Next pair' : 'Next box'}
								onclick={() => browseBox(delivery ? later! : (nextPair ?? later)!)}>›</button
							>
							{#if !campaign}
								{#if end}<button
										onclick={() => document.querySelector('.result')?.scrollIntoView({ block: 'center' })}
										>Results</button
									>{:else}
									<button
										aria-label="Finish packet"
										onclick={() => {
											selected = slot = -1;
											seek(receipt.duration);
											showPacket();
										}}>Finish</button
									>{/if}
							{/if}
						</div>
					</div>
				{/if}
				<div class="order">
					{#if campaign && !magnify}
						<div class="ticket">
							<button class="target" onclick={targets} aria-label="Targets" title="Targets"
								aria-describedby={recipe ? 'recipe-times' : undefined}>
								<PixelIcon name="Crosshair" size={18} />
								{#if recipe}
									<span id="recipe-times" class="timings" class:reported={result}>
										{#each receipt.checks as c, i}
											{#if receipt.revision || c.unit === 'ms' || (result && !passes(c))}
												{#if result}
													{@const before = previous?.checks[i]}
													<span class:good={passes(c)} class:missed={!passes(c)} title={goalText(c)}>
														<span>{passes(c) ? '✓' : '×'} {c.name}</span>
														<span>
															{#if before}<span class="prior">{amount(before.value) + ' → '}</span>{/if}{measure(c)}
															{#if !passes(c)}{c.max ? ' > ' : ' < '}{measure(c, c.target)}{/if}
														</span>
													</span>
												{:else}
													<span>{goalText(c)}</span>
												{/if}
											{/if}
										{/each}
									</span>
								{:else if result}
									<span class:good={play.passed} class:missed={!play.passed}>
										{play.passed ? '✓' : '×'}
										{outcome(check)}
									</span>
								{:else}
									<span class="promises">
										<span>{card.promise ?? goalText(receipt.checks[0])}</span>
										{#if card.controls && receipt.checks[1]}
											<span>{goalText(receipt.checks[1])}</span>
										{/if}
									</span>
								{/if}
								{#if !recipe && receipt.checks.length > 1 && (result || details)}
									<span class="checks" aria-hidden="true">
										{#each receipt.checks as c}
											<span class:met={result && passes(c)} class:short={result && !passes(c)}></span>
										{/each}
									</span>
								{/if}
							</button>
							{#if nextExtra && ((end && play.passed) || (!time && !running && completed.includes(shift.key)))}
								<button class="advance" onclick={() => nextExtra && open(nextExtra, true)}>Next lab →</button>
							{:else if end && play.passed && next && unfinished}
								<button class="advance" onclick={() => open(next, true)}>Next {nextLabel} →</button>
							{:else if !time && !running && completed.includes(shift.key) && unfinished}
								<button class="advance" onclick={() => unfinished && open(unfinished, true)}
									>Continue →</button
								>
							{/if}
						</div>
						{#if recipe}
							<RecipeTrace plan={savedRecipe ?? recipe} saved={!!savedRecipe} revision={receipt.revision} {time} />
						{/if}
						{#if bill}
							<div class="ticket stamp">
								<button class="inspect missed" onclick={targets}
									>{bill.text}<PixelIcon name="Crosshair" size={16} /></button
								>
							</div>
						{:else if showTrace}<div class="ticket stamp">
								<button
									aria-label="Previous box"
									disabled={earlier === undefined}
									onclick={() => jump(earlier!)}>‹</button
								>
								<button
									class="inspect"
									class:missed={!!fault || deliveryMiss || delivery?.routeFault?.kind === 'echo'}
									onclick={zoomPacket}
									title={logEntry ? 'Inspect receipt' : 'Inspect pallet'}
								>
									{#if fault}
										{evidence(fault)}
									{:else if logEntry || jobVisit}
										{(logEntry ?? jobVisit)?.text}
									{:else if delivery && (deliveryMiss || delivery.routeFault?.kind === 'echo')}
										{evidence(delivery)}
									{:else if (editing && !end) || recipeStep}
										{editing && receipt.revision && stamp.assembly ? 'Rebuild · ' : ''}{stamp.text}
									{:else if delivery?.models?.recipe?.unchanged}
										{evidence(delivery)}
									{:else if delivery?.deliverySummary}
										{delivery.deliverySummary}
									{:else if worker !== undefined && delivery}
										{@const cpu = card.sockets[worker]}
										{card.pads[cpu.pad].name}{lowerWorker ? ' · Lower' : ''} · {cpu.title} {deliveryTime(delivery, card.pads[delivery.pad].kind)}
									{:else if delivery?.handoff || (delivery?.stage === 'Stored' && delivery.op === 'drop' && delivery.input) ||
										(delivery?.stage === 'Ledger' && (delivery.contents === 'receipts' ||
										(delivery.request?.operation === 'Create' && delivery.request.object === 'Receipt' && delivery.slip)))}
										{delivery.text}
									{:else if delivery}
										{delivery.request?.recipient ? delivery.request.recipient + ' · ' : ''}{stage ?? 'Delivery'} {deliveryTime(delivery, card.pads[delivery.pad].kind)}
									{:else}
										{request ? request.operation + ' · ' + request.object + ' ' + request.address : 'Order'}
									{/if}
									<PixelIcon name="Search" size={16} />
								</button>
								<button aria-label="Next box" disabled={later === undefined} onclick={() => jump(later!)}
									>›</button
								>
								{#if staleRoute && showingResult}
									<button class="shelf-time" aria-label={'Compare shelves at ' + timestamp(incident.at)}
										title={'Compare shelves at ' + timestamp(incident.at)} onclick={() => jump(play.problem)}
										><PixelIcon name="Clock3" size={18} />{timestamp(incident.at)}</button>
								{/if}
								{#if details && (end || returnToMiss) && !play.passed && play.problem >= 0 && (!stepped || at !== play.problem)}
									<button data-trace onclick={() => {
										jump(play.problem);
										if (incident?.models?.edit && !magnify) zoomPacket();
									}} title="Trace the incident"
										>Trace</button
									>
								{/if}
								{#if at >= 0}
									<button onclick={receipts} aria-label="Receipts" title="Receipts"
										><PixelIcon name="Receipt" size={18} /></button
									>
								{/if}
							</div>
						{/if}
						{#if end}{@render verdict()}{/if}
						{#if restored && carry && !time && !running}
							<small>{carry}</small>
						{/if}
						{#if hint && !lesson}<small>{hint}</small>
						{:else if newRoute}<small>{newRoute.size} crews · {newRoute.label}</small>
						{:else if sharedRack && !time && !running && !details}<small>{card.brief}</small>
						{:else if carry && !tutorial && !time && !running}<small>{carry}</small>
						{:else if details && !running}<small>{card.brief}</small>{/if}
					{:else}
						{#if end}<p>
								<strong>{play.passed ? 'Shipment cleared' : 'Try another arrangement'}</strong> · {goalText(
									check,
								)} · {measure(check)}
								{#if shift.level && play.passed}
									{#each receipt.checks as c}{#if c !== check && !c.max}
											· {c.name} {measure(c)} ≥ {measure(c, c.target)}{/if}{/each}
								{/if}
							</p>
							{#if receipt.review?.note && (!receipt.review.onlyHere || receipt.review.box === delivery)}<small
									>{receipt.review.note}</small
								>{/if}
						{:else}<p>{card.brief}</p>{/if}
						{#if carry && !running && !time}<small>{carry}</small>{/if}
						{#if description}
							<strong class:stepNote={editing || !!joint}>{description}</strong>
						{:else if pairing}
							<strong class="stepNote">{stamp?.text ?? 'Reading the order'}</strong>
						{:else if card.cargo === 'parts'}
							<small>Open RabbitMQ or Node.js to choose which parts to copy.</small>
						{:else if card.cargo === 'order'}
							<small>Tap a machine marked + to fit parts. Run the line or step through the boxes.</small>
						{:else}
							<small>Each well tests one tank and nozzle. Step through them with the arrows.</small>
						{/if}
						{#if card.cargo === 'order'}
							<div class="row comparison">
								{#if !delivery?.stage || delivery.request}<button
										class:chosen={showingOrder}
										aria-pressed={showingOrder}
										onclick={() => {
											if (running) seek(clock.playhead);
											inside = false;
											sheet = 0;
											saved = true;
										}}>Order</button
									>{/if}
								{#if delivery?.input}<button
										data-input
										class:chosen={!!input}
										aria-pressed={!!input}
										onclick={() => {
											if (running) seek(clock.playhead);
											saved = false;
											inside = true;
											sheet = 0;
										}}>{delivery.input.label}</button
									>{/if}
								<button
									data-delivery
									class:chosen={!showingOrder && !input}
									disabled={!play.boxes.length}
									aria-pressed={!showingOrder && !input}
									onclick={() => {
										if (running) seek(clock.playhead);
										if (lesson && inside && (!returnToMiss || delivery === incident)) inspected = true;
										if (!delivery) jump(pending ? receipt.marks.indexOf(pending) : play.boxes[0]);
										inside = false;
										sheet = 0;
										saved = false;
									}}>{stage ?? 'Delivery'}</button
								>
								{#if pageCount > 1}
									<button
										onclick={() => {
											if (running) seek(clock.playhead);
											sheet = (orderPage + 1) % pageCount;
										}}>Tray {orderPage + 1} / {pageCount} →</button
									>
								{/if}
								{#if showingResult}<button onclick={() => jump(play.resultStep(input))}>Trace box</button>{/if}
							</div>
							<small class="contents"
								>{items ||
									(request || dropped
										? 'Empty pallet'
										: input
											? (input.empty ?? 'References only')
											: order
												? showingOrder
													? 'No parts requested'
													: delivery?.stage === 'Ledger'
														? 'Empty ledger'
														: 'Empty tray'
												: 'Waiting for a delivery')}</small
							>
						{:else if play.steps.length}
							<div class="row comparison">
								<button onclick={() => focus(1)}>Fit marks</button>
								{#if delivery && play.problem >= 0}<button
										aria-label="Inspect joint"
										onclick={() => jump(play.problem)}>Trace joint</button
									>{/if}
								{#if delivery}<button onclick={() => jump(play.steps[0])}>Compare pairs</button>
								{:else}<button onclick={() => jump(replies[0])}>Delivery</button>{/if}
							</div>
							<small
								>{delivery
									? 'One light per attempted pair. A red cross means the two parts do not fit.'
									: card.sockets[0].toggles
										? 'Check the shape and the mint stripes. Each bank of three uses one tank.'
										: 'Each bank uses one tank. The nozzle changes from left to right.'}</small
							>
						{:else if editing}
							<div class="row comparison">
								<button disabled={prevStep === undefined} onclick={() => jump(prevStep!)}
									>Previous step</button
								>
								{#if nextStep !== undefined}<button onclick={() => jump(nextStep!)}>Next step</button
									>{:else}<button onclick={() => jump(later!)}>After edit</button>{/if}
							</div>
							<small>Green marks affected rows. {recipe ? 'One row costs 7 ms to save.' : 'Violet marks index work.'} Each fiber hop costs 4 ms.</small
							>
						{:else if card.cargo === 'models'}
							<div class="row comparison">
								{#if !spare}
								<button
									class:chosen={viewingRows && !inside}
									aria-pressed={viewingRows && !inside}
									onclick={() => {
										if (running) seek(clock.playhead);
										saved = true;
										inside = false;
									}}>{recipe ? 'Rocket plan' : 'Blueprint rows'}</button
								>
								{/if}
								{#if recipe}
									<button
										class:chosen={viewingRows && (inside || spare)}
										aria-pressed={viewingRows && (inside || spare)}
										onclick={() => {
											if (running) seek(clock.playhead);
											saved = inside = true;
										}}>Inside engine</button
									>
								{/if}
								<button
									class:chosen={!viewingRows}
									aria-pressed={!viewingRows}
									onclick={() => {
										if (running) seek(clock.playhead);
										if (!delivery) jump(play.boxes[0]);
										inside = saved = false;
									}}>Delivery</button
								>
								<button aria-label="Inspect edit" onclick={() => jump(editSteps[0])}>Trace edit</button>
							</div>
							<small
								>{viewingRows
									? recipe
										? (inside || spare ? 'Tank above nozzle.' : 'Cone above engine.') + ' A tag fetches a row by key.'
										: 'Blue lights show rows read. A tag links to the parts table.'
									: delivery?.models?.recipe && missed(delivery) ? evidence(delivery)
									: spare ? 'The repair shop ordered engines without cones.' : recipe ? 'Each lit well is a delivered rocket.' : 'Each lit well is a matching model. Compare the first and last deliveries.'}</small
							>
						{:else if card.cargo === 'parts'}
							<div class="row comparison">
								<button
									disabled={!delivery}
									class:chosen={!!delivery && saved}
									aria-pressed={saved}
									onclick={() => {
										if (running) seek(clock.playhead);
										saved = true;
									}}>Saved box</button
								>
								<button
									disabled={!delivery}
									class:chosen={!!delivery && !saved}
									aria-pressed={!saved}
									onclick={() => {
										if (running) seek(clock.playhead);
										saved = false;
									}}>Delivery</button
								>
							</div>
							<div class="legend">
								<span>● Master</span><span>●● Box</span>{#if card.pads.some((p) => p.kind === 'cache')}<span
										>●●● CDN</span
									>{/if}<span>{saved ? '× Old' : '× Missing or old'}</span>
							</div>{/if}
					{/if}
				</div>
			{:else if inspecting && stamp && floor.b.compact}
				<p>{stamp.text}</p>
				<button
					onclick={() => {
						seek(receipt.duration);
						field.nextElementSibling?.scrollIntoView({ block: 'nearest' });
					}}>Results</button
				>
			{:else}<p>{card.brief}</p>{/if}
			{#if shift.bonus && !campaign}<button onclick={() => open(base)}>Original load</button>{/if}
			{#if !campaign || magnify}<button onclick={targets}>Targets</button>{/if}
		</div>
		{#if cue && selected < 0}<WorkshopCue {cue} ready={!!art && opened} />{/if}
	{#if site && end}
		<div class="site-result">
			<strong class:good={play.passed} class:missed={!play.passed}>
				{play.passed ? '✓ On air' : '× Try again'}
			</strong>
			{#each site.cuts as c}{@render cutCount(c)}{/each}
			{#if !play.passed && incident && !bill}
				<button title={incident.text} onclick={() => inspectMiss(play.problem)}>{evidence(incident)}</button>
			{:else if bill}<span>{bill.text}</span>
			{:else}<button onclick={targets}>Review</button>{/if}
		</div>
	{/if}
	</div>
	</div>
	{#if campaign}
		<div class="transport">{@render transport()}</div>
	{/if}
	<div class="stage" style:width={card.site ? floor.b.w * floor.unit + 'px' : undefined} style:--art-unit={floor.unit + 'px'}>
		{#if campaign}<WorkshopSky unit={floor.unit} {field} bind:surface={deckSurface} />{/if}
		<div class="field" bind:this={field} style:height={floor.b.h * floor.unit + 'px'}>
			<canvas
				bind:this={canvas}
				style:width={floor.b.w * floor.unit + 'px'}
				style:height={floor.b.h * floor.unit + 'px'}
				aria-label="Pallet factory"
			></canvas>
			{#if art && opened}
				{#each floor.order as i (i)}
					{@const p = floor.positions[i]}
					{@const pad = card.pads[i]}
					{@const pins = operable[i]}
					{@const pods = podState(i)}
					{@const panelSeats = panels[i]}
					{@const tap = taps[i]}
					{@const gauge = gauges[i]}
					{@const rack = sizing || hasPodPanels ? receipt.fitted?.[i]?.host : undefined}
					{@const fixedUnits = receipt.fitted?.[i]?.fixedPods?.units}
					{@const reservation = rack && reservationAt(i)}
					{@const used = reservation?.used}
					{@const base = gauge?.axis === 'minimum'}
					{@const endpoint = canWire(i)}
					{@const removing = tool === 'remove' && movable.has(i)}
					{@const fixed = !pins.length && !play.bays[i]}
					{@const receiver = outputs?.indexOf(i) ?? -1}
					{@const connected =
						receiver >= 0 && (play.pins[leadPreview] === 2 || play.pins[leadPreview] === receiver)}
					{@const host = hosts.find((h) => h.pad === i)}
					{@const mountedHost = !!host || !!receipt.fitted?.[i]?.cores}
					{@const taskPeer = campaign && !floor.b.compact && !details && ports[i].length === 1 &&
						card.sockets[ports[i][0]].dial && floor.tiles?.[i] === taskFootprint.tiles
						? floor.positions.find((other, j) =>
							j !== i && other.x === p.x && floor.tiles?.[j] === taskFootprint.tiles)
						: undefined}
					<!-- Leave 72 CSS pixels for the label, dial and gap above the next reel's hit area. -->
					{@const sideDial = taskPeer && (Math.abs(taskPeer.y - p.y) - 112) * floor.unit < 72}
					{@const inlineJack =
						floor.b.compact &&
						!details &&
						ports[i].length === 1 &&
						hosts.some((h) => h.secondary === ports[i][0])}
					{@const labelY = (p.y + (mountedHost ? platformMount.label : taskPeer ? 16 : sharedRack && rack ? 23 : 37)) * floor.unit}
					{@const labelLeft = Math.round(Math.max(
						(stampFloor || readFloor) && floor.b.compact ? 56 : 0,
						p.x * floor.unit - (inlineJack ? 21 : 0),
					))}
					{@const labelTop = Math.round(labelY)}
					{@const crane = i === 0 && card.cargo === 'order' && pad.kind === 'client'}
					{@const broker = play.stations[i]?.broker}
					{@const press = hasPress(play, i)}
					{@const warehouse = postgres[i] && (pad.kind === 'store' || pad.kind === 'replica') &&
						card.cargo !== 'models' && card.cargo !== 'assemblies' && !play.bays[i]}
					{#if layout[i]}
					<button
						class="machine"
						class:gauged={!!gauge || !!rack || !!fixedUnits}
						class:shaped={crane || !!broker || warehouse || press}
						class:taskPair={!!taskPeer}
						class:localHost={!!play.bays[i]}
						class:editHost={building && mountedHost && !receipt.fitted?.[i]?.cores?.fixed && modulePad < 0}
						class:remove={removing}
						class:origin={wiring && linkSlot === i}
						disabled={tool !== undefined && !endpoint && !removing && linkSlot !== i}
						class:mountedHost
						class:miss={faultPad === i}
						class:destination={endpoint || removing || receiver >= 0}
						class:here={endpoint || removing || fiberGroup?.members.has(i) || linkSlot === i || modulePad === i ||
							receiver >= 0 ||
							selected === i ||
							hover === i ||
							(source >= 0 && fiberSlot(source, i) >= 0)}
						class:active={moduleFrame?.hosts[i]?.working ?? (stamp?.pad === i && time > 0)}
						class:outage={outage(i)}
						class:fixed
						class:quiet={!building && fixed && !sizing && !details && !receipt.fitted?.[i]?.offline}
						aria-label={pad.name +
							(removing ? ' · Remove' : tool === 'switch' ? ' · Bundle fibers' : wiring || (card.site && !details) ? ' · Fiber' : building && mountedHost ? ' · Modules' : receiver >= 0
								? connected
									? ' · Unplug'
									: ' · Connect'
								: fixed
									? ' · Inspect'
									: ' · Fit parts')}
						aria-describedby={staleRoute?.pad === i && !tool && !details ? 'receipt-route-hint' : undefined}
						title={leads?.[i] || pods?.reason || undefined}
						aria-pressed={selected === i || modulePad === i || linkSlot === i}
						onmouseenter={() => { hover = i; }}
						onmouseleave={() => { if (hover === i) hover = -1; }}
						onfocus={() => { hover = i; }}
						onblur={() => { if (hover === i) hover = -1; }}
						data-pad={i}
						style:--tower-rise={host && host.scale >= 0 && play.pins[host.scale] ? tierRise : localRise(receipt.fitted?.[i]?.localCpus)}
						style:left={labelLeft + 'px'}
						style:top={labelTop + 'px'}
						style:width={(inlineJack
							? 106
							: Math.min(
									Math.max(111, 145 * floor.unit),
									floor.b.compact ? field.clientWidth * 0.43 : field.clientWidth * 0.205,
								)) + 'px'}
						onclick={(e) => openMachine(i, e.detail === 0)}
						draggable={!running && tool !== 'switch' && hasJack(card, receipt.fitted, i)}
						ondragstart={(event) => grab(event, i)}
						ondragend={() => (source = -1)}
						ondragover={(e) => {
							e.preventDefault();
							hover = i;
						}}
						ondragleave={() => (hover = -1)}
						ondrop={(e) => drop(e, i)}
					>
						{#if gauge && gauge.axis !== 'units'}
							<!-- Keep the policy control on the wheel, including its top
							     above the ordinary machine hit area. -->
							<span class="pod-motor"
								style:left={'calc(50% + ' + (gauge.motor.x * floor.unit - labelLeft) + 'px)'}
								style:top={gauge.motor.y * floor.unit - labelTop + 'px'}></span>
						{/if}
						{#if crane}
							<CraneTarget camera={floor.camera} base={floor.bases[i]} left={labelLeft} top={labelTop}
								images={art.all} {play} now={time} {reduced} />
						{:else if warehouse}
							<VaultTarget camera={floor.camera} base={floor.bases[i]} left={labelLeft} top={labelTop}
								images={art.all} station={play.stations[i]} pace={play.pace} now={time} {reduced} />
						{:else if press}
							<CeleryTarget camera={floor.camera} base={floor.bases[i]} left={labelLeft} top={labelTop}
								images={art.all} {play} now={time} {reduced} />
						{:else if broker}
							<BrokerTarget camera={floor.camera} base={floor.bases[i]} left={labelLeft} top={labelTop}
								images={art.all} {play} now={time} {reduced} />
						{/if}
						<span
							>{receiver >= 0
								? connected
									? '✓ '
									: ''
								: faultPad === i
									? '× '
									: ''}{pad.name}{#if (base || fixedUnits) && pods}
								{' · '}{pods.ready} ready{#if pods.starting}{' · '}{pods.starting} starting{/if}
							{/if}{#if pods?.pending}<span class="pending">{' · '}{pods.pending} pending</span>{:else if rack && used !== undefined}{' · '}{used}/{rack.capacity}{#if reservation?.waiting && sharedRack}
								<span class="pending">{' · '}{reservation.waiting.free} free</span>
							{:else if minimum && reservation}
								{#if reservation.phase === 'starting'}{' · '}Booting{:else if reservation.phase === 'idle'}{' · '}Idle{:else if reservation.phase !== 'ready'}{' · '}Offline{:else if reservation.draining}{' · '}{reservation.draining} draining{/if}
							{/if}{/if}</span
						>
						{#if gauge}
							{@const amount = gauge.stops[(projection?.pins ?? play.pins)[gauge.index]]}
							<small class="hardware">
								{#if base && pods}
									{projection ? '→ ' : !time ? 'Drag across · ' : ''}{amount} base Pod{amount === 1 ? '' : 's'}{#if time || projection || pods.desired !== amount}{' · '}{pods.desired} desired{/if}
								{:else}
									{projection ? '→ ' : !time ? 'Drag across · ' : ''}{amount} {gauge.axis === 'units' ? (amount === 1 ? 'slot/' : 'slots/') + (card.sockets[gauge.index].podGauge?.unitLabel ?? 'Pod') : amount === 1 ? 'Pod' : 'Pods'}
								{/if}
							</small>
						{:else if fixedUnits}
							<small class="hardware">{fixedUnits} {fixedUnits === 1 ? 'slot' : 'slots'}/Pod</small>
						{:else if pods?.rollout}
							<small class="hardware" class:pending={!!pods.failed}>{pods.rollout}</small>
						{:else if panelSeats}
							<small class="hardware">
								{#if pods?.pending && !running}
									<span class="pending">{pods.reason}</span>
								{:else}
									{#each pins as j}
										{@const port = card.sockets[j]}
										{#if port.podControl === 'toleration'}
											<span>{play.pins[j] ? 'Tolerated' : 'No toleration'}</span>
										{:else if port.podControl === 'parallel'}
											<span>{play.pins[j] + 1} Pod{play.pins[j] ? 's' : ''}</span>
										{:else}
											<span>{port.options[play.pins[j]]}</span>
										{/if}
									{/each}
								{/if}
							</small>
						{:else if pad.controlHost !== undefined && pins.length === 1 && !details}
							<small class="hardware" style:white-space="nowrap">
								<span>{card.pads[pad.controlHost].name}</span>
								<span>{card.sockets[pins[0]].options[play.pins[pins[0]]]}</span>
							</small>
						{:else if staleRoute?.pad === i && !tool && !details}
							<small class="receipt-route" id="receipt-route-hint"><PixelIcon name="Receipt" size={14} />{staleRoute.title}</small>
						{:else if card.site && wiring && endpoint && linkSlot >= 0}
							{@const lead = fiberSlot(linkSlot, i)}
							{@const price = card.sockets[lead].subscriptionRent}
							<small class="loads" class:missed={!!play.pins[lead]}>
								{play.pins[lead] ? 'Cut fiber' : price ? 'Connect · $' + price + '/hr' : 'Connect'}
							</small>
						{:else if receipt.fitted?.[i]?.missingPort}
							<small class="loads missed">No {receipt.fitted[i].missingPort}</small>
						{:else if site && site.sources.has(i)}
							<small class="loads">
								{#each site.sources.get(i)!.waves as wave, n}
									{@const due = time >= site.deadlines[n]}
									<span class:missed={due && wave.sent > wave.onTime}>
										{#if n} · {/if}{due ? wave.onTime + '/' : ''}{wave.sent}
									</span>
								{/each}
							</small>
						{:else if pad.kind === 'worker' && movable.has(i) && !attached.has(i) && receipt.fitted?.[i]?.tier}
							<small>Unwired</small>
						{:else if receipt.fitted?.[i]?.copyOnly}
							<small>Copy only</small>
						{:else if receipt.fitted?.[i]?.offline && (details || (!ports[i].length && !direct))}
							<small>{movable.has(i) && !attached.has(i) ? 'Unwired' : 'Offline'}</small>
						{/if}
						{#if !panelSeats && !gauge && !fixed && (!campaign || details) && !pins.some((j) => card.sockets[j].accessPolicy)}<small
								>{pins.map(mounted).join(' · ')}</small
							>{/if}
					</button>
					{#if rack && minimum && !tool}
						{@const lid = rackRoof(floor.camera, floor.bases[i])}
						<button class="rack-lid"
							style:left={lid.x * floor.unit + 'px'} style:top={lid.y * floor.unit + 'px'}
							style:width={lid.width * floor.unit + 'px'} style:height={lid.height * floor.unit + 'px'}
							aria-label={pad.name + ' · Show Base Pods'} title="Set Base Pods on the service"
							onclick={revealStamps}></button>
					{/if}
					{#if tap && !tool}
						<PowerTapTarget {tap} {place} />
					{/if}
					{#if gauge && !tool}
						<PodGaugeTargets {gauge} pin={play.pins[gauge.index]} {place} preview={gaugePreview} />
					{:else if panelSeats && !tool}
						<PodTargets seats={panelSeats} pins={play.pins} sockets={card.sockets} {place} />
					{/if}
					{#if direct && pins.length && tool !== 'remove'}
						<div
							class="mounts"
							style:left={Math.round(p.x * floor.unit) + 'px'}
							style:top={Math.round(labelY) + 26 + 'px'}
						>
							<FloorControls
								{sample}
								newSize={newRoute?.size}
								reader={readFloor?.pad === i ? readFilter(readFloor, play.pins) : undefined}
								{card}
								slots={pins}
								pins={play.pins}
								{place}
								compact={floor.b.compact || floor.b.w * floor.unit < 960}
							/>
						</div>
					{:else if campaign && !details && ports[i].length && tool !== 'remove'}
						<div
							class="mounts"
							style:left={Math.round(p.x * floor.unit + (inlineJack ? 53 : sideDial ? -95 : 0)) + 'px'}
							style:top={Math.round(labelY) + (inlineJack || sideDial ? -5 : 26) + 'px'}
						>
							{#each ports[i] as index}
								{@const port = card.sockets[index]}
								{@const value = play.pins[index]}
								{#if port.dial}
									<button
										class="nudge"
										data-decrease={index}
										aria-label={'Decrease ' + port.title}
										disabled={!value || (port.jack !== undefined && value === 1)}
										onclick={() => place(index, value - 1)}>−</button
									>
									<button
										class="reading"
										aria-label={port.title + ' · ' + port.options[value]}
										title={port.title}
										onclick={() => {
											if (running) seek(clock.playhead);
											selected = i;
											slot = index;
											info = true;
										}}
										>{#if port.dialLabel}<span>{port.title}</span>{/if}{port.options[value]}</button
									>
									<button
										class="nudge"
										data-increase={index}
										aria-label={'Increase ' + port.title}
										disabled={value + 1 === port.options.length}
										onclick={() => place(index, value + 1)}>+</button
									>
								{:else if port.faces}
									{@const label = port.title + ' · ' + port.options[value]}
									<button
										aria-label={label}
										title={label}
										data-turn={index}
										onclick={() => place(index, (value + 1) % port.options.length)}
									>
										<i class="piece" style={choiceStyle(port.faces[value], true)}></i>
									</button>
								{/if}
							{/each}
						</div>
					{/if}
					{/if}
				{/each}
				{#if aiming && bay}
					{@const mount = localSeat(floor.camera, floor.bases[selected], receipt.fitted?.[selected]?.localCpus)}
					<button
						class="local-seat" data-local-seat={selected}
						style:left={mount.left + 'px'}
						style:top={mount.top + 'px'}
						style:width={(mount.radius + 1) * 2 * floor.unit + 'px'}
						style:height={(mount.rise + 1) * 2 * floor.unit + 'px'}
						aria-label={card.pads[selected].name + (bay.installed ? ' · Remove module' : ' · Place module')}
						onclick={() => bay && commitLocal(bay)}
						ondragover={(e) => e.preventDefault()}
						ondrop={(e) => {
							e.preventDefault();
							if (bay && e.dataTransfer?.getData('application/x-local-tool') === bay.machine) commitLocal(bay);
						}}
					></button>
				{/if}
				{#if building && !running && !details && !magnify && !panel && selected < 0 && modulePad < 0}
					<ConstructionTools {ghosts} switches={fittings.installed} {fitSwitch} {floor} base={baseFloor} {play} {art} {layout} {field} {tool}
						start={linkSlot} fiberHint={fiberGroup?.hint} choose={chooseTool} {put} {cut} {cuts} bind:cutting platforms={platformPads} tutorial={!!tutorial} />
				{/if}
				{#if campaign && processors && !running && !details && !magnify && !panel && selected < 0}
					<CoreMounts cue={cue?.target} receiptWorker={!running && stepped ? stamp : undefined} {card} {floor} {receipt} {place} {rebuild} pins={play.pins} bind:source={core} bind:preview />
				{/if}
			{:else}<span class="loading">{hint || 'Fitting machines…'}</span>{/if}
		</div>
		{#if modules && hosts.some((h) => layout[h.pad])}
			<div class="platform" bind:this={platform}>
				{#if art && opened}
					<ModuleDeck
						cue={cue?.target}
						{card}
						hosts={installedHosts}
						{moduleTargets}
						{floor}
						bind:selection
						bind:leadPreview
						bind:preview
						pins={play.pins}
						{place}
						{rebuild}
						activity={moduleFrame}
						{worker}
						{lowerWorker}
						{cpuLease}
						close={building ? clearTool : undefined}
						disabled={magnify || details || tool !== undefined || !!panel || (building && modulePad < 0)}
					/>
				{/if}
			</div>
		{/if}
	</div>
	{#if selected >= 0}
		<section class="fitter" bind:this={bench}>
			{#if cue}<WorkshopCue {cue} ready={!!art && opened} />{/if}
			<div class="row">
				<strong>{card.pads[selected].name}</strong>
				{#if bay && art}
					<LocalTool {art} {bay} shared={!!linkedTool} armed={aiming} select={() => bay && selectLocal(bay)} drag={() => (carrying = bay)} />
				{/if}
				{#each operable[selected] as j}
					<button class:chosen={slot === j && !aiming} aria-pressed={slot === j && !aiming} data-slot={j} onclick={() => { carrying = undefined; slot = j; }}
						>{card.sockets[j].title}</button
					>
				{/each}
				{#if campaign && (socket || bay)}<button class:chosen={info} aria-pressed={info} onclick={() => (info = !info)}
						>How it works</button
					>{/if}
				<button class="close" aria-label="Close parts" onclick={closeParts}>×</button>
			</div>
			{#if dispatches}
				{#if dispatches.length}
					{@const parcel = receipt.marks[dispatches[0]].request!}
					<div class="row">
						<strong>{parcel.operation} {parcel.object} · {parcel.address}</strong>
						<span>Trace dispatch (ms)</span>
						{#each dispatches as i}
							<button onclick={() => jump(i)}>{receipt.marks[i].at}</button>
						{/each}
					</div>
				{:else}
					<p>Parked · Fit a stamp to start sending parcels.</p>
				{/if}
			{/if}
			{#if bay && (aiming || !socket)}
				{#if aiming}<p>{bay.installed ? 'Pick up the module on the deck.' :
					bay.cable !== undefined ? linkedTool ? 'Fit on both hosts and disconnect RabbitMQ.' :
						'Place here to disconnect the queue and build locally.' : 'Place on the marked socket.'}</p>{/if}
				{#if info}<p>{card.sockets[bay.slot].help}</p>{/if}
			{:else if socket}
				<div class="rack">
					{#if !campaign || info}
						<p>
							{socket.help}{#if socket.jack !== undefined && socket.dial}
								{' '}Cut the fiber to disconnect.{:else if socket.jack !== undefined}
								{' '}Drag between here and {card.pads[socket.jack].name} to toggle fiber, or tap a part.{/if}
						</p>
					{/if}
					<div class="choices" class:sieve={!!socket.symbols}>
						{#if socket.toggles}
							{#each socket.toggles as label, i}
								{@const attached = (play.pins[slot] & (1 << i)) !== 0}
								<button
									aria-label={label}
									data-bit={i}
									class:chosen={attached}
									aria-pressed={attached}
									onclick={() => fit(play.pins[slot] ^ (1 << i))}
								>
									<i style={choiceStyle(i + 1)}></i>{attached ? '✓ ' : ''}{label}
								</button>
							{/each}
						{:else if socket.symbols}
							{@const masks = 1 << socket.symbols.length}
							{@const mask = play.pins[slot] < masks ? play.pins[slot] : 0}
							{#each socket.symbols as symbol, i}
								{@const included = (mask & (1 << i)) !== 0}
								<button
									aria-label={symbol.name}
									data-bit={i}
									aria-pressed={included}
									class:chosen={included}
									onclick={() => fit(mask ^ (1 << i))}
								>
									<i class="piece" style={choiceStyle(symbol.part, true)}></i>
									<span
										>{included ? '✓ ' : ''}{symbol.name}{#if socket.reach}<small>{symbol.reach} boxes</small
											>{/if}</span
									>
								</button>
							{/each}
							<button onclick={() => fit(0)}>None</button>
							<button onclick={() => fit(masks - 1)}>All</button>
							{#each socket.options.slice(masks) as label, i}
								<button
									data-part={masks + i}
									aria-pressed={play.pins[slot] === masks + i}
									class:chosen={play.pins[slot] === masks + i}
									onclick={() => fit(masks + i)}>{label}</button
								>
							{/each}
						{:else if control?.kind === 'filter'}
							{@const mask = control.masks[play.pins[slot]]}
							{#each control.keys as key}
								{@const enabled = !!(mask & key.bit)}
								<button
									aria-pressed={enabled}
									class:chosen={enabled}
									onclick={() => fit(control.masks.indexOf(mask ^ key.bit))}
									>{enabled ? '✓ ' : ''}{key.name}</button
								>
							{/each}
						{:else}
							{#each socket.options as label, i}
								{#if !campaign || socket.jack === undefined || i > 0}
								<button
									data-part={i}
									draggable="true"
									ondragstart={(e) => {
										e.dataTransfer?.setData('application/x-factory-part', String(i));
									}}
									ondragend={() => (hover = -1)}
									aria-pressed={play.pins[slot] === i}
									class:chosen={play.pins[slot] === i}
									onclick={() => fit(i)}
								>
									{#if socket.faces}<i class="piece" style={choiceStyle(socket.faces[i], true)}></i>
									{:else if !campaign}<i style={choiceStyle(i)}></i>{/if}{label}
								</button>
								{/if}
							{/each}{/if}
					</div>
				</div>
			{:else}
				{@const link = card.sockets.find((s) => s.jack === selected)}
				{#if receipt.fitted?.[selected]?.offline && link}
					<p>Offline. Connect fiber from {card.pads[link.pad].name} to bring this machine online.</p>
					<button onclick={() => link && focus(link.pad)}>Open {card.pads[link.pad].name}</button>
				{:else}
					{@const latest = play.stations[selected].last}
					<p>
						{latest ? entryText(latest) :
							'Fixed equipment. Follow the first delivery on the floor.'}
					</p>
					{@const first = receipt.marks.findIndex((m) => m.pad === selected)}
					{#if first !== -1}<button onclick={() => jump(first)}>First receipt</button>{/if}
				{/if}
			{/if}
		</section>
	{/if}
	<section class="controls" class:empty={campaign && !hint && (!end || compact) && !details}>
		{#if !campaign}{@render transport()}{/if}
		{#if hint}<p role="alert">{hint}</p>{/if}
		{#if end && !compact && !card.site}
			{@render verdict()}
		{/if}
		{#if !campaign || details}
			<div class="row slip">
				<button
					aria-label="Previous receipt"
					disabled={selectedMark < 0}
					onclick={() => jump(selectedMark - 1)}>‹</button
				>
				<button
					aria-label="Next receipt"
					disabled={selectedMark >= receipt.marks.length - 1}
					onclick={() => jump(selectedMark + 1)}>›</button
				>
				<p>
					{#if showingResult && delivery}<strong
							>{card.pads[delivery.pad].name} · {timestamp(delivery.at)}</strong
						>
						{delivery.text}
					{:else if stamp}<strong>{stationName(stamp)} · {timestamp(stamp.at)}</strong> {entryText(stamp)}
					{:else if minimum}Drag across the service stamps to set Base Pods. Kubernetes chooses their hosts.
					{:else if sizing}Drag across the stamps to request Pods. Drag across H1 to set slots per Pod.
					{:else if hasPodPanels && sharedControls}{sharedControls} Stamp the Job to request Pods.
					{:else if hasPodPanels}Flip the switches on the host and Job. Drag across the Job stamps to request Pods.
					{:else}Tap a + machine, then tap or drag a part to fit it.{#if card.sockets.some((s) => s.jack !== undefined)}
							{' '}Drag between machines to connect or cut fiber.{/if}{/if}
				</p>
				{#if !campaign || magnify}<button onclick={receipts}>Receipts</button>{/if}
			</div>
		{/if}
	</section>
	{#if campaign}
		{#if magnify && !details && at >= 0}<button onclick={receipts}>Receipts</button>{/if}
	{:else}
		<footer>
			<a href="/preview/pallet-yard">Pallet Yard</a><span
				>Practice · This page keeps your edits until reload</span
			>
			{#if other}<button onclick={() => open(other!)}
					>{shift.level ? 'Compare earlier board' : 'Try ' + shift.rank + ' kits'}</button
				>{/if}
			{#if cronLab.includes(shift)}
				<button onclick={() => open(experiments[0])}>Rocket kits</button>
			{:else if shift.rank === 'Lab'}<button
					onclick={() => open(playable.find((s) => s.key === 'celebrity/2')!)}>Newsletter comparison</button
				>{:else}
				<button onclick={() => open(experiments[0])}>Rocket kits</button>
				<a href={'/preview/backend-construction?chapter=' + card.id + '&compare'}>Original bench</a>{/if}
			<a href="/campaign">Campaign</a>
		</footer>
	{/if}
	<GameWindow
		title={tutorial ? 'Tutorial' : 'Chapters'}
		size={course && !lab ? 'wide' : 'standard'}
		fillHeight={!!course && !lab}
		icon="BookOpen"
		open={panel === 'chapters'}
		{dismiss}
		closeLabel={tutorial ? 'Close lessons' : 'Close chapters'}
	>
		{#if panel === 'chapters' && tutorial}
			<div class="row"><a href="/">Main menu</a><a href="/campaign">Play campaign</a></div>
			<p>{cleared} / {tutorial.length} lessons · {stored ? 'Practice saved separately' : 'This tab only'}</p>
			<nav class="lessons" aria-label="Choose lesson">
				{#each tutorial as item, i}
					<button
						data-lesson={item.key}
						class:chosen={lesson === item}
						aria-current={lesson === item ? 'step' : undefined}
						onclick={() => open(item)}>{i + 1}. {item.topic}{completed.includes(item.key) ? ' ✓' : ''}</button
					>
				{/each}
			</nav>
		{:else if panel === 'chapters' && lab}
			<p>{stored ? 'Saved on this device' : 'This tab only'} · Campaign progress is separate.</p>
			<div class="row">
				<a href="/">Main menu</a>
				<a href="/campaign">Campaign</a>
				<button onclick={targets}>How to play</button>
				<button onclick={receipts}>Receipts</button>
			</div>
		{:else if panel === 'chapters'}
			{#if campaign}
				<div class="chapter-links">
					<p>{cleared} / {campaign.length} goals cleared · {stored ? 'Saved on this device' : 'This tab only'}</p>
					<a href="/">Main menu</a>
					<a href="/tutorial">Tutorial</a>
					{#if unfinished}
						<button onclick={() => unfinished && open(unfinished, true)}>First unfinished goal →</button>
					{/if}
				</div>
				<nav class="chapter-links labs" aria-label="Labs and alternate builds">
					<a href={'/preview/pallet-works' + urlFor(experiments[0])}>Rocket kit lab</a>
					<a href={'/preview/pallet-works' + urlFor(cronLab[0])}>Cron lab</a>
					<a href="/workshops/eclipse-relay">Eclipse relay · Stress lab</a>
					{#if cpuLab}<button onclick={() => cpuLab && open(cpuLab)}>Node.js CPU lab</button>{/if}
					{#if reusable}
						<button onclick={() => { dismiss(); restart(reusable, layouts.get(previousShift.key)); }}>Try prior build</button>
					{/if}
					{#if shift.bonus}<button onclick={() => open(base)}>Original load</button>{/if}
				</nav>
			{/if}
			<div class="row">
				{#if !campaign}
					<button onclick={() => open(experiments[0])}>Rocket kits</button>
					<button onclick={() => open(cronLab[0])}>Cron jobs</button>
				{/if}
				{#each campaign ? ['New Grad', 'Junior', 'Senior', 'Staff'] : ['New Grad kits', 'Junior kits', 'New Grad', 'Junior'] as tier}<button
						class:chosen={!searching && rank === tier}
						onclick={() => {
							search = '';
							rank = tier;
						}}>{tier}</button
					>{/each}
				<input
					type="search"
					aria-label="Find a chapter"
					placeholder="Goal or machine · all ranks"
					bind:value={search}
					onkeydown={(e) => {
						if (e.key === 'Enter' && !e.isComposing && searching && groups.length) {
							e.preventDefault();
							open(groups[0].shift);
						}
					}}
				/>
			</div>
			{#each groups as row}
				{@const target = row.shift}
				<div class="chapter">
					<button class="destination" onclick={() => open(target)}>
						{#if campaign}<MachineBadge kind="app" art={row.art} />{/if}
						<span>
							{#if campaign || searching}
								{target.card.title}
								<small>{searching ? target.rank + ' · ' : ''}{target.level ? target.level + '. ' : ''}{target.chapter}</small>
							{:else}
								{target.level ? target.level + '. ' : ''}{target.chapter}
							{/if}
						</span>
					</button>
					<nav aria-label={target.chapter}>
						{#each row.goals as g}
							<button
								data-shift={g.key}
								title={g.card.title}
								aria-label={g.card.title}
								class:chosen={base === g}
								class:matched={searching && target === g}
								onclick={() => open(g)}>{completed.includes(g.key) ? '✓' : g.card.goal}</button
							>
						{/each}
					</nav>
				</div>
			{:else}<p>No matching goals or machines.</p>{/each}
		{/if}
	</GameWindow>
	<GameWindow
		title={card.title}
		icon={panel === 'targets' ? 'Crosshair' : 'Receipt'}
		open={panel === 'receipts' || panel === 'targets'}
		{dismiss}
		closeLabel="Close receipts"
	>
		{#if panel === 'targets' || (!campaign && panel === 'receipts')}
			{#if campaign}<p>{card.brief}</p>{/if}
			{#if card.site}<p>Optional · Choose Switch, select a busy machine and place the switch in a lit spot. One trunk bundles up to {fiberPitchLimit - 1} nearby fibers. Remove restores direct runs. Timing, capacity and rent stay the same.</p>{/if}
			{#if card.site && end && play.passed}<p>{card.lesson}</p>{/if}
			<h3>Shipment targets</h3>
			{#each receipt.checks as c, i}
				{@const visible = end || (c.dueAt !== undefined && time >= c.dueAt)}
				<p class="test" class:missed={visible && !passes(c)}>
					<span
						>{goalText(c)}{#if end && c.bill}<small class="bill">{c.bill.text}</small>{/if}</span
					>
					{#if visible}<b
							>{previous ? measure(previous.checks[i]) + ' → ' : ''}{measure(c)}
							{passes(c) ? '✓' : '×'}</b
						>{/if}
				</p>
			{/each}
		{/if}
		{#if panel === 'receipts' || (!campaign && panel === 'targets')}
			<h3>Receipts · tap to replay</h3>
			{#each campaign ? receipt.marks.slice(0, at + 1) : receipt.marks as m, i}
				<button
					class="entry"
					data-op={m.op}
					data-at={m.at}
					data-station={m.pad}
					data-stage={m.stage}
					data-commit={m.completesService}
					class:missed={missed(m)}
					class:chosen={i === (receiptFocus ?? selectedMark)}
					onclick={() => jump(i)}
				>
					<small>{timestamp(m.at)} · {stationName(m)}</small>{entryText(m)}
				</button>
			{/each}
		{/if}
	</GameWindow>
</main>

<style>
	:global(body) {
		margin: 0;
		background: #0c151f;
		color: var(--lunar-text);
	}
	main {
		max-width: 1340px;
		margin: auto;
		padding: 12px 2vw;
		font: var(--game-reading);
	}
	.flight {
		--lunar-amber: #b0d1dd;
		--lunar-sand: #d7d6c9;
	}
	.flight .machine {
		max-width: 145px;
		color: #d3dee2;
		border-color: transparent;
		background: transparent;
	}
	/* The plate on the floor carries selection. Keep labels legible
	   without a second rectangular focus marker under each machine. */
	.flight .machine:is(.here, .fixed, .active, .miss, .destination, .origin, :hover, :focus-visible) {
		border-color: transparent;
		background: transparent;
	}
	.flight .machine.here {
		color: var(--lunar-light);
	}
	.flight .machine.outage {
		color: var(--lunar-muted);
		text-decoration: line-through;
		border-style: dashed;
	}
	.flight .machine.miss {
		color: var(--lunar-coral);
	}
	.flight .machine.destination {
		color: var(--lunar-mint);
	}
	.flight .machine.remove {
		color: var(--lunar-coral);
	}
	.flight .machine.origin {
		color: var(--lunar-light);
	}
	.mounts {
		position: absolute;
		width: max-content;
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: 2px;
	}
	.mounts button {
		display: flex;
		padding: 2px 6px;
		align-items: center;
		justify-content: center;
		min-height: 34px;
		min-width: 36px;
		background: #14202a;
	}
	.mounts button.reading {
		flex-direction: column;
		justify-content: center;
		font-size: 12px;
		max-width: 85px;
		padding: 2px;
		line-height: 1.15;
		overflow-wrap: anywhere;
	}
	.bill {
		display: block;
	}
	.mounts button.reading span {
		white-space: nowrap;
		font-size: 11px;
	}
	.mounts button.nudge {
		min-width: 30px;
	}
	.good {
		color: var(--lunar-mint);
	}
	.catchup {
		color: var(--lunar-mint);
	}
	.transport output {
		text-align: right;
		min-width: 106px;
	}
	.transport button,
	.ticket button {
		min-height: 36px;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 7px;
	}
	.ticket {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		align-items: center;
	}
	.ticket .target {
		background: transparent;
		border: 0;
		text-align: left;
		padding: 3px 0;
		font: var(--game-reading);
	}
	.promises,
	.timings {
		display: flex;
		flex-wrap: wrap;
		column-gap: 12px;
	}
	.timings {
		font: var(--game-label);
	}
	.timings.reported {
		display: grid;
		row-gap: 2px;
	}
	.timings.reported > span {
		display: flex;
		justify-content: space-between;
		gap: 6px;
		white-space: nowrap;
	}
	.timings .prior {
		color: var(--lunar-muted);
	}
	.ticket:has(.timings) .advance {
		padding-inline: 5px;
		font: var(--game-label);
	}
	.ticket .target:has(.timings) {
		gap: 3px;
	}
	.checks {
		display: flex;
		gap: 3px;
		padding: 6px;
		border: 1px solid var(--lunar-edge);
	}
	.checks span {
		width: 6px;
		height: 6px;
		background: var(--lunar-edge);
	}
	.checks .met {
		background: var(--lunar-mint);
	}
	.checks .short {
		background: var(--lunar-coral);
	}
	.ticket .target:is(:hover, :focus-visible) .checks {
		border-color: currentColor;
	}
	.flight header {
		padding: 0;
		border: 0;
	}
	@media (min-width: 900px) {
		.flight .compact .ticket.stamp:has(.shelf-time) {
			width: 456px;
		}
		.flight .compact .ticket.stamp {
			position: absolute;
			left: calc(100% + 8px);
			top: -1px;
			width: 360px;
			padding: 6px;
			border: 1px solid var(--lunar-rim);
			background: #1b2b36f2;
		}
	}
	.flight .ticket.stamp {
		flex-wrap: nowrap;
	}
	.flight .ticket.stamp button {
		padding-inline: 7px;
		min-width: 36px;
	}
	.flight .ticket.stamp button:not(.inspect) {
		flex-shrink: 0;
	}
	.flight .ticket.stamp .inspect {
		overflow-wrap: anywhere;
		border-color: transparent;
		background: transparent;
		text-align: left;
	}
	.flight .ticket.stamp .inspect:hover,
	.flight .ticket.stamp .inspect:focus-visible {
		border-color: currentColor;
	}
	.flight .ticket.stamp .inspect.missed {
		color: var(--lunar-coral);
	}
	.compact .result {
		padding: 0;
		margin: 0;
		border: 0;
		background: none;
		gap: 4px;
	}
	.compact .result summary {
		padding: 4px 0;
		color: var(--lunar-muted);
	}
	.flight .result {
		flex-wrap: wrap;
		font: var(--game-reading);
	}
	.result details {
		flex: 1 1 240px;
	}
	.result summary {
		cursor: pointer;
		font: var(--game-label);
		padding: 4px;
	}
	.result details p {
		margin-block: 6px;
	}
	.ticket .advance {
		background: #264b3d;
		margin-left: auto;
		border-color: var(--lunar-mint);
	}
	.ticket.stamp button {
		padding: 4px 10px;
	}
	.flight .brief.watch {
		position: static;
	}
	.flight .fitter .rack {
		justify-content: flex-start;
	}
	.flight .fitter .rack p {
		order: 1;
		max-width: 550px;
	}
	.flight .fitter .row button,
	.flight .choices button {
		min-height: 40px;
	}
	@media (max-width: 740px) {
		.flight .brief .order {
			gap: 1px;
		}
		.ticket .target {
			font-size: 13px;
		}
		.flight .title small {
			font-size: 10px;
		}
		.flight .ticket.stamp {
			gap: 2px;
		}
		.flight .ticket.stamp .inspect {
			padding-inline: 2px;
			gap: 3px;
		}
		.flight .brief:not(.magnify) {
			gap: 1px;
			padding-block: 2px;
		}
		.flight header nav {
			flex-wrap: wrap;
			max-width: 49%;
			gap: 2px;
		}
		.flight h1 {
			overflow-wrap: anywhere;
		}
		.flight .mounts button {
			min-height: 38px;
		}
	}
	.brief.watch {
		position: sticky;
		top: 0;
		z-index: 2;
		background: #0c151f;
	}
	.cutaway {
		display: grid;
		justify-items: center;
		gap: 3px;
	}
	.cutaway canvas {
		image-rendering: pixelated;
		display: block;
	}
	.cutaway .enlarge {
		padding: 0;
		border: 0;
		background: transparent;
		cursor: zoom-in;
	}
	.magnify .enlarge {
		cursor: zoom-out;
	}
	.stepper {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-items: center;
		gap: 4px;
	}
	.stepper button {
		font-size: 13px;
		padding: 6px 9px;
		min-width: 32px;
	}
	.stepper button.play {
		min-width: 63px;
	}
	@media (max-width: 480px) {
		.stepper button {
			font-size: 11px;
			padding: 6px;
			min-width: 29px;
		}
	}
	@media (max-width: 740px) {
		.brief.watch.magnify {
			position: static;
		}
	}

	.order {
		display: grid;
		gap: 7px;
		flex: 1;
		min-width: 220px;
	}
	.order .stepNote {
		min-height: 2lh;
	}
	.order small {
		color: var(--lunar-muted);
	}
	.comparison button {
		font-size: 12px;
		padding: 5px 8px;
	}
	.legend {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
		font-size: 13px;
	}
	.legend span:first-child {
		color: #86d3ff;
	}
	.legend span:nth-child(2) {
		color: #82dbb2;
	}
	.legend span:nth-child(3) {
		color: #c0a5ff;
	}
	.legend span:last-child {
		color: #ff9980;
	}
	.brief.withCase {
		flex-wrap: wrap;
		column-gap: 18px;
	}
	.magnify .cutaway {
		width: 100%;
	}
	.choices.sieve {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}
	.sieve button {
		font-size: 13px;
		min-height: 44px;
		justify-content: center;
		text-wrap: balance;
	}
	.sieve small {
		display: block;
		color: var(--lunar-muted);
		margin-top: 4px;
	}
	i.piece {
		background-image: url(/machines/pallet-parts.png);
		background-size: calc(128 * var(--art-unit)) auto;
		flex-shrink: 0;
	}
	.rack:has(.sieve) p {
		max-width: 29%;
	}
	main.above {
		display: flex;
		flex-direction: column;
	}
	.above .transport,
	.above header,
	.above .brief {
		order: -2;
	}
	.above .fitter {
		order: -1;
	}
	p,
	h1,
	h3 {
		margin: 0;
	}
	h1,
	h3 {
		font: var(--game-title);
		color: var(--lunar-sand);
	}
	h3 {
		font-size: 18px;
		margin: 18px 0 8px;
	}
	a {
		color: var(--lunar-muted);
	}
	header,
	.row,
	.brief,
	footer,
	.rack,
	.chapter,
	.test,
	.result {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	header {
		padding-bottom: 9px;
		border-bottom: 2px solid var(--lunar-track);
	}
	header,
	footer,
	.brief,
	.rack,
	.chapter,
	.test,
	.result {
		justify-content: space-between;
	}
	button,
	input {
		font: var(--game-label);
		background: #213240;
		color: var(--lunar-light);
		border: 2px solid var(--lunar-edge);
		padding: 8px 11px;
	}
	button {
		cursor: pointer;
	}
	button:hover:enabled,
	button.chosen,
	button:focus-visible {
		border-color: var(--lunar-amber);
		color: var(--lunar-amber);
	}
	button:disabled {
		opacity: 0.48;
		cursor: default;
	}
	.title,
	.slip p {
		flex: 1;
	}
	small,
	footer {
		font: var(--game-label);
		color: var(--lunar-muted);
	}
	nav,
	.choices {
		display: flex;
		gap: 4px;
	}
	nav button {
		min-width: 36px;
	}
	.brief {
		padding: 10px 0;
	}
	.stage {
		position: relative;
	}
	.platform {
		display: contents;
	}
	.machine.mountedHost {
		max-width: min(135px, 32vw);
	}
	.machine.mountedHost:before {
		pointer-events: none;
	}
	.machine.mountedHost.editHost:before,
	.machine.mountedHost.destination:before {
		/* Connect to the whole host, including the upper mounting plate. */
		width: calc(252 * var(--art-unit));
		left: calc(50% - 126 * var(--art-unit));
		height: calc((166 + var(--tower-rise)) * var(--art-unit));
		pointer-events: auto;
	}
	.field {
		position: relative;
		overflow: hidden;
	}
	.field canvas {
		display: block;
		image-rendering: pixelated;
	}
	.machine {
		position: absolute;
		transform: translate(-50%, 0);
		padding: 4px 2px;
		line-height: 1.3;
		color: #f7d291;
		background: #142331;
		border: 1px solid #746142;
	}
	.machine:before {
		content: '';
		position: absolute;
		bottom: 100%;
		left: 4%;
		width: 92%;
		height: calc(135 * var(--art-unit));
	}
	/* Keep the label box as the exact origin of its projected child layers. */
	.machine.shaped {
		border: 0;
		padding: 5px 3px;
	}
	.machine.shaped:before {
		content: none;
	}
	/* Follow the host up to its roof, leaving the empty corners outside. */
	.machine.localHost:before {
		--tip: calc(56 * var(--art-unit));
		left: calc(50% - 96 * var(--art-unit));
		width: calc(192 * var(--art-unit));
		height: calc((126 + var(--tower-rise)) * var(--art-unit));
		clip-path: polygon(50% 0, 100% var(--tip), 100% calc(100% - var(--tip)), 50% 100%,
			0 calc(100% - var(--tip)), 0 var(--tip));
	}
	/* The compact reel housing needs less headroom above its label. */
	.machine.taskPair:before {
		height: calc(112 * var(--art-unit));
	}
	.machine small {
		display: block;
		color: #e0e4e8;
		font-size: 12px;
		line-height: 1.25;
		text-wrap: balance;
	}
	.machine .pending {
		color: #ffbd91;
		white-space: nowrap;
	}
	.flight .machine.gauged,
	.flight .machine:has(.pending) {
		max-width: none;
		width: auto !important;
	}
	.machine.gauged,
	.machine:has(.pending) > span {
		white-space: nowrap;
	}
	.machine small.hardware:not(.pending) {
		color: var(--lunar-cyan);
	}
	.hardware span + span:before {
		content: ' · ';
	}
	.machine small.receipt-route {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 3px;
		color: #d0e6e7;
	}
	.machine.fixed {
		background: #101c27dc;
		color: #c3d0dc;
		border-color: transparent;
	}
	.machine .pod-motor {
		position: absolute;
		display: block;
		transform: translate(-50%, -100%);
		width: calc(90 * var(--art-unit));
		height: calc(96 * var(--art-unit));
		clip-path: polygon(22% 14%, 48% 0, 68% 0, 84% 14%, 100% 71%, 100% 77%,
			55% 100%, 40% 100%, 0 76%, 0 70%, 15% 61%, 15% 28%);
	}
	.field .rack-lid {
		position: absolute;
		z-index: 2;
		padding: 0;
		border: 0;
		background: transparent;
		clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
		cursor: pointer;
	}
	.field .rack-lid:is(:hover, :focus-visible) {
		background: #a4e3ff40;
	}
	.field .local-seat:is(:enabled, :hover, :focus-visible) {
		position: absolute;
		transform: translate(-50%, -50%);
		padding: 0;
		clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
		background: transparent;
		border: none;
		outline: none;
		cursor: crosshair;
		z-index: 2;
	}
	.machine.active {
		border-color: var(--lunar-mint);
	}
	.machine.here {
		background: #4c3c26;
		border-color: var(--lunar-amber);
	}
	.machine:focus-visible {
		outline: none;
	}
	.loading {
		position: absolute;
		left: 10%;
		top: 45%;
	}
	.fitter {
		padding: 12px;
		background: var(--lunar-panel);
		border-top: 2px solid var(--lunar-amber);
	}
	.row,
	.choices {
		flex-wrap: wrap;
		gap: 6px;
	}
	.rack {
		margin-top: 9px;
	}
	.rack p {
		max-width: 54%;
	}
	.choices button {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 5px 9px;
	}
	i {
		display: block;
		background: url(/machines/pallet-switchbank.png) no-repeat;
		image-rendering: pixelated;
		background-size: calc(192 * var(--art-unit)) auto;
	}
	.close {
		margin-left: auto;
	}
	.controls {
		margin: 10px 0;
	}
	.play {
		background: #285340;
		border-color: #5faa87;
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
		accent-color: #82b3c9;
		cursor: pointer;
		padding: 0;
	}
	.wait {
		margin: 5px 0;
		color: var(--lunar-sand);
	}
	.slip {
		line-height: 1.45;
	}
	.slip button {
		font-size: 15px;
		padding: 6px 12px;
	}
	strong {
		color: var(--lunar-sand);
		font-weight: 400;
	}
	.result {
		padding: 9px 11px;
		background: var(--lunar-panel);
		margin: 4px 0 7px;
		border-left: 4px solid var(--lunar-coral);
	}
	.result strong {
		color: var(--lunar-coral);
		margin-right: 12px;
	}
	.result.passed {
		border-color: var(--lunar-mint);
	}
	.passed strong {
		color: var(--lunar-mint);
	}
	footer {
		border-top: 2px solid var(--lunar-track);
		margin-top: 14px;
		padding: 10px 0;
		flex-wrap: wrap;
	}
	input[type='search'] {
		min-width: 120px;
		flex: 1;
		width: 125px;
	}
	.chapter,
	.test {
		padding: 5px 0;
		border-bottom: 1px solid var(--lunar-track);
	}
	.chapter > button,
	.entry {
		background: transparent;
		border: 1px solid transparent;
		text-align: left;
	}
	.chapter-links {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px 16px;
		font: var(--game-label);
	}
	.chapter-links p {
		margin: 0 auto 0 0;
	}
	.labs {
		padding: 6px 0 10px;
		margin-bottom: 10px;
		border-bottom: 1px solid var(--lunar-track);
	}
	.chapter-links button {
		padding: 5px 8px;
	}
	.chapter-links a:hover,
	.chapter-links a:focus-visible {
		color: var(--lunar-amber);
	}
	.destination {
		display: flex;
		align-items: center;
		gap: 12px;
		flex: 1;
		padding: 4px 8px;
	}
	.destination small {
		display: block;
		margin-top: 3px;
	}
	.chapter button.matched {
		color: var(--lunar-mint);
		border-color: currentColor;
	}
	.entry {
		display: block;
		width: 100%;
		border-top-color: var(--lunar-track);
	}
	.entry small {
		display: block;
		margin-bottom: 4px;
	}
	.missed {
		color: var(--lunar-coral);
	}
	@media (max-width: 740px) {
		.brief.withCase {
			justify-content: center;
		}
		/* Make room for the ram and both input racks below the current pair. */
		.pairing .order > p,
		.pairing .order > small {
			display: none;
		}
		.pairing .order {
			gap: 4px;
			font-size: 13px;
		}
		.withCase .cutaway {
			width: 100%;
		}
		.choices.sieve {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.rack:has(.sieve) p {
			max-width: none;
		}
		main {
			padding: 6px 1vw;
			font-size: 14px;
		}
		header,
		.brief {
			gap: 5px;
		}
		h1 {
			font-size: 17px;
		}
		header small {
			font-size: 11px;
		}
		nav button {
			min-width: 27px;
			padding: 6px;
		}
		button,
		.slip button {
			font-size: 12px;
			padding: 7px 6px;
		}
		.brief {
			padding: 6px 3px;
			line-height: 1.39;
		}
		.machine {
			font-size: 12px;
		}
		.machine small {
			font-size: 11px;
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
		.rack {
			display: block;
		}
		.rack p {
			max-width: 100%;
			margin-bottom: 7px;
		}
		.fitter {
			padding: 7px;
		}
		footer span {
			order: 3;
		}
	}
	.flight {
		isolation: isolate;
		position: relative;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		max-width: none;
		--dock: 62px;
		height: calc(100dvh - var(--dock));
		padding: 12px 0 0;
		overflow-x: hidden;
		overflow-y: auto;
		overflow-anchor: none;
	}
	.flight .stage {
		/* Leave room for the points of the deck on shallow screens. */
		width: min(94vw, 1360px, max(920px, (100dvh - 168px) * 1.7));
		margin: auto;
		flex: none;
	}
	.flight:not(.stocked) .platform :global([data-stock]) {
		display: none;
	}
	.ticket-space {
		display: contents;
	}
	@media (min-width: 960px) {
		/* The before/after rows may wrap. Keep the press on its original
		   deck coordinate as each receipt arrives and the clocks settle. */
		.ticket-space.reserve:not(:has(details[open])) {
			display: block;
			flex: 0 0 124px;
			min-height: 0;
		}
	}
	/* Leave the H2 power block above the transport on shallow desks.
	   The goal occupies the empty far corner of this two-rack deck. */
	@media (min-width: 960px) and (max-height: 650px) {
		.ticket-space.stamped.reserve:not(:has(details[open])) {
			flex-basis: clamp(0px, 100dvh - 500px, 124px);
		}
	}
	@media (min-width: 960px) and (max-height: 720px) {
		.ticket-space.sharing.reserve:not(:has(details[open])) {
			flex-basis: clamp(0px, 100dvh - 575px, 124px);
		}
	}
	.flight .console {
		flex: none;
		box-sizing: border-box;
		position: relative;
		z-index: 2;
		margin-inline: auto;
		width: min(100%, 1220px);
		padding: 10px;
		background: #1b2b36f2;
		border: 1px solid var(--lunar-rim);
	}
	.flight .console.compact {
		width: min(calc(100% - 16px), 366px);
		margin-inline: clamp(8px, 1vw, 16px) 0;
		padding: 7px 10px;
	}
	.lessons {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 225px), 1fr));
		gap: 4px;
	}
	.lessons button {
		min-height: 40px;
		text-align: left;
	}
	.flight button.lesson-list {
		color: var(--lunar-mint);
		font: var(--game-label);
		background: transparent;
		padding: 3px 0;
		text-align: left;
		border: none;
	}
	.compact header {
		flex-wrap: wrap;
		gap: 6px;
	}
	.compact h1 {
		font-size: 18px;
		line-height: 1.25;
		color: var(--lunar-light);
	}
	.compact nav {
		flex-wrap: wrap;
		max-width: 50%;
	}
	.flight .compact header nav.expanded {
		order: 1;
		max-width: 100%;
		flex-basis: 100%;
	}
	.compact nav button,
	.goal-count,
	.fold {
		font-size: 13px;
		padding: 3px;
		min-width: 30px;
		min-height: 30px;
		border-width: 1px;
	}
	.goal-count {
		padding-inline: 8px;
	}
	.fold {
		background: var(--lunar-inset);
	}
	.flight .compact .brief {
		padding: 0;
		background: transparent;
	}
	.flight .compact.collapsed .brief,
	.controls.empty {
		display: none;
	}
	.compact .order {
		width: 100%;
		min-width: 0;
		gap: 3px;
	}
	.compact .ticket .target {
		min-height: 31px;
		flex: 1 1 130px;
		justify-content: start;
		line-height: 1.35;
	}
	.compact .target:has(+ .advance) > .good {
		font: var(--game-label);
		text-wrap: balance;
	}
	.flight .machine.quiet:not(:hover, :focus-visible, .here, .miss, .active, .outage) {
		color: transparent;
		background: transparent;
		border-color: transparent;
	}
	.flight .controls,
	.flight .fitter {
		box-sizing: border-box;
		width: min(96vw, 1080px);
		margin: 6px auto;
		position: relative;
		flex: none;
	}
	@media (min-width: 1008px) {
		/* Keep 42 half-tile pairs across for the crane and the far rack.
		   Quantize the available width, never the art or its hit targets. */
		.twoRows ~ .stage {
			min-width: 1008px;
			width: round(down, min(94vw, 1320px, (100dvh - 168px) * 1.7), 24px);
		}
		.twoRows.reserve:not(:has(details[open])) {
			/* 554px of machinery plus the dock and top inset. */
			flex-basis: clamp(92px, 100dvh - 628px, 136px);
		}
		.twoRows.reserve .console.compact {
			width: 512px;
		}
		/* While fitting a machine, borrow the receipt's place beside the
		   goal. The board and its controls stay on the same pixel. */
		.twoRows.reserve:not(:has(details[open])):has(~ .fitter) .ticket.stamp {
			display: none;
		}
		.twoRows.reserve:not(:has(details[open])) ~ .fitter {
			position: absolute;
			z-index: 3;
			top: 12px;
			right: 1vw;
			width: min(680px, 98% - 524px);
			max-height: calc(100% - 24px);
			overflow: auto;
			margin: 0;
			padding: 7px 48px 7px 9px;
			border: 1px solid var(--lunar-rim);
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 6px;

			& > .row:first-of-type, & > .rack {
				display: contents;
			}
			& button {
				padding-inline: 6px;
			}
			& .close {
				position: absolute;
				top: 7px;
				right: 8px;
				min-width: 34px;
			}
			& .choices {
				flex: 1 0 auto;
				max-width: 100%;
			}
			& .row button:not([data-slot], .close) {
				order: 1;
			}
			& .rack p {
				order: 2;
				width: 100%;
				font: var(--game-label);
				line-height: 1.5;
			}
		}
	}
	@media (min-width: 1008px) and (max-height: 763px) {
		/* The full assignment remains in Targets on shallow desktops. */
		.twoRows.reserve .order > small {
			display: none;
		}
	}
	.flight .controls .slip {
		background: var(--lunar-panel);
		padding: 6px;
	}
	.flight .transport {
		position: fixed;
		inset: auto 6px 6px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		pointer-events: none;
		z-index: 5;
	}
	.flight .transport .row {
		pointer-events: auto;
		box-sizing: border-box;
		height: 52px;
		flex-wrap: nowrap;
		gap: 4px;
		padding-inline: 5px;
		border: 1px solid var(--lunar-rim);
		border-top: 2px solid var(--lunar-stone);
		border-bottom: 3px solid var(--lunar-inset);
		background: var(--lunar-panel) url('/hud-finish.png') left top / 8px 64px repeat-x;
	}
	.flight .transport button {
		min-width: 36px;
		padding: 4px 6px;
		background: var(--lunar-raised);
	}
	.flight .transport .play {
		background: #285340;
	}
	.flight .transport .finish {
		background: var(--lunar-cyan);
		border-color: var(--lunar-light);
		color: var(--lunar-inset);
	}
	.flight .transport .finish:enabled:is(:hover, :focus-visible) {
		background: var(--lunar-light);
		border-color: var(--lunar-amber);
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
	.flight .transport output {
		min-width: 0;
		margin: auto;
		font: var(--game-label);
		white-space: nowrap;
	}
	.flight .scrub input {
		margin: 0;
		width: 96px;
		height: 17px;
	}
	@media (max-width: 940px) {
		.flight .transport .row {
			gap: 2px;
			padding-inline: 3px;
		}
		.flight .transport button {
			min-width: 33px;
			padding: 4px;
		}
		.flight .transport .finish span {
			display: none;
		}
		.flight .scrub input {
			width: 76px;
		}
	}
	@media (max-width: 810px) {
		.flight {
			padding-top: 8px;
		}
		.flight.stocked {
			/* Keep the placement hint clear of the lowest editable machine.
			   Reserve its line before the first tap, so the board stays still. */
			--dock: 133px;
		}
		.flight .stage {
			width: 100%;
		}
		.flight .transport .row {
			height: 48px;
		}
		.flight .transport .finish span {
			display: inline;
		}
	}
	@media (max-width: 500px) {
		.flight .transport {
			inset-inline: 4px;
		}
		.flight .transport .row {
			padding-inline: 2px;
		}
		.flight .transport button {
			min-width: 32px;
			padding: 3px;
		}
		.flight .transport .finish span {
			display: none;
		}
		.flight .scrub input {
			width: clamp(60px, calc(100vw - 316px), 96px);
		}
		.flight .transport output {
			font-size: 11px;
		}
	}
	@media (max-width: 365px) {
		.flight .transport .row {
			gap: 1px;
		}
		.flight .transport button {
			min-width: 28px;
			padding: 1px;
		}
		.flight .scrub input {
			width: 56px;
		}
	}
	@media (max-width: 340px) {
		main.flight {
			padding-inline: 0;
		}
		.flight .brief {
			padding-inline: 0;
		}
	}
	.flight.expanse {
		overflow: auto;
		padding-top: 0;
		scroll-padding-top: 100px;
	}
	.expanse .console {
		position: sticky;
		top: 0;
		left: 0;
		z-index: 3;
		width: min(100%, 1248px);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px 12px;
		flex-wrap: wrap;
		padding: 6px 10px;
	}
	.expanse header, .expanse .brief, .site-result, .rooms, .mission {
		display: flex;
		align-items: center;
		gap: 6px;
		border: 0;
		padding: 0;
	}
	.expanse h1 { font: var(--game-reading); color: var(--lunar-light); }
	.expanse .console button { font: var(--game-label); padding: 6px; }
	.expanse .rent { background: transparent; border: 0; }
	.expanse .mission { color: var(--lunar-mint); background: #294342; }
	/* Keep the deck still as deadlines and late uploads replace the brief. */
	.cut-slot { display: grid; align-items: center; font: var(--game-label); }
	.cut-slot > * { grid-area: 1 / 1; }
	.cut-slot > span { padding-block: 8px; }
	.cut-slot > span:has(+ .live-cuts) { visibility: hidden; }
	.live-cuts { display: flex; align-items: center; gap: 6px; }
	.live-cuts > span { padding-inline: 8px; }
	.rooms button span { display: inline-block; width: 14px; text-align: left; }
	.rooms button span:empty { display: none; }
	.expanse .rooms button:has(span:empty) { padding-inline: 13px; }
	.expanse .logbook { display: flex; align-items: center; }
	.expanse .machine:before { height: calc(153 * var(--art-unit)); }
	.expanse .machine > span, .expanse .machine .loads {
		background: #152733e8;
		padding: 2px 4px;
		width: max-content;
		margin-inline: auto;
	}
	.expanse .machine .loads { margin-top: 3px; }
	.expanse .machine .loads.missed,
	.expanse .machine span.missed { color: #ff9e89; }
	.expanse .mounts button { min-height: 28px; }
	.expanse .brief { margin: 0; }
	.expanse .machine { font: var(--game-label); }
	.expanse .machine .loads { display: block; color: var(--lunar-light); }
	.expanse .site-result {
		flex: 1 0 100%;
		gap: 16px;
		font: var(--game-label);
	}
	.expanse .site-result button { text-align: left; }
	.expanse .site-result button.missed { flex-shrink: 0; }
	.expanse .missed { color: var(--lunar-coral); }
	.expanse .fitter { position: fixed; bottom: 66px; inset-inline: 0; z-index: 4; background: var(--lunar-panel); }
</style>
