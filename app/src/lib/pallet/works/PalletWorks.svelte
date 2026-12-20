<script lang="ts">
	import PartFitter from './PartFitter.svelte';
	import TitleBar from '$lib/ui/kit/TitleBar.svelte';
	import { dragWindow } from '$lib/ui/kit/drag-window';
	import BriefPanel from './BriefPanel.svelte';
	import ChapterMenu from './ChapterMenu.svelte';
	import TransportBar from './TransportBar.svelte';
	import RunVerdict from './RunVerdict.svelte';
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { flushSync, onMount, tick, untrack, type ComponentProps } from 'svelte';
	import type { Contract } from '$lib/shipyard/contracts';
	import type { Layout as YardLayout } from '$lib/shipyard/layout';
	import type { UplinkTrip, UplinkTrace, UplinkFocus, InspectTrip } from './uplink-trace';
	import { lineControls } from './roof-yard';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import TargetMeter from './TargetMeter.svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import PoolControls, { poolControl } from './PoolControls.svelte';
	import PairControls, { pairControls } from './PairControls.svelte';
	import GpuTarget from './GpuTarget.svelte';
	import { busySlot, streamPad, streamReading, type StreamTicket } from './stream-trace';
	import CraneTarget from './CraneTarget.svelte';
	import DiskPlate from './DiskPlate.svelte';
	import BrokerTarget from './BrokerTarget.svelte';
	import { cartonContacts } from './carton-contacts';
	import AssemblyTrip from './AssemblyTrip.svelte';
	import ReaderLine from './ReaderLine.svelte';
	import { readerFloor, readerService } from './reader-floor';
	import { assemblyFloor } from './worker-floor';
	import { inspectSlot, hostSlots, type HostSlot } from './host-contact';
	import SlotDetail from './SlotDetail.svelte';
	import ReadTrip from './ReadTrip.svelte';
	import BlenderTarget from './BlenderTarget.svelte';
	import CeleryTarget from './CeleryTarget.svelte';
	import VaultTarget from './VaultTarget.svelte';
	import { postgresPads, vaultRoofHeight } from '../vault-mounts';
	import { fiberPitchLimit } from './cable-key';
	import { padAt, pullCable, type CablePull } from './cable-pull';
	import CableLead from './CableLead.svelte';
	import { playCue } from '$lib/audio/cues';
	import { fabricBranches, switchSites, toggleSwitch, type FiberSwitch } from './fiber-switches';
	import ConstructionTools from './ConstructionTools.svelte';
	import { foundations, inventory, dismantle, erect, expandFloor, sitePlan, roofClearance, fitPads, withHeadroom, hasJack, sharedFiber, wireSlot, wired, lots, nearest, placing, type CutHandle, type Floor, type Layout, type Tool } from './construction';
	import { clearModule, connect as wireBuild, disconnect as unwireBuild, fitModule, layoutOf, padOf, placeBuilding, platformRoofs, removeBuilding, resizePlatform, setRoof, setSqlite, withSites } from './build-graph';
	import type { Build } from './types';
	import type { BuildingType } from '../../game/placeables/catalog';
	import { driveHeadroom } from './owner-floor';
	import { groundOffset } from '$lib/render/workshop-camera';
	import { taskArt, instrumentPlate, timerCase, timerReader } from './task-machine';
	import { buildingTiles, modemPad, taskFootprint } from './workshop-deck';
	import type { Highlight } from './registration';
	import type { Point } from '../../game/polyline';
	import ProgramRoof from './ProgramRoof.svelte';
	import FleetFittings from './FleetFittings.svelte';
	import { hour } from '../../game/resources/portfolio';
	import { closedHour, detailSlowdown, sampleIndex } from './fleet-trace';
	import { waveStart, type CalendarReplay } from './calendar-replay';
	import { compareFleet, type FleetPanel } from './fleet-comparison';
	import { foundationPlate } from '../scene';
	import { podPressArt, pressFrame, pressHead, pressHour } from './pod-press';
	import { hostBankArt, hostBankFrame } from './host-bank';
	import FleetPlan from './FleetPlan.svelte';
	import ClusterDeck from './ClusterDeck.svelte';
	import type { DispatchWindow } from './dispatch-trace';
	import type { DispatchTicket } from './dispatch-board';
	import { dispatchControls } from './dispatch-floor';
	import DispatchBoard from './DispatchBoard.svelte';
	import OwnerOrders from './OwnerOrders.svelte';
	import { ownerStations, type Move } from './ownership-floor';
	import OwnershipBoard from './OwnershipBoard.svelte';
	import OwnerShelf from './OwnerShelf.svelte';
	import { programPins, rowWindow, type FollowRows, type RowWindow } from './roof-program';
	import type { Grid } from '../../game/resources/module-grid';
	import PlatformWindow from './PlatformWindow.svelte';
	import PlatformCells from './PlatformCells.svelte';
	import { platformModules, seated, type ModuleChoice } from './platform-modules';
	import { Platform } from '../../game/placeables/entities';
	import { resizeProgram, validRoof, type RoofSize } from '../../game/resources/node-program';
	import { needsRoofUpgrade, upgradePrograms } from '../../game/resources/roof-upgrade';
	import type { LocalBay } from './local-bay';
	import { localRise, localSeat } from './local-machine';
	import { handoffSeats, type WorkSide } from './worker-handoff';
	import WorkerHandoff from './WorkerHandoff.svelte';
	import ScaleFloor from './ScaleFloor.svelte';
	import type { YardAim } from './scale-yard';
	import WorkshopCue from './WorkshopCue.svelte';
	import { dnsArt, dnsFrame } from './dns-machine';
	import { entranceArt, entranceFrame } from './entrance';
	import { podArt } from './pod-rack';
	import ServiceBlades from './ServiceBlades.svelte';
	import { sealArt, sealFrame } from './seal-press';
	import type { Visit as AddressVisit } from './address-trace';
	import { clockArt, clockFrame } from './address-clock';
	import { crewStatus, type JobTrack } from './job-trace';
	import { refitJob } from './job-route';
	import { checkArt, checkBase, checkPinFrame, checkPins } from './call-sign';
	import SpriteTarget from './SpriteTarget.svelte';
	import { boothArt, boothFrames, boothMount } from './screening-booth';
	import PowerTapTarget from './PowerTapTarget.svelte';
	import { powerTap } from './power-tap';
	import PodTargets from './PodTargets.svelte';
	import PodGaugeTargets from './PodGaugeTargets.svelte';
	import { podGauge, rackRoof, tryFit, type Detent, type PodPreview } from './pod-gauge';
	import { podPanel } from './pod-panel';
	import type { Cue } from './campaign-lessons';
	import { campaignLesson } from './campaign-lessons';
	import { pipeName } from './blueprint-catalog';
	import { modelArt, recipeModel } from './model-art';
	import FloorControls from './FloorControls.svelte';
	import { clientsAt, type VisitFocus } from '$lib/game/resources/client';
	import ClientInspector from '$lib/ui/ClientInspector.svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import { startPaceLoop } from '$lib/ui/pace-loop';
	import { packetContents } from '$lib/game/packet-mark';
	import { PaceClock, webTiming } from '$lib/game/pace';
	import type { OwnerWindow } from './migration-trace';
	import type { ReadWindow } from './read-trace';
	import { kitLabel, type AssemblyWindow } from './assembly-trace';
	import { alignedSpan, pixelDensity } from '$lib/factory/pixel-density';
	import { urlFor, type Shift } from '$lib/pallet/works/catalog';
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
	import { examine, geometry, worksArt, printFloor } from '$lib/pallet/works/floor';
	import { filmFor, hitShape, modulePlatform, padLooks } from '$lib/pallet/works/look';
	import type { Check, Mark, Receipt } from '$lib/pallet/works/types';
	import { poolEntry, poolReplay } from './pool-replay';
	import { names } from '$lib/pallet/works/packages';
	import parts from '$lib/pallet/works/switchbank.json';
	import WorkshopSky from './WorkshopSky.svelte';
	import { chapterIndex, chapterMatches } from './chapter-index';
	import { record, resume } from './progress';
	import { checkpoint, destination } from './scenario';

	type YardView = typeof import('$lib/shipyard/Shipyard.svelte').default;
	type YardProps = ComponentProps<YardView>;
	let { campaign, Shipyard }: {
		campaign: readonly Shift[];
		Shipyard?: YardView;
	} = $props();
	let yard = $state.raw<{ board: Shift; props: YardProps }>();
	let inspected = $state(false);
	let stored = $state(false);
	let restored = $state(false);
	let memory = new Map<string, readonly number[]>();
	let roofSizes = new Map<string, RoofSize>();
	// Palette cards: the free-form construction saved beside each goal's pins.
	let graphs = new Map<string, Build>();
	const clock = new PaceClock();
	let field = $state<HTMLDivElement>()!;
	let canvas = $state<HTMLCanvasElement>()!;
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
		const view = { clientWidth: viewWidth() };
		split = magnify && (view.clientWidth < 740 || (play.drawerRows === 1 && !!play.preview?.request?.rendition));
		const span = split ? 160 : 316;
		const max = magnify
			? Math.min(3.6, (innerHeight * 0.61) / (split ? 104 * play.drawerRows : 104))
			: view.clientWidth < 740
				? 1.4
				: (view.clientWidth * (campaign ? 0.44 : 0.31)) / 320;
		let pixels = Math.max(1, Math.floor(Math.min((view.clientWidth - 1) / span, max) * dpr));
		while (pixels > 1 && (alignedSpan(span, pixels / dpr) * pixels) / dpr > view.clientWidth) pixels--;
		unit = pixels / dpr;
	}
	function zoomPacket() {
		if (!magnify && streamVisit && !streamDone) {
			if (running) seek(clock.playhead, undefined, true);
			receiptStream = streamVisit;
			receiptFocus = receipt.marks.findLastIndex((m, i) => i <= at && m.key === receiptStream?.key);
			return receipts();
		}
		if (!magnify && logEntry) return receipts();
		// A failed edit or assembly can precede the final delivery. Inspect
		// the exact event named on the ticket, including ties in the clock.
		if (!magnify && !stepped && fault?.models && fault !== delivery) jump(play.problem);
		showGoals = collapsed = false;
		magnify = !magnify;
		resize();
		// Campaign floors carry no console. The enlarged packet opens in Receipts.
		if (campaign && !card.site) {
			if (magnify) receipts();
			return;
		}
		showPacket();
	}
	function showPacket() {
		void tick().then(() => {
			if (campaign) brief?.parentElement?.scrollIntoView({ block: 'start' });
			else if (brief?.previousElementSibling)
				window.scrollBy(0, brief.previousElementSibling.getBoundingClientRect().bottom);
		});
	}

	let panel = $state<'chapters' | 'targets' | 'receipts' | 'clients' | 'result' | 'intro'>();
	// Each campaign stage opens on its story and goals. Moving to the next
	// goal inside the same stage keeps playing.
	let introduced = '';
	$effect(() => {
		if (!opened || card.site) return;
		const id = card.id;
		untrack(() => {
			if (introduced === id) return;
			introduced = id;
			panel = 'intro';
		});
	});
	// Campaign floors show the outcome in a window. Open it once each time a
	// run reaches the end, and again only after the clock returns to zero.
	let resultShown = false;
	$effect(() => {
		if (!campaign || card.site) return;
		if (time === 0) resultShown = false;
		else if (end && !resultShown) {
			resultShown = true;
			untrack(() => { if (!panel) panel = 'result'; });
		}
	});
	let clientFocus = $state<string>();
	let highlighted = $state<VisitFocus>();
	let inspectedTableFor = $state('');
	function customers() {
		const visit = play.pair?.current ?? play.migration?.current;
		const kit = play.assembly?.inspecting ? play.assembly.current : undefined;
		const offer = trip?.input.visit;
		highlighted = offer && (time > 0 || stepped) && offer.start <= time ? offer
			: kit?.customer && kit.queued.at <= time ? { id: kit.customer.id, start: kit.queued.at, submission: kit.key }
			: visit?.customer && visit.at <= time ? { id: visit.customer.id, start: visit.at } : undefined;
		if (highlighted) clientFocus = highlighted.id;
		showCustomers();
	}
	function visitCustomer(id: string, start: number, submission: number) {
		highlighted = { id, start, submission };
		clientFocus = id;
		showCustomers();
	}
	function showCustomers() {
		if (running) seekFloor(clock.playhead);
		panel = 'clients';
		if (clientFocus) void tick().then(() => {
			document.querySelector('.customers button[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
		});
	}
	function followCustomerKit(kit: AssemblyWindow['kit']) {
		const line = play.assembly;
		if (!line) return;
		dismiss();
		magnify = false;
		if (podDeck && !deckOpen) viewFloor(0);
		followWindow(line.inspect(kit, time));
		void tick().then(() => {
			const trip = field.closest('main')?.querySelector<HTMLElement>('[data-assembly-trip]');
			trip?.querySelector<HTMLButtonElement>('.watch')?.focus({ preventScroll: true });
			trip?.scrollIntoView({ block: 'nearest' });
		});
	}
	function targets() {
		if (running) seekFloor(clock.playhead);
		panel = 'targets';
	}
	let receiptFocus = $state<number>();
	let receiptStream = $state.raw<StreamTicket>();
	function inspectMiss(index: number) {
		const mark = receipt.marks[index];
		visit(mark.diagnosis?.pad ?? mark.pad);
		receiptFocus = index;
		receipts();
	}
	function receipts() {
		if (running) seekFloor(clock.playhead);
		const run = play.uplink ?? play.production;
		if (uplinkFocus && play.uplink?.result) receiptFocus = trip?.index;
		if (run?.current && !stepped && !end && receiptFocus === undefined) {
			const index = receipt.marks.findLastIndex((mark, i) => i <= at && run.owner(mark) === run.current);
			if (index >= 0) receiptFocus = index;
		}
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
		receiptStream = undefined;
		panel = undefined;
		if (magnify && campaign && !card.site) {
			magnify = false;
			resize();
		}
	}
	let bench = $state<HTMLElement>();
	let baseFloor = $state.raw<Floor>(geometry(1024, 800, 1, 3));
	// Palette cards: the shared home of every building, before footprint snapping.
	let spareHome = $state.raw<Point>({ x: 0, y: 0 });
	// svelte-ignore non_reactive_update handlers read the current value when they run
	let layouts = new Map<string, Layout>();
	let layout = $state.raw<Layout>([]);
	let tool = $state<Tool>();
	// svelte-ignore state_referenced_locally the course never changes after mount
	let play = $state.raw(new Playback(campaign[0], campaign[0].card.start));
	const roofRepair = $derived(!!play.receipt.program && needsRoofUpgrade(play.receipt.program.grid, play.receipt.program.width));
	const floor = $derived(sitePlan(baseFloor, layout, play.card.pads, {
		roofSize: play.roofSize, hosts: play.receipt.program?.hosts.map(host => host.pad), wires: play.wires,
		program: play.receipt.program, roofs: play.build && platformRoofs(play.build),
	}));
	// A palette building without a site (a goal's starting construction) is
	// seated on the free lot nearest the shared home, one at a time.
	$effect(() => {
		if (!campaign || !play.build || layout.length !== card.pads.length || baseFloor.positions.length !== card.pads.length) return;
		const i = layout.findIndex((site, k) => k > 0 && site === null);
		if (i < 0) return;
		const open = untrack(() => {
			const roomy = lots(baseFloor, floor, i, false, layout, 3);
			return roomy.length ? roomy : lots(baseFloor, floor, i, false, layout);
		});
		const home = baseFloor.positions[i];
		layout = layout.with(i, open.length ? nearest(open, home.x, home.y).by : { x: 0, y: 0 });
	});
	// Placing a palette type: the run with one more building of it, unsited,
	// so the ghost, its lattice and its lots use the ordinary placement flow.
	const previews = new WeakMap<Playback, Map<string, Playback>>();
	function previewOf(type: string) {
		const build = play.build;
		if (!build) return;
		let cache = previews.get(play);
		if (!cache) previews.set(play, cache = new Map());
		let preview = cache.get(type);
		if (!preview) cache.set(type, preview = new Playback(shift, play.pins, play.roofSize,
			placeBuilding(withSites(build, layout), type as BuildingType, null)));
		return preview;
	}
	const placement = $derived.by(() => {
		const type = placing(tool);
		const preview = type && building ? previewOf(type) : undefined;
		if (!preview || baseFloor.positions.length !== card.pads.length) return;
		const pad = card.pads.length;
		const base = fitPads({ ...baseFloor, positions: [...baseFloor.positions, spareHome] },
			[...(baseFloor.tiles ?? card.pads.map(p => buildingTiles(p))), buildingTiles(preview.card.pads[pad])]);
		const sites = [...layout, null];
		const plan = sitePlan(base, sites, preview.card.pads, { wires: play.wires, roofs: preview.build && platformRoofs(preview.build) });
		return { play: preview, base, layout: sites as Layout, floor: plan, pad };
	});
	// A platform being sized: the build with it standing at `by`, drawn alone
	// as the ghost. The run depends only on the size, so it is cached by size.
	const sizedRuns = new WeakMap<Playback, Map<string, Playback>>();
	function sizedPreview(by: Point, size: RoofSize) {
		const type = placing(tool), build = play.build;
		if (!type || !build || baseFloor.positions.length !== card.pads.length) return;
		let cache = sizedRuns.get(play);
		if (!cache) sizedRuns.set(play, cache = new Map());
		const key = type + ' ' + size.width + 'x' + size.height;
		let preview = cache.get(key);
		if (!preview) cache.set(key, preview = new Playback(shift, play.pins, play.roofSize,
			placeBuilding(withSites(build, layout), type as BuildingType, null, size)));
		const pad = card.pads.length;
		const base = fitPads({ ...baseFloor, positions: [...baseFloor.positions, spareHome] },
			[...(baseFloor.tiles ?? card.pads.map(p => buildingTiles(p))), buildingTiles(preview.card.pads[pad])]);
		const plan = sitePlan(base, [...layout, by], preview.card.pads, { wires: play.wires, roofs: preview.build && platformRoofs(preview.build) });
		return { play: preview, plan, pad };
	}
	let ownerDrag = $state.raw<Move>();
	let yardAim = $state.raw<YardAim>();
	let workerAim = $state<WorkSide>();
	let lifted = $state.raw<{ slot: number; x: number; y: number }>();
	function carryGauge(slot: number, x?: number, y?: number) {
		if (x === undefined || y === undefined) {
			if (lifted?.slot === slot) lifted = undefined;
			return;
		}
		const r = canvas.getBoundingClientRect();
		lifted = { slot, x: Math.round((x - r.left) / floor.unit), y: Math.round((y - r.top) / floor.unit) };
	}
	const panels = $derived(floor.bases.map((base) => podPanel(floor.camera, base, card.sockets)));
	const looks = $derived(padLooks(play, floor.world.buildings));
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
	let bladePad = $state(-1), bladeHost = $state(-1);
	function pointBlade(pad: number, host: number) {
		bladePad = pad;
		bladeHost = host;
	}
	function gaugePreview(choice?: Pick<Detent, 'index' | 'value'>) {
		if (choice && running) seekFloor(clock.playhead);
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
	const owners = $derived(ownerStations(play));
	const handoffs = $derived(handoffSeats(play, floor.camera, floor.bases));
	const width = $derived(alignedSpan(split ? 160 : 316, unit)),
		height = $derived(alignedSpan(split ? 104 * play.drawerRows : 104, unit));
	const lesson = $derived(campaignLesson(play.shift));
	let shift = $derived(play.source),
		card = $derived(play.card),
		dockPad = $derived(modemPad(card.pads)),
		receipt = $derived(play.receipt);
	const keyedTable = $derived(receipt.keyedTable);
	const tableRows = $derived(keyedTable?.snapshots.findLast(sample => sample.at <= time)?.rows);
	$effect(() => {
		if (selected >= 0 && keyedTable?.pad === selected) inspectedTableFor = shift.key;
	});
	let uplinkFocus = $state.raw<UplinkFocus>();
	let previousLine = $state.raw<UplinkTrace>();
	let roofIndex = $state(-1);
	let roofCanvas = $state<HTMLCanvasElement>();
	let roofPitch = $state(1);
	// If every machine and adjustment is reachable from the working
	// roof, inspecting a peer should keep this same yard and camera.
	const mounts = $derived(lineControls(play));
	const integrated = $derived.by(() => {
		const program = receipt.program;
		if (!program || program.hosts.length !== 1 || card.site || building) return false;
		if (mounts) return true;
		if (program.options?.openService) return false;
		const table = program.table;
		return !!table && card.sockets.slice(0, program.offset).every((s, i) =>
			i === table.indexPin && s.pad === table.indexPad);
	});
	const roofHost = $derived(receipt.program?.hosts[integrated ? 0 : roofIndex]);
	const readers = $derived(readerFloor(play));
	const pressLine = $derived(assemblyFloor(play));
	const projector = $derived(pressLine?.terminal);
	let workerLine = $state<HTMLElement>();
	let dispatchPane = $state<HTMLElement>();
	// × on an order window hides it until the Orders key reveals it again.
	let ordersHidden = $state(false);
	async function revealOrders() {
		ordersHidden = false;
		if (dispatchPane && selected >= 0) {
			clearTool();
			await tick();
		}
		const orders = dispatchPane ?? workerLine;
		orders?.scrollIntoView({ block: 'nearest' });
		const target = orders?.querySelector<HTMLButtonElement>('.watch') ??
			orders?.querySelector<HTMLButtonElement>('.trip button, .lanes [aria-pressed=true]');
		target?.focus({ preventScroll: true });
	}
	function locateWorker() {
		if (!pressLine) return;
		const pad = spot?.pad ?? (readerFocus ? readerFocus.visit.pad ?? projector : play.assembly?.attempt?.pad) ?? pressLine.broker;
		visit(pad);
		field.querySelector<HTMLButtonElement>('[data-pad="' + pad + '"]')?.focus({ preventScroll: true });
	}
	const screened = $derived.by(() => { void time; return play.assembly?.screened ?? 0; });
	const proof = $derived.by(() => { void time; void kitFocus; return play.assembly?.replayFilm; });
	function project() {
		const contact = play.assembly?.project(play.pace);
		if (contact) followWindow(contact, projector);
	}
	const contacts = $derived(readers || projector !== undefined ? floor.bases.map((base, pad) => {
		const host = receipt.fitted?.[pad]?.host;
		return host && hostSlots(floor.camera, base, host.capacity);
	}) : undefined);
	let spot = $state.raw<HostSlot>();
	function inspectHost(pad: number, slot: number, change?: number) {
		if (running) seekFloor(clock.playhead);
		if (change !== undefined) seekFloor(change);
		const cell = inspectSlot(play, pad, slot, time);
		if (change === undefined && cell?.work) return followWindow(cell.work);
		if (change === undefined && cell?.contact?.from === time) return followWindow(cell.contact);
		// Keep the original dispatch while stepping through boot and
		// startup. Only following a different read changes the customer.
		const trace = play.reads;
		if (change === undefined && !kitFocus && !readerFocus && play.assembly?.inspecting)
			followWindow(play.assembly.inspect(play.assembly.current, time));
		else if (change === undefined && !readerFocus && !kitFocus && trace && trace.current.at <= time)
			followWindow(trace.point(trace.current, time));
		else clearTool();
		spot = cell;
	}
	const cartons = $derived(pressLine && cartonContacts(pressLine.broker, play.stations[pressLine.broker].line.places.length));
	const moving = $derived.by(() => { void time; return play.assembly?.moving ?? 0; });
	const shipped = $derived.by(() => { void time; return play.assembly?.completed ?? 0; });
	const working = $derived.by(() => { void time; return play.assembly?.working ?? 0; });
	function hasPodDeck(p: Playback) {
		if (readerService(p) || assemblyFloor(p)) return false;
		return !!p.receipt.fitted?.some(f => f?.host?.assembly) ||
			p.shift.card.sockets.some(s => s.podGauge?.axis === 'minimum') ||
			(!!p.receipt.fitted?.some(f => f?.host) && p.shift.card.sockets.some(s => s.podControl === 'parallel'));
	}
	const podDeck = $derived(hasPodDeck(play));
	const hasDeck = $derived(!!(receipt.program || podDeck));
	const deckOpen = $derived(integrated || (roofIndex >= 0 && hasDeck));
	// Removing a host closes its roof.
	$effect(() => {
		const host = receipt.program?.hosts[roofIndex];
		if (host && layout[host.pad] === null) untrack(() => (roofIndex = -1));
	});
	let goalJump = $state<HTMLButtonElement>();
	function revealFloor() {
		goalJump?.parentElement?.scrollIntoView({ block: 'start' });
	}
	$effect(() => {
		if (!goalJump) return;
		// Only the short landscape layout exposes this return button.
		// Reframe once on entry or rotation, never while panning or seeking.
		const observer = new ResizeObserver(() => {
			if (goalJump?.offsetHeight) revealFloor();
			else if (goalJump) field.closest('main')?.scrollTo(0, 0);
		});
		observer.observe(goalJump);
		return () => observer.disconnect();
	});
	function viewFloor(index: number) {
		clearTool();
		roofIndex = index;
		if (goalJump?.offsetHeight) void tick().then(revealFloor);
		else field.closest('main')?.scrollTo(0, 0);
	}
	function revealShelves() {
		void tick().then(() => {
			if (!owners) return;
			const target = field.querySelector('[data-owner="new"]') ?? field.querySelector('[data-pad="' + owners.destination + '"]');
			target?.scrollIntoView({ block: 'center' });
		});
	}
	function revealSites() {
		void tick().then(() => {
			if (!play.pair || deckOpen) return;
			const viewport = field.closest('main')!;
			const writer = field.querySelector('[data-rule="decline"]')?.getBoundingClientRect();
			const replica = field.querySelector('[data-rule="promote"]')?.getBoundingClientRect();
			if (!replica) return;
			// Fit both switches if possible. On a short landscape screen
			// keep the writer in view until the measured loss of contact.
			const frame = viewport.getBoundingClientRect();
			const delta = replica.bottom + 16 - frame.bottom;
			if (delta <= 0 || (play.pair.state === 'writer' && writer && writer.top - delta < frame.top + 44)) return;
			const step = alignedSpan(1, devicePixelRatio || 1);
			viewport.scrollTop = Math.ceil((viewport.scrollTop + delta) / step) * step;
		});
	}
	function followService() {
		viewFloor(-1);
		if (play.pair) revealSites();
		// A finished floor has no queue to watch. Replay the missed pickup
		// or upload. Switching cameras during a run keeps the same instant.
		if (end && play.production && play.replayContact) watchContact();
	}
	const dispatchStart = $derived(receipt.dispatch?.initial ?? 0);
	let dispatchLane = $derived(dispatchStart);
	let missingDispatch = $state.raw<DispatchTicket>();
	const dispatchKnobs = $derived(dispatchControls(play));
	const powerCut = $derived(receipt.dispatch?.cuts?.find(c => time >= c.start && time < c.end));
	function selectLane(i: number) {
		// Repatching a route is not a request to watch its last customer.
		// Keep a deliberate selection until another ticket is picked.
		clearTool();
		missingDispatch = undefined;
		dispatchLane = i;
	}
	function locateDispatch(pad: number) {
		visit(pad, true);
		field.querySelector<HTMLButtonElement>('[data-pad="' + pad + '"]')?.focus({ preventScroll: true });
	}
	let following = $state(-1);
	function revealStation(pad: number) {
		void tick().then(() => {
			if (deckOpen || (following !== pad && selected !== pad)) return;
			visit(pad);
			field.querySelector<HTMLButtonElement>('[data-pad="' + pad + '"]')?.focus({ preventScroll: true });
		});
	}
	function followStation(pad: number, instant: number, ticket?: DispatchTicket) {
		clearTool();
		if (ticket && play.dispatch) followWindow(play.dispatch.watch(ticket, instant));
		else seek(instant);
		following = pad;
		revealStation(pad);
	}
	// Inspect the same instant without activating a construction tool.
	function inspectPeer(pad: number) {
		if (running) seek(clock.playhead, undefined, false, integrated);
		if (integrated) {
			if (selected === pad) return closeParts();
			clearTool();
		} else viewFloor(-1);
		selected = pad;
		slot = operable[pad][0] ?? -1;
		if (integrated) focusParts(pad);
		else revealStation(pad);
	}
	// A server platform's window: its modules, armed one at a time and fitted
	// on the platform on the floor, and its size.
	let platformId = $state(-1);
	let platformTab = $state<'modules' | 'platform'>('modules');
	let moduleArm = $state.raw<ModuleChoice>();
	let moduleTurn = $state(0);
	let platformIssue = $state('');
	const moduleChoices = $derived(platformModules(shift.card.roof?.options));
	const openPlatform = $derived.by(() => {
		const build = play.build;
		if (!build || platformId < 0) return;
		const pad = padOf(build, platformId);
		const b = build.buildings[pad];
		const entity = floor.world.buildings[pad];
		if (!b?.size || !b.roof || layout[pad] === null) return;
		return { pad, building: b, size: b.size, grid: b.roof, entity: entity instanceof Platform ? entity : undefined };
	});
	$effect(() => {
		if (platformId >= 0 && !openPlatform) untrack(() => closePlatform());
	});
	function showPlatform(pad: number) {
		const b = play.build?.buildings[pad];
		if (!b?.roof) return false;
		clearTool();
		platformId = b.id;
		platformTab = 'modules';
		platformIssue = '';
		return true;
	}
	function closePlatform() {
		platformId = -1;
		moduleArm = undefined;
		platformIssue = '';
	}
	function armModule(choice?: ModuleChoice) {
		const keep = platformId;
		clearTool();
		platformId = keep;
		moduleArm = choice;
		moduleTurn = 0;
		platformIssue = '';
	}
	function fitCell(cell: number, issue: string) {
		const open = openPlatform, choice = moduleArm, build = play.build;
		if (!open || !choice || !build) return;
		platformIssue = issue;
		if (issue) return;
		const next = choice.block
			? fitModule(build, platformId, cell, seated(choice.block, cell, open.size.width, open.grid, moduleTurn))
			: { build: clearModule(build, platformId, cell), issue: '' };
		platformIssue = next.issue;
		if (next.build !== build) rebuild(play.pins, layout, next.build);
		// The module stays armed for the next cell.
		moduleArm = choice;
	}
	function fitSqlite(fitted: boolean) {
		if (!play.build || !openPlatform) return;
		platformIssue = '';
		rebuild(play.pins, layout, setSqlite(play.build, platformId, fitted));
	}
	function resizeOpenPlatform(size: RoofSize) {
		if (!play.build || !openPlatform) return;
		const next = resizePlatform(play.build, platformId, size);
		const clash = next.issue || roofClearance(floor, [openPlatform.pad], size);
		platformIssue = clash;
		if (!clash && next.build !== play.build) rebuild(play.pins, layout, next.build);
	}
	function watchPlatform() {
		const pad = openPlatform?.pad;
		const roof = receipt.program?.hosts.findIndex(host => host.pad === pad) ?? -1;
		closePlatform();
		if (roof >= 0) viewFloor(roof);
	}
	function removePlatform() {
		const pad = openPlatform?.pad;
		if (pad === undefined || !play.build) return;
		closePlatform();
		rebuild(play.pins, layout.filter((_, k) => k !== pad), removeBuilding(play.build, play.build.buildings[pad].id));
	}
	function fitProgram(grid: Grid) {
		const installed = receipt.program;
		if (!installed) return;
		// A platform in a build keeps its own modules.
		if (play.build && roofHost) {
			const { build } = setRoof(play.build, play.build.buildings[roofHost.pad].id, grid);
			if (build !== play.build) rebuild(play.pins, layout, build);
			return;
		}
		const pins = [...play.pins.slice(0, installed.offset), ...programPins(grid, installed.table?.query, installed.options)];
		if (pins.some((pin, index) => pin !== play.pins[index])) restart(pins, layout);
	}
	function planRoof(size: RoofSize) {
		const installed = receipt.program;
		if (!installed || !validRoof(size)) return { issue: 'Use at least three whole tiles per side.' };
		// A platform in a build resizes alone; a shared program resizes every host.
		const own = play.build && roofHost;
		const surface = own ? roofHost : installed;
		const from = { width: surface.width, height: surface.grid.length / surface.width };
		const issue = roofClearance(floor, own ? [roofHost.pad] : installed.hosts.map(host => host.pad), size);
		if (issue) return { issue };
		const grid = resizeProgram(surface.grid, from, size);
		if (typeof grid === 'number') {
			const clipped = grid % from.width >= size.width || Math.floor(grid / from.width) >= size.height;
			const kind = surface.grid[grid]?.kind;
			const label = kind === 'read' ? (installed.table ? 'SQL' : 'Call')
				: kind === 'turn' ? 'Belt' : kind ? kind[0].toUpperCase() + kind.slice(1) : 'Module';
			return { issue: label + ' at socket ' + (grid + 1) + (clipped ? ' would be cut off.' : ' needs an outer edge.'), index: grid };
		}
		return { grid };
	}
	function resizeRoof(size: RoofSize, commit: boolean) {
		const result = planRoof(size);
		if (commit && result.grid && play.build && roofHost) {
			const { build } = resizePlatform(play.build, play.build.buildings[roofHost.pad].id, size);
			if (build !== play.build) rebuild(play.pins, layout, build);
			return result;
		}
		if (commit && result.grid && receipt.program) {
			const { offset, table, options } = receipt.program;
			const pins = [...play.pins.slice(0, offset), ...programPins(result.grid, table?.query, options)];
			restart(pins, layout, size);
		}
		return result;
	}
	function refitSavedRoof() {
		const installed = play.receipt.program;
		if (!installed || !roofRepair || play.build) return;
		const initial = { width: installed.width, height: installed.grid.length / installed.width };
		const hosts = installed.hosts.map(host => host.pad);
		const { programs, size, blocked } = upgradePrograms({ roof: installed.grid }, initial,
			candidate => !roofClearance(floor, hosts, candidate));
		if (blocked.length || !programs.roof) return;
		const pins = [...play.pins.slice(0, installed.offset),
			...programPins(programs.roof, installed.table?.query, installed.options)];
		const next = new Playback(shift, pins, size, play.build && withSites(play.build, layout));
		install(next, 0, layout);
		if (campaign) saveBuild();
	}
	function alignRoof(deck: HTMLCanvasElement, pitch: number) {
		roofCanvas = deck;
		roofPitch = pitch;
	}
	const sharedRack = $derived(sizing && receipt.fitted?.some(s => s.fixedPods));
	const shifts = $derived(campaign);
	const chapters = $derived(shift.level ? shifts.findLast((s) => s.rank === shift.rank)?.level : undefined);
	let running = $state(false),
		time = $state(0),
		speed = $state(1),
		at = $state(-1);
	let linkSlot = $state(-1);
	let details = $state(false);
	let info = $state(false);
	const building = $derived(!!campaign && (!!card.palette || card.sockets.some((s) => s.jack !== undefined)));
	// A campaign build floor is an open canvas. The stage fills the screen
	// and the player pans across a board larger than the view.
	const openFloor = $derived(building && !card.site);
	let pan = $state({ x: 0, y: 0 });
	let roofCell = $state(-1);
	let framed = '';
	function viewWidth() {
		return openFloor || card.site ? field.closest('main')!.clientWidth : field.clientWidth;
	}
	function panTo(x: number, y: number) {
		const stage = field?.parentElement;
		if (!stage) return;
		pan = {
			x: Math.round(Math.min(0, Math.max(stage.clientWidth - floor.b.w * floor.unit, x))),
			y: Math.round(Math.min(0, Math.max(stage.clientHeight - floor.b.h * floor.unit, y))),
		};
	}
	function panFloor(e: PointerEvent) {
		if (!openFloor || e.button !== 0 || !(e.target instanceof HTMLCanvasElement) || e.target.parentElement !== field) return;
		// A press on a building's deck pulls a cable out of it, and a tap opens it.
		const under = padAt(e, { field, camera: floor.camera, bases: standing }, canPull);
		if (under >= 0 && startPull(e, under, () => openMachine(under, false))) return;
		const start = { x: e.clientX, y: e.clientY, pan };
		let moved = false;
		const stage = e.currentTarget as HTMLElement;
		function move(m: PointerEvent) {
			const dx = m.clientX - start.x, dy = m.clientY - start.y;
			if (!moved && Math.hypot(dx, dy) < 5) return;
			if (!moved) stage.setPointerCapture(e.pointerId);
			moved = true;
			panTo(start.pan.x + dx, start.pan.y + dy);
		}
		function up() {
			stage.removeEventListener('pointermove', move);
			stage.removeEventListener('pointerup', up);
			stage.removeEventListener('pointercancel', up);
			if (!moved) return;
			// The drag ends with a click on the canvas. Don't place or select there.
			stage.addEventListener('click', (c) => { c.preventDefault(); c.stopPropagation(); }, { capture: true, once: true });
		}
		stage.addEventListener('pointermove', move);
		stage.addEventListener('pointerup', up);
		stage.addEventListener('pointercancel', up);
	}
	// An open floor paints its deck on the field canvas, which pans with
	// the buildings. The sky's surface canvas stays empty.
	$effect(() => {
		if (openFloor && deckSurface) deckSurface.width = 0;
	});
	function scroll(e: WheelEvent) {
		if (!openFloor || e.ctrlKey) return;
		e.preventDefault();
		panTo(pan.x - e.deltaX, pan.y - e.deltaY);
	}
	// Lessons can start with no source on the deck. A disconnected dock
	// can lose a pallet, but nothing can leave a dock that is not built.
	const missingDock = $derived(!!lesson && card.pads.some(p => p.kind === 'client') &&
		!card.pads.some((p, i) => p.kind === 'client' && layout[i]));
	const movable = $derived(inventory(card));
	const attached = $derived(new Set(play.wires.flat()));
	const platformPads = $derived(new Set([
		...(receipt.installedPrograms ?? []).map(h => h.pad),
		...(receipt.program?.hosts ?? []).map(h => h.pad),
	]));
	function outage(i: number) {
		// Playback mutates station observations in place on every seek.
		void time;
		const phase = minimum && reservationAt(i)?.phase;
		if (phase) return phase === 'offline' || phase === 'unavailable';
		return !!play.stations[i].loss;
	}
	const direct = $derived(!!campaign && !!card.controls && !details);
	// With two outer capacity dials, a 90 px tool strip fits between
	// them. Reserve the full row when a lot, switch or central pad needs it.
	const pairedDials = $derived.by(() => {
		if (!building || !direct || !floor.b.compact || card.site || layout.some(x => !x)) return false;
		const pads = receipt.fitted?.flatMap((f, i) => f.installedSlots === undefined ? [] : [floor.positions[i]]);
		if (!pads || pads.length !== 2 || !pads[0] || !pads[1] || pads[0].y !== pads[1].y) return false;
		const middle = floor.b.w / 2;
		return floor.positions.every(p => p.y <= pads[0].y)
			&& pads.every(p => Math.abs(p.x - middle) * floor.unit >= 84);
	});
	const wiring = $derived(tool === 'fiber');
	const fittings = $derived(switchSites(play, layout, floor.positions, floor.camera));
	const bundling = $derived(tool === 'switch' || tool === 'fabric');
	const branches = $derived(fittings.choices.filter(s => s.fabric === (tool === 'fabric')));
	const ghosts = $derived(bundling ? branches.filter(s => s.owner === linkSlot) : undefined);
	const switchable = $derived(new Set(branches.map(s => s.owner)));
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
			if (owners && s.ownerControl !== undefined) return false;
			if (readers && !readers.active.has(j)) return false;
			return !campaign || (!s.local && (s.jack === undefined || (s.dial && play.pins[j] > 0)));
		})));
	const ports = $derived(
		operable.map((indices) => {
			// A stamp row already owns the controller. Hiding a dormant
			// scale limit mustn't create a second Base Pods dial on top.
			const dials = indices.filter((j) => {
				const s = card.sockets[j];
				return s.dial && !(readers && (s.podGauge || readers.controls.some(c => c.index === j)));
			});
			return dials.length === 1 ? dials : [];
		}),
	);

	let selected = $state(-1),
		slot = $state(-1),
		hover = $state(-1),
		hint = $state(''),
		reduced = $state(false);
	const fiberSlot = (a: number, b: number) => wireSlot(card, a, b, receipt.fitted);
	let pull = $state<CablePull>();
	// The building a cable is being pulled from.
	const source = $derived(pull ? pull.from : -1);
	const candidate = $derived.by((): [number, number] | undefined => {
		const start = pull ? pull.from : wiring ? linkSlot : source;
		const end = pull ? pull.to : hover;
		if (start < 0 || end < 0 || fiberSlot(start, end) < 0 || !layout[start] || !layout[end]) return;
		return [Math.min(start, end), Math.max(start, end)];
	});
	// Press on a building and pull a cable out of it, with or without Fiber armed.
	const canPull = (i: number) => !running && !bundling && (tool === undefined || wiring) && hasJack(card, receipt.fitted, i, layout);
	const standing = $derived(floor.bases.map((b, k) => layout[k] ? b : undefined));
	function startPull(e: PointerEvent, i: number, tap?: () => void) {
		if (!canPull(i)) return false;
		pullCable(e, i, {
			field, camera: floor.camera, bases: standing, tap,
			accepts: k => !!layout[k] && fiberSlot(i, k) >= 0,
			update: next => { pull = next; },
			release: (a, b) => {
				if (b < 0) {
					if (wiring) linkSlot = -1;
					return;
				}
				const index = fiberSlot(a, b);
				playCue(wired(card, play.pins, index) ? 'unplug' : 'connect');
				connect(a, b);
			},
		});
		return true;
	}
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
	const previousShift = $derived(shifts[shifts.indexOf(shift) - 1]);
	const reusable = $derived.by(() => {
		if (previousShift?.card.id !== card.id || previousShift.card.sockets.length !== shift.card.sockets.length)
			return;
		if (shift.card.sockets.every((s, i) => s === previousShift.card.sockets[i]))
			return memory.get(previousShift.key);
	});
	const next = $derived(shifts[shifts.indexOf(shift) + 1]);
	const cleared = $derived(campaign.filter((s) => completed.includes(s.key)).length ?? 0);
	const unfinished = $derived(campaign.find((s) => !completed.includes(s.key)));
	const nextLabel = $derived(next && next.rank !== shift.rank ? next.rank : next?.card.id === card.id ? 'goal' : 'scenario');

	let forecast = $state(0);
	let fleetPanel = $state<FleetPanel>();
	let fleetPane = $state<HTMLElement>();
	let fleetSource: HTMLElement | undefined;
	let pinnedForecast = false;
	let previousCalendar = $state.raw<CalendarReplay>();
	let watchUntil = $state(0);
	let rowFocus = $state.raw<RowWindow>();
	const followRows: FollowRows = (trip, item) => {
		const contact = rowWindow(trip, item);
		if (!contact) return;
		clearTool();
		seek(contact.from);
		rowFocus = contact;
		if (goalJump?.offsetHeight) void tick().then(revealFloor);
		if (contact.from >= contact.until) return;
		watchUntil = contact.until;
		running = true;
	};
	let watchRead = $state.raw<OwnerWindow>();
	let missingRead = $state.raw<OwnerWindow>();
	let kitFocus = $state.raw<AssemblyWindow>();
	// Keep the short broker crossings and the projector's measured frames.
	// A long watch accelerates the whole recorded timeline proportionally.
	const replayRate = $derived(kitFocus && watchUntil && play.assembly?.films
		? Math.max(1, (play.pace.screenAt(kitFocus.until) - play.pace.screenAt(kitFocus.from)) / 5200) : 1);
	let readerFocus = $state.raw<ReadWindow>();
	// One clock, one active delivery. Remember the inactive selection so
	// checking a second queue doesn't lose the order under investigation.
	let lastRead = $state.raw<ReadWindow['visit']>();
	let lastKit = $state.raw<AssemblyWindow['kit']>();
	let dispatchFocus = $state.raw<DispatchWindow>();
	const machineStops = $derived(selected >= 0 && dispatchFocus?.dispatch.stops.filter(s => s.pad === selected));
	function followWindow(window: AssemblyWindow | ReadWindow | DispatchWindow, target?: number) {
		clearTool();
		// Only one customer owns the replay clock and the receiving tray.
		if (!('kit' in window) && play.assembly) {
			if (kitFocus) lastKit = kitFocus.kit;
			kitFocus = undefined;
			play.assembly.pinned = undefined;
		}
		if (!('visit' in window) && play.reads) {
			if (readerFocus) lastRead = readerFocus.visit;
			readerFocus = undefined;
			play.reads.pinned = undefined;
		}
		if ('dispatch' in window) {
			if (!play.dispatch) return;
			missingDispatch = undefined;
			play.dispatch.pinned = window.dispatch;
			dispatchLane = play.dispatch.lane(window.dispatch);
			dispatchFocus = window;
		} else if ('kit' in window) {
			if (!play.assembly) return;
			play.assembly.pinned = window.kit;
			kitFocus = window;
		} else {
			if (!play.reads) return;
			play.reads.pinned = window.visit;
			readerFocus = window;
		}
		const replay = window.until > window.from;
		seek(window.from, replay ? undefined : window.index, false, true);
		if (replay) {
			watchUntil = window.until;
			running = true;
			if ('dispatch' in window) {
				const pad = window.dispatch.stops.find(stop => stop.contact !== 'send')?.pad ?? window.dispatch.stops[0].pad;
				if (pad !== undefined) void tick().then(() => visit(pad, true));
			} else if (projector !== undefined) {
				const pad = target ?? ('visit' in window ? window.visit.pad ?? projector : window.kit.attempts[0]?.pad) ?? pressLine?.broker;
				if (pad !== undefined) void tick().then(() => visit(pad));
			} else if (pressLine || readers) void tick().then(() => field.scrollIntoView({ block: 'nearest' }));
			else if (goalJump?.offsetHeight) void tick().then(revealFloor);
		}
	}
	function clearRead() {
		watchRead = missingRead = undefined;
		play.migration?.pin();
		// Closing a comparison at Finish must not select it again.
		seek(time, undefined, false, true);
	}
	function followRead(contact?: OwnerWindow) {
		if (!contact || !play.migration) return;
		clearTool();
		watchRead = contact;
		missingRead = undefined;
		play.migration.pin(contact);
		seek(contact.from, undefined, false, true);
		watchUntil = contact.until;
		running = true;
		revealShelves();
	}
	const watchingHours = $derived(!!watchUntil && !!play.fleet);
	// A refusal on the first tick has no lead-in. Inspect the precise
	// event, including its journal position within a simultaneous burst.
	function pinTrip(focus?: UplinkFocus) {
		uplinkFocus = focus;
		if (!play.uplink) return;
		play.uplink.missing = !!focus?.missing;
		play.uplink.pinned = focus?.missing ? undefined : focus?.ticket;
	}
	const inspectTrip: InspectTrip = (ticket, instant, back) => {
		clearTool();
		pinTrip({ ticket, back });
		const index = instant >= ticket.result.at ? ticket.index
			: instant === ticket.request.at ? receipt.marks.indexOf(ticket.input) : undefined;
		seek(instant, index, false, true);
	};
	function followTrip(ticket: UplinkTrip, from = ticket.request.at) {
		if (!play.uplink) return;
		const back = ticket === uplinkFocus?.ticket ? uplinkFocus.back : undefined;
		if (from >= ticket.result.at) return inspectTrip(ticket, ticket.result.at, back);
		clearTool();
		pinTrip({ ticket, back });
		seek(from, undefined, false, true);
		watchUntil = ticket.result.at;
		running = true;
	}
	function watchContact() {
		const contact = play.replayContact;
		if (!contact) return;
		if ('dispatch' in contact || 'kit' in contact || 'visit' in contact) return followWindow(contact);
		if (play.migration && 'index' in contact) return followRead(contact);
		clearTool();
		const trip = play.uplink?.owner(receipt.marks[play.problem]);
		if (trip) {
			if (!integrated && 'roof' in contact && contact.roof !== undefined) viewFloor(contact.roof);
			return followTrip(trip, contact.from);
		}
		if (play.production) play.production.following = play.production.owner(receipt.marks[play.problem]);
		if ('service' in contact && contact.service) {
			viewFloor(-1);
			if (play.pair) revealSites();
		}
		seek(contact.from);
		if (play.pair) play.pair.following = play.pair.owner(receipt.marks[play.problem]);
		watchUntil = contact.until;
		running = true;
	}
	const track = $derived(play.fleet?.tracks[forecast]);
	const outageAt = $derived(track?.log.shifts.find(s => s.offline > 0)?.at);
	const peak = $derived(receipt.calendar ? waveStart(receipt.calendar.season.peak) : 0);
	const shiftIndex = $derived(track ? sampleIndex(track.log, time) : -1);
	const fleetHour = $derived(track?.log.shifts[shiftIndex]);
	const nextChange = $derived(track?.log.shifts[shiftIndex + 1]?.at);
	const hourly = $derived(track && time >= hour ? running ? track.reply : track.inspect(time) : undefined);
	const fleetClose = $derived(closedHour(time));
	const fleetChange = $derived(receipt.calendar && compareFleet(receipt.calendar, forecast, fleetClose, previousCalendar));
	const fleetPad = $derived(track?.schedules.findIndex(s => s && s.kind === fleetPanel) ?? -1);
	function openFleet(kind: FleetPanel, source?: HTMLElement) {
		if (running) seekFloor(clock.playhead);
		fleetSource = source ?? (document.activeElement instanceof HTMLElement ? document.activeElement : undefined);
		fleetPanel = kind;
		void tick().then(() => {
			if (!fleetPane) return;
			fleetPane.focus({ preventScroll: true });
			fleetPane.scrollIntoView({ block: fleetPane.offsetHeight > (fleetPane.parentElement?.clientHeight ?? 0) ? 'start' : 'nearest' });
		});
	}
	// A changed forecast or a new bill can add a line after the inspector
	// opens. Keep the last control above the transport when it still fits.
	$effect(() => {
		const pane = fleetPane;
		const main = pane?.parentElement;
		if (!pane || !main) return;
		const observer = new ResizeObserver(() => {
			const box = pane.getBoundingClientRect();
			const view = main.getBoundingClientRect();
			if (box.top < view.bottom && box.height <= view.height && box.bottom > view.bottom)
				pane.scrollIntoView({ block: 'end' });
		});
		observer.observe(pane);
		return () => observer.disconnect();
	});
	function closeFleet() {
		fleetPanel = undefined;
		const source = fleetSource;
		fleetSource = undefined;
		void tick().then(() => {
			if (end && brief) {
				(brief.querySelector<HTMLElement>('.advance') ?? brief.querySelector<HTMLElement>('.target'))?.focus({ preventScroll: true });
				brief.parentElement?.scrollIntoView({ block: 'start' });
				return;
			}
			if (!source?.isConnected) return;
			source.focus({ preventScroll: true });
			source.scrollIntoView({ block: 'nearest' });
		});
	}
	function selectForecast(index: number) {
		pinnedForecast = true;
		forecast = index;
		seek(time);
	}
	function watchScale(from: number, until: number) {
		if (running || watchUntil) return toggle();
		seek(Math.max(0, from));
		watchUntil = Math.min(until, receipt.duration);
		toggle();
		revealArray();
	}
	function revealArray() {
		if (!receipt.scale) return;
		void tick().then(() => {
			const yard = field?.querySelector('.yard');
			if (!yard) return;
			const rect = yard.getBoundingClientRect();
			if (rect.top < 0 || rect.bottom > innerHeight - 62)
				yard.scrollIntoView({ block: 'center' });
		});
	}
	function watchPeak() {
		watchWindow(peak);
	}
	function watchWindow(start: number) {
		if (!track || !play.fleet) return;
		play.fleet.detailed = true;
		seek(start);
		const limit = Math.min(receipt.duration, start + 12 * hour);
		const recovery = track.log.shifts.find(s => s.at > start && s.served >= s.wanted);
		watchUntil = Math.min(limit, Math.max(start + 3 * hour, fleetHour && fleetHour.served >= fleetHour.wanted ? start : recovery?.at ?? limit));
		running = true;
	}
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
			return { text: 'Resume', target: '.transport .play' };
		const tip = lesson.guide({
			pins: play.pins,
			aiming,
			lead: linkSlot,
			tool, layout, deckOpen,
			slot,
			selected,
			cell: deckOpen ? roofCell : -1,
			ran: benchmark === receipt,
			attempted: !!benchmark,
			receipt, inspectedTable: inspectedTableFor === shift.key,
			build: play.build, platformOpen: !!openPlatform, moduleArm: moduleArm?.id,
		});
		if (selected >= 0 && !tip.fitting) {
			if (fixedApplication(selected)) return;
			return { text: 'Close the parts tray to see the next move.', target: '.fitter .close' };
		}
		return tip;
	});
	const control = $derived(campaign ? card.controls?.[slot] : undefined);
	function mounted(j: number) {
		const port = card.controls?.[j];
		if (campaign && port?.kind === 'filter') {
			const mask = port.masks[play.pins[j]];
			const enabled = port.keys.filter((k) => mask & k.bit);
			if (enabled.some(k => k.size === undefined)) return enabled.map(k => k.name).join(' + ') || 'None';
			return enabled.length ? enabled.map((k) => k.size).join(' + ') + ' crews' : 'None';
		}
		return card.sockets[j].options[play.pins[j]];
	}
	const dispatches = $derived(receipt.fitted?.[selected]?.dispatches);
	function fixedApplication(i: number) {
		// A Pod template records placement and readiness here. Treating
		// those events as application calls puts the scheduler on the data path.
		const station = receipt.fitted?.[i];
		return !!card.pads[i] && modulePlatform(card.pads[i]) && !station?.offline && !station?.controller &&
			!(projector !== undefined && station?.host) &&
			!receipt.program?.hosts.some(host => host.pad === i) && !play.fleet && !platformPads.has(i);
	}
	const operations = $derived(fixedApplication(selected) ? play.applicationSteps(selected) : undefined);
	// Open parts beside the nearest edge so the selected machine stays visible.
	const above = $derived(
		floor.b.compact && selected >= 0 && floor.positions[selected]?.y < floor.b.h * 0.46,
	);
	const compared = $derived(comparison(receipt, previous));
	const check = $derived(compared.check);
	const prior = $derived(compared.before);
	const replies = $derived(receipt.stops ?? play.boxes);
	// More than one held order can be reported at the exact closing time.
	// An explicit step at that time must take precedence over the summary.
	let stepped = $state(false);
	let streamKey = $state<number>();
	let onReceiver = $state.raw<StreamTicket>();
	const followed = $derived(play.streams?.get(streamKey));
	// Inspect the same request as the numbered dock. Until the last
	// token arrives, its journal is the evidence the crew actually has.
	const streamVisit = $derived(followed ?? (!end && time > 0 ? onReceiver : undefined));
	const streamDone = $derived(streamVisit?.delivery && time >= streamVisit.delivery.at ? streamVisit.delivery : undefined);
	const tokens = $derived(onReceiver?.stream?.receivedAt(time) ?? 0);
	function trackStream(direction?: -1 | 1) {
		if (!play.streams || !onReceiver) return;
		const target = direction ? play.streams.adjacent(onReceiver.key, direction) : onReceiver;
		const release = !direction && !!followed;
		streamKey = release ? undefined : target.key;
		collapsed = false;
		if (release) seek(time);
		else if (end && direction) visitStream(time);
		else if (end) seek(target.first?.at ?? target.queue?.at ?? target.request.at);
		else seek(direction ? Math.max(time, target.request.at) : time);
	}
	function visitStream(at: number) { seek(at, undefined, true); }
	let followingJob = $state.raw<JobTrack>();
	let jobNote = $state.raw<Mark>();
	let dockNumber = $state<number>();
	const jobStep = $derived(followingJob?.at(time, stepped ? stamp : jobNote));
	const jobCharge = $derived(followingJob?.charge(time, jobStep?.work));
	const retry = $derived(followingJob?.backoff(time));
	const observed = $derived(crewStatus(jobStep));
	const focusedJob = $derived(play.focusJob(time, stepped ? at : -1, followingJob));
	const focusedStep = $derived(focusedJob?.at(time, stepped ? stamp : jobNote));
	function rewindJob(mark: Mark, when = mark.at) {
		seek(when);
		jobNote = mark;
	}
	function trackJob() {
		if (running || followingJob) seek(running ? clock.playhead : time);
		watchUntil = 0;
		followingJob = followingJob ? undefined : play.jobOnDock;
		collapsed = false;
	}
	function watchJob() {
		const route = play.jobRoute;
		if (running || watchUntil) return toggle();
		if (!route) return;
		clearTool();
		seek(route.from);
		if (route.until <= route.from) return;
		watchUntil = Math.min(receipt.duration, route.until);
		running = true;
	}
	let tracingAddress = $state(false);
	const addressVisit = $derived.by(() => {
		void stepped;
		void at;
		if (end && !stepped) {
			const incident = play.passed && prior?.focus !== undefined ? previous?.marks[prior.focus]?.lookup : undefined;
			return play.addresses?.matching(incident) ?? play.addresses?.example;
		}
		return play.addresses?.visit(time);
	});
	function watchAddress(visit: AddressVisit) {
		if (!play.addresses) return;
		clearTool();
		const window = play.addresses.watch(visit);
		seek(window.from);
		tracingAddress = true;
		collapsed = false;
		if (innerWidth > innerHeight && innerHeight <= 520)
			void tick().then(() => field.closest('main')?.scrollTo(0, 0));
		if (window.from >= window.until) return;
		watchUntil = Math.min(window.until, receipt.duration);
		running = true;
	}
	function trackAddress() {
		if (end && addressVisit) return watchAddress(addressVisit);
		if (running) seek(clock.playhead);
		watchUntil = 0;
		tracingAddress = !tracingAddress;
		collapsed = false;
	}
	const bill = $derived(end && !stepped && !play.passed ? check.bill : undefined);
	const trip = $derived.by(() => {
		// Several refusals can share the same instant.
		void time;
		void at;
		void stepped;
		void uplinkFocus;
		return play.uplink?.current;
	});
	const tripNote = $derived.by(() => {
		void stepped;
		void at;
		if (uplinkFocus?.missing) return 'Offer missing from this run';
		return trip && play.uplink?.note(time);
	});
	const missedTrip = $derived(play.uplink?.owner(receipt.marks[play.problem]));
	const soloReads = $derived(!!play.reads && !play.reads.mixed);
	const readTrip = $derived(readerFocus && play.reads
		? 'Read ' + (readerFocus.visit.index + 1) + ' · ' + play.reads.describe(readerFocus.visit, time) : undefined);
	const dispatchNote = $derived.by(() => {
		const ticket = dispatchFocus?.dispatch;
		if (!ticket) return;
		const stop = ticket.stops.findLast(s => s.at <= time);
		if (stop) return ticket.label + ' · ' + stop.text;
	});
	const stableVisit = $derived(!!play.dispatch || soloReads || !!play.uplink || !!play.production || !!play.pair || !!play.migration || !!play.assembly || (deckOpen && !!receipt.program?.options?.cache));
	const kitNote = $derived.by(() => {
		void kitFocus;
		void readerFocus;
		void at;
		return play.assembly?.note(time);
	});
	const readNote = $derived.by(() => {
		void watchRead;
		void missingRead;
		void at;
		return play.migration?.note(time);
	});
	const pinnedRead = $derived(missingRead ? missingRead.row.key + ('snapshot' in missingRead.row ? ' · no matching transfer' : ' · no matching read')
		: watchRead && (play.migration?.summary(watchRead, time) ?? watchRead.row.key + ' · starts at ' + watchRead.from + ' ms'));
	const pairNote = $derived(deckOpen ? play.pair?.promise(time) : play.pair?.note(time));
	const productionNote = $derived(play.production?.note(time));
	const productionJob = $derived(productionNote ? play.production?.current : undefined);
	const showTrace = $derived(details || !!uplinkFocus || !!rowFocus || (!running && (time > 0 || stepped || end || benchmark === receipt)));
	const watched = $derived(following >= 0 && !end && !deckOpen
		? receipt.fitted?.[following]?.batches?.at(time) : undefined);
	const iconControls = new MediaQuery('(min-width: 960px) and (pointer: fine)');
	const compact = $derived(!!campaign && !magnify && !!card.cargo);
	// On a very small grid the rental button to the right of the spare
	// can run into the volume plate. Keep a full tap target for each.
	// Reserve the clearance of the physical controller's three handles.
	// The scale cap can appear without shifting the deck during a drag.
	const controllerLabel = 68;
	const controllerBottom = $derived(readers?.controls.length
		? Math.round((floor.positions[readers.controller].y + 37) * floor.unit) + controllerLabel + 51
		: 0);
	// Keep a complete tap target clear of the order strip. Reserve it
	// even while the tool overlay hides the individual switches.
	const workerBottom = $derived(projector === undefined ? 0 : Math.max(...floor.positions.map((p, i) => {
		if (panels[i] || operable[i].length !== 1) return 0;
		const label = receipt.fitted?.[i]?.host ? 60 : 37;
		return Math.round((p.y + label) * floor.unit) + 26 + 44 + 4;
	})));
	// A batch counter has two meter rows above its switch. Reserve the
	// whole contact even on a short deck or when preparing a fiber edit.
	const dispatchBottom = $derived(!dispatchKnobs ? 0 : Math.max(...floor.positions.map((p, i) =>
		dispatchKnobs?.[i] ? Math.round((p.y + 37) * floor.unit) + (receipt.fitted?.[i]?.batches ? 60 : 26) + 48 : 0)));
	const rentTop = $derived.by(() => {
		if (!receipt.disks) return 0;
		const spare = card.sockets.find(s => s.leaseClock);
		const volume = floor.positions[card.pads.findIndex(p => p.type === 'volume-bay')];
		const rack = spare && floor.positions[spare.pad];
		if (!rack || !volume) return 0;
		return Math.max(Math.round((rack.y + 30) * floor.unit), Math.round((volume.y + 20) * floor.unit) + 48);
	});
	const twoRows = $derived(!!campaign && !card.site && card.cargo === 'order' && card.pads.length >= 5);
	const showingResult = $derived(!play.fleet && end && !stepped && !followed && !kitFocus && !readerFocus && !dispatchFocus && !uplinkFocus && !pinnedRead && play.resultBox >= 0);
	const incident = $derived(receipt.marks[play.problem]);
	// A saved result can point back to a refusal that caused its delay.
	// Start at that physical stop and keep the same job through recovery.
	const replayIssue = $derived.by(() => {
		// A later empty pickup can be traced to a refused save. Match
		// the actual transfer, even if many reach the same rack at once.
		const visit = receipt.disks?.visits.find(v => v.outcome === incident);
		const refused = visit?.priorRefusal ?? visit;
		if (refused?.id !== undefined && refused.causeAt !== undefined) {
			const index = receipt.marks.findIndex(m => m.deliveryId === refused.id &&
				m.at === refused.causeAt && m.loss?.kind === 'refused');
			if (index >= 0) return index;
		}
		const input = incident?.input;
		if (input?.at !== undefined && input.at < incident.at) {
			const cause = play.jobs?.owner(incident)?.at(input.at)?.event;
			if (cause?.kind === 'stop' && cause.at === input.at && cause.mark) {
				const index = receipt.marks.indexOf(cause.mark);
				if (index >= 0) return index;
			}
		}
		return play.problem;
	});
	// Browsing a successful receipt or scrubbing away from a failed read
	// must leave a route back to the exact delivery the lesson is comparing.
	const returnToMiss = $derived(
		!!lesson && benchmark === receipt && !running && !play.passed && !!incident?.input && !inspected,
	);
	// A traced delivery keeps its own evidence, even when several replies share a timestamp.
	const fault = $derived(
		campaign && !running && !pinnedRead && !uplinkFocus
			? stepped && stamp && (missed(stamp) || (benchmark === receipt && !play.passed && at === play.problem))
				? stamp
				: end && !stepped && !play.passed && !kitFocus && !readerFocus && !dispatchFocus
					? incident
					: undefined
			: undefined,
	);
	// A bill, queue or outage has a journal entry of its own. The previous
	// package may belong to another customer, or even another forecast.
	const jobVisit = $derived(stepped && stamp?.inFlight && time < receipt.duration ? stamp : undefined);
	const logEntry = $derived.by(() => {
		if (streamVisit) return streamDone ? undefined : streamVisit.label;
		if (track && hourly) return;
		if (!campaign || running || jobVisit || readerFocus || dispatchFocus || uplinkFocus) return;
		const entry = fault ?? (stepped ? stamp : undefined);
		if (recipe && entry?.op === 'wait') return entry.text;
		return card.cargo === 'order' && !entry?.order ? entry?.text : undefined;
	});
	const selectedMark = $derived(uplinkFocus && trip && time >= trip.result.at && (time > 0 || stepped) ? trip.index : showingResult ? play.resultBox : logEntry && !streamVisit && !stepped ? play.problem : at);
	const fleetBill = (m: Mark) => m.stage === 'Ledger' && m.op === 'work' && !m.order;
	const stationName = (m: Mark) => (fleetBill(m) ? 'Fleet' : card.pads[m.pad].name);
	const pickedOrder = $derived(!running && stepped && stamp?.order && stamp.at === time);
	const pending = $derived.by(() => {
		if (uplinkFocus) {
			void time;
			void stepped;
			return play.pendingOrder;
		}
		if (rowFocus && time < (rowFocus.trip.result?.at ?? Infinity)) return rowFocus.trip.input;
		void kitFocus;
		void readerFocus;
		void dispatchFocus;
		void watchRead;
		void missingRead;
		return !track && !streamVisit && time < receipt.duration && !pickedOrder ? play.pendingOrder : undefined;
	});
	const diskNote = $derived(pending && receipt.disks?.note(time, pending));
	const displayed = $derived.by(() => {
		if (streamVisit) return streamDone ? receipt.marks.indexOf(streamDone) : undefined;
		if (pending) return;
		if (uplinkFocus) return trip && (time > 0 || stepped) && time >= trip.result.at ? trip.index : undefined;
		if (showingResult) return play.resultBox;
		if (pickedOrder) return at;
		if (trip) return trip.index;
		if (play.production && productionNote) return play.production.resultIndex;
		if (play.assembly) {
			void time;
			void at;
			void kitFocus;
			if (play.assembly.inspecting) return play.assembly.resultIndex;
		}
		if (play.migration) {
			void time;
			void at;
			void watchRead;
			void missingRead;
			return play.migration.resultIndex;
		}
		if (play.pair) {
			void time;
			return play.pair.resultIndex;
		}
		return replies.findLast((i) => i <= at);
	});
	const delivery = $derived(dispatchFocus && time >= dispatchFocus.from ? play.dispatch?.reply : readerFocus
		? time >= readerFocus.until && play.reads?.selected && play.reads.selected.at <= time ? play.reads.selected : undefined
		: track ? hourly : displayed === undefined ? undefined : receipt.marks[displayed]);
	// The grade refers to an earlier reply. The shelves at the finish may
	// have caught up already. Rewind before showing their live revisions.
	const postgres = $derived(postgresPads(card.pads));
	const replicated = $derived(play.stations.some(s => s.hasOutbox));
	const trackedKey = $derived(receipt.ownership?.live && receipt.ownership.probe?.stockKey);
	const shelfRow = $derived.by(() => {
		void time;
		void missingRead;
		const row = watchRead?.row;
		if (row && 'position' in row) return row;
		return play.migration?.sample ?? receipt.ownership?.probe;
	});
	const ownerFocus = $derived(owners && { drag: ownerDrag, key: shelfRow?.key });
	const recordKey = $derived(!running && time > 0 && !showingResult
		? replicated ? (pending ?? delivery)?.key : trackedKey
		: undefined);
	const readback = $derived(fault ?? (!running && !end ? delivery : undefined));
	// Scrubbing to a failed handoff shows the same evidence as stepping
	// to its receipt. Keep the verdict hidden until the event occurs.
	const deliveryMiss = $derived(!end && delivery && delivery.at <= time && missed(delivery));
	const showingOrder = $derived(!delivery || saved);
	const input = $derived(inside ? delivery?.input : undefined);
	const request = $derived(showingOrder
		? productionJob?.trace.submission ?? (pending ?? delivery ?? play.preview)?.request
		: undefined);
	const requestLabel = $derived(request && (request.rendition
		? play.production?.label(request) ?? 'Job #' + request.address
		: keyedTable || receipt.program?.table || roofHost?.traces[0]?.records || roofHost?.traces[0]?.cache
		? request.operation + ' · ' + request.address
		: request.operation + ' · ' + request.object + ' ' + request.address));
	// A full buffer rejected the incoming pallet before a reply could exist.
	const dropped = $derived(delivery?.bufferFull ? delivery.request : undefined);
	const film = $derived(delivery?.product === 'rendered' ? 'Film #' + delivery.key : undefined);
	const stage = $derived.by(() => {
		if (dropped) return 'Dropped';
		if (film || delivery?.stage) return film ?? delivery?.stage;
		if (delivery?.routeFault?.kind === 'reply') return 'Reply blocked';
		if (delivery?.request?.object === 'Package' && !delivery.contents && card.pads[delivery.pad]?.kind === 'client') {
			if (delivery.routeFault?.kind === 'echo')
				return delivery.request.operation === 'Read' ? 'Empty reply' : 'No receipt';
			if (delivery.request.operation === 'Read' && delivery.order?.actual.length) {
				if (delivery.stale?.length) return delivery.order.wells.some(w => w.actual && w.wanted && w.actual.revision > w.wanted.revision)
					? 'Wrong edition' : 'Stale copy';
				if (delivery.op === 'reply') return 'Copy';
			}
		}
		return delivery?.op === 'drop' ? 'Dropped' : undefined;
	});
	// Keep the customer's round trip distinct from the duration of the run.
	const replyLabel = $derived(stage === 'Result' && delivery?.request?.operation === 'Read'
		? delivery.request.address.length <= 8 ? 'Read ' + delivery.request.address : 'Read'
		: stage ?? 'Delivery');
	const inspectedStage = $derived(input?.at === undefined ? stage : input.label);
	const order = $derived(input?.order ?? request?.order ?? dropped?.order ?? (delivery ?? play.preview)?.order);
	const pageCount = $derived(request?.rendition ? 1 : Math.max(1, Math.ceil((order?.wells.length ?? 0) / 6)));
	const orderPage = $derived(Math.min(pageCount - 1, sheet));
	const lookupStamps = $derived(
		delivery?.stage === 'Incoming' &&
			delivery.request?.operation === 'Read' &&
			delivery.order === delivery.request.order &&
			!!delivery.order.actual.length,
	);
	const items = $derived(
		play.production?.renditionAt(time, showingOrder, !!input)?.caption ??
		(film && !showingOrder && !input ? 'Rendered film #' + delivery?.key :
		order?.wells
			.slice(orderPage * 6, orderPage * 6 + 6)
			.flatMap((w) => {
				if (w.reference) {
					const { part, key } = w.reference;
					return [(part === undefined ? 'Linked row ' : names[part] + ' tag ') + key];
				}
				const p = showingOrder ? w.wanted : w.actual;
				const pipe = pipeName(p?.cargo);
				const wantedPipe = pipeName(w.wanted?.cargo);
				if (pipe) return [!showingOrder && !w.fits && wantedPipe ? pipe + ' (need ' + wantedPipe.toLowerCase() + ')' : pipe];
				if (!p && wantedPipe) return ['Missing ' + wantedPipe.toLowerCase()];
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
			.join(' · ')),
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
							? jobVisit?.text ?? requestLabel
							: saved && delivery?.order
								? 'Requested parts'
								: lookupStamps && !input
									? 'Lookup stamps · ' + delivery?.text
									: (input?.text ?? delivery?.text),
	);
	// The compact journal intentionally skips most high-rate reads. Once
	// a socket is selected, both sets of arrows walk real dispatches.
	const thisRead = $derived(readerFocus?.visit.index);
	const earlier = $derived(thisRead !== undefined ? thisRead > 0 ? thisRead - 1 : undefined :
		replies.findLast((i) => (logEntry ? i < selectedMark : pending ? i <= at : i < (displayed ?? -1))),
	);
	const later = $derived(thisRead !== undefined ? play.reads?.visits[thisRead + 1]?.index
		: replies.find((i) => i > selectedMark));
	const result = $derived(end || (benchmark === receipt && !!fault && at === play.problem));
	const faultPad = $derived.by(() => {
		if (track) return;
		if (bill) return bill.pad;
		// Taking the next read and jumping straight to the same rejection
		// must point at the same equipment, even outside the sample journal.
		if (tracingAddress) {
			const failure = addressVisit?.route?.failure;
			return failure && time >= failure.at ? failure.pad : undefined;
		}
		if (!fault) return;
		if (fault.diagnosis) return fault.diagnosis.pad;
		if (fleetBill(fault)) return;
		if (fault.routeFault) return fault.routeFault.pad;
		// An inventory target can fail even when the reader got its row.
		if (receipt.ownership && card.pads[fault.pad]?.kind === 'client') return;
		// The dock received the complete receipt. The commit wait was upstream.
		if (play.pair && fault.op === 'reply' && fault.slip?.complete && fault.slip.late) return;
		return fault.pad;
	});
	function canWire(i: number) {
		if (bundling) return switchable.has(i);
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
			if (following === i || linkSlot === i || selected === i || source === i || bladePad === i) return 'selected';
			if (cue?.target === '[data-pad="' + i + '"]') return 'available';
			if (following < 0 && hover === i && (tool === undefined || canWire(i))) return 'hover';
			if (faultPad === i) return 'remove';
			if (followed && streamPad(followed, time) === i) return !followed.stream && followed.queue && time >= followed.queue.at ? 'remove' : 'selected';
			if (jobStep?.event.pad === i) return jobStep.event.failed ? 'remove' : 'selected';
			if (card.site && wiring && linkSlot >= 0 && canWire(i) && play.pins[fiberSlot(linkSlot, i)]) return 'remove';
			if (canWire(i) || (source >= 0 && fiberSlot(source, i) >= 0)) return 'available';
		});
	});
	const action = $derived(running ? 'Pause' : end ? 'Replay' : time ? 'Resume' : 'Run');
	const reset = $derived(shift.level ? 'Starter' : 'Reset');
	const chapter = $derived(
		(shift.level ? shift.rank + (campaign ? ' · ' : ' kits · ') + shift.level + '/' + chapters : shift.rank) +
			' · ' +
			shift.chapter,
	);
	const goals = $derived(
		shifts
			.filter((g) => g.card.id === card.id)
	);
	const resumeGoal = $derived.by(() => {
		const here = shifts.indexOf(shift);
		return goals.find((s) => !completed.includes(s.key))
			?? shifts.find((s, index) => index > here && !completed.includes(s.key))
			?? unfinished;
	});
	const groupGoals = $derived(compact && goals.length > 3);
	const inspecting = $derived(!running && !!stamp?.slip && !end);
	let brief = $state<HTMLElement>();
	const menu = $derived(chapterIndex(campaign));
	const searching = $derived(!!search.trim());
	const groups = $derived(chapterMatches(menu, rank.replace(' kits', ''), search));
	function visit(pad: number, center = false) {
		const viewport = field.closest('main')!;
		const target = floor.positions[pad];
		const bounds = field.getBoundingClientRect();
		const frame = viewport.getBoundingClientRect();
		// A station replay needs both the raised instrument and the button
		// below its feet on screen. The brief scrolls away on short screens.
		if (following === pad) {
			const step = alignedSpan(1, devicePixelRatio || 1);
			const y = viewport.scrollTop + bounds.top - frame.top + target.y * floor.unit - viewport.clientHeight / 2;
			viewport.scrollTop = Math.round(y / step) * step;
			return;
		}
		const header = brief?.parentElement?.offsetHeight ?? 0;
		viewport.scrollBy({
			left: bounds.left - frame.left + (center ? floor.b.w / 2 : target.x) * floor.unit - viewport.clientWidth / 2,
			top: bounds.top - frame.top + (target.y - 16) * floor.unit - (viewport.clientHeight + header) / 2,
		});
	}
	const site = $derived(card.site && poolReplay(card.site, receipt));
	const narrowSite = $derived(!!card.site && floor.unit < 0.55);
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
		// A palette card grows as the player builds. Lay its floor out once,
		// for the dock and one host, and give every building the same home so
		// a site (offset from that home) never moves when the count changes.
		const palette = !!card.palette;
		let roomPlan = geometry(
			viewWidth(),
			innerHeight,
			devicePixelRatio || 1,
			palette ? 3 : card.pads.length,
			dockPad >= 0 && card.cargo !== 'order',
			!!campaign,
			!!campaign && !!card.controls,
			undefined,
			!!receipt.installedPrograms,
			[],
			card.sockets.some(s => s.coreSizes),
			play.receipt.fitted?.[0]?.localCpus ? 3 : 0,
			card.site,
			dockPad,
			card.aisles,
			play.fleet,
			receipt.scale,
			card.pads.some(p => p.type === 'volume-bay') ? receipt.fitted : undefined,
			owners,
		);
		if (palette) roomPlan = { ...roomPlan, positions: [...card.pads, undefined].map((_, i) => roomPlan.positions[Math.min(i, 1)]) };
		const fitted = withHeadroom(roomPlan, play.stations.map((s, i) =>
			s.schedule?.kind === 'rentals' || s.schedule?.kind === 'depot' ? 152 :
			play.receipt.fitted?.[i]?.batches ? groundOffset + vaultRoofHeight + 48 : driveHeadroom(s.diskBank)));
		const placed = fitPads(fitted, [...card.pads.map((p, i) => receipt.scale && i === 2 ? 9 :
			platformPads.has(i) ? 4 : buildingTiles(p)), ...(palette ? [4] : [])]);
		if (openFloor) {
			// Half a screen of open space on every side of the registered floor.
			const view = field.parentElement!;
			const cols = Math.ceil(view.clientWidth / placed.unit / 2 / 24);
			const rows = Math.ceil(view.clientHeight / placed.unit / 2 / 14);
			baseFloor = expandFloor(placed, cols, rows);
			const { b, unit } = baseFloor;
			if (framed !== card.id) {
				framed = card.id;
				// Center what stands: the crane alone at the start of a level.
				const built = baseFloor.positions.filter((_, i) => i === dockPad || (layout[i] ?? null) !== null);
				const span = (k: 'x' | 'y') => (Math.min(...built.map(p => p[k])) + Math.max(...built.map(p => p[k]))) / 2;
				pan = { x: 0, y: 0 };
				panTo(view.clientWidth / 2 - span('x') * unit, view.clientHeight / 2 - span('y') * unit);
			} else panTo(pan.x, pan.y);
		} else baseFloor = placed;
		if (palette) {
			// Keep the shared home for the next building; the floor itself has one entry per pad.
			const count = card.pads.length;
			spareHome = baseFloor.positions[count];
			baseFloor = { ...baseFloor, positions: baseFloor.positions.slice(0, count),
				tiles: baseFloor.tiles?.slice(0, count), headroom: baseFloor.headroom?.slice(0, count) };
		}
		if (following >= 0) void tick().then(() => {
			if (following >= 0 && !deckOpen) visit(following);
		});
	}
	function saveBuild(visitOnly = false) {
		if (!campaign) return;
		const built = play.build && withSites(play.build, layout);
		saveCheckpoint(shift, visitOnly ? undefined : play.pins, building ? layout : undefined, play.roofSize, built);
	}
	function saveCheckpoint(board: Shift, pins?: readonly number[], sites?: Layout, size?: RoofSize, built?: Build) {
		if (pins) {
			memory.set(board.key, pins);
			if (built) graphs.set(board.key, built);
			if (size) roofSizes.set(board.key, size);
			else roofSizes.delete(board.key);
			if (sites) layouts.set(board.key, sites);
		}
		try {
			completed = record(localStorage, board, pins, completed, campaign, 'scenarios', sites, size, built);
			stored = true;
		} catch {
			stored = false;
		}
	}
	function seek(t: number, index?: number, keepStream = false, keepFocus = false) {
		if (roofRepair && t > 0) return;
		if (time !== t) spot = undefined;
		jobNote = undefined;
		// Pausing restores the inspector above a landscape deck. Keep the
		// same view if the player is still watching the machines.
		if (running && keepFocus && (play.assembly || soloReads) && goalJump?.offsetHeight &&
			goalJump.getBoundingClientRect().top <= 12) void tick().then(revealFloor);
		watchUntil = 0;
		if (!keepFocus) {
			lastKit = lastRead = undefined;
			missingDispatch = undefined;
			rowFocus = undefined;
			watchRead = missingRead = undefined;
			kitFocus = undefined;
			readerFocus = undefined;
			dispatchFocus = undefined;
			if (play.dispatch) play.dispatch.pinned = undefined;
			if (play.reads) play.reads.pinned = undefined;
			if (play.assembly) play.assembly.pinned = undefined;
			play.migration?.pin();
		}
		following = -1;
		if (index !== undefined) {
			forecast = receipt.marks[index]?.forecast ?? forecast;
			const call = receipt.marks[index]?.lookup;
			followingJob = play.jobs?.owner(receipt.marks[index]);
			streamKey = play.streams?.get(receipt.marks[index]?.key)?.key;
			tracingAddress = !!call;
		}
		if (!keepFocus && (t >= receipt.duration || t <= 0)) tracingAddress = false;
		if (!keepFocus && uplinkFocus) pinTrip();
		if (play.production && (index !== undefined || t <= 0 || t >= receipt.duration)) play.production.following = undefined;
		if (play.pair && (index !== undefined || t <= 0 || t >= receipt.duration)) play.pair.following = undefined;
		if (t >= receipt.duration) followingJob = undefined;
		if (t >= receipt.duration && !keepStream) streamKey = undefined;
		stepped = index !== undefined && index >= 0;
		if (card.cargo === 'order' && t >= receipt.duration) saved = false;
		sheet = 0;
		inside = false;
		running = false;
		time = Math.min(receipt.duration, Math.max(0, t));
		at = index ?? (time === 0 && card.cargo === 'order' ? -1 : play.at(time));
		clock.reset(time);
		if (play.dispatch && end && !stepped && !keepFocus && play.passed && previous && prior?.focus !== undefined) {
			const matched = play.dispatch.repaired(previous, prior.focus);
			if (matched) {
				play.dispatch.pinned = matched;
				dispatchFocus = play.dispatch.watch(matched, time);
			}
		}
		// When a repair passes, show the same pilot who missed the old
		// promise. A different key or pilot is never a valid comparison.
		if (play.migration && end && !stepped && !keepFocus && play.passed && previous?.ownership &&
			prior?.focus !== undefined && !passes(prior)) {
			watchRead = play.migration.repaired(previous, prior.focus);
			play.migration.pin(watchRead);
		}
		if (play.assembly && end && !stepped && !keepFocus && play.passed && previous?.assembly &&
			prior?.focus !== undefined && !passes(prior)) {
			// With no manual selection, recheck the earlier missed delivery
			// instead of switching to the fastest worker on a passing run.
			const failed = previous.marks[prior.focus];
			const old = previous.assembly.visits.find(v => v.outcome === failed);
			const repaired = play.assembly.refit(old);
			if (repaired) {
				play.assembly.pinned = repaired;
				kitFocus = play.assembly.inspect(repaired, time);
			}
		}
		play.seek(time, stepped ? at : -1, followingJob, streamKey, forecast);
		if (receipt.disks && stepped && receipt.marks[at]?.loss?.kind === 'refused') {
			const pad = receipt.marks[at].pad;
			void tick().then(() => field?.querySelector('[data-pad="' + pad + '"]')?.scrollIntoView({ block: 'nearest' }));
		}
		if (play.dispatch?.current) dispatchLane = play.dispatch.lane(play.dispatch.current);
		render?.(time, reduced);
		if (end) benchmark = receipt;
		if (magnify && logEntry) zoomPacket();
		if (end && play.passed && !completed.includes(shift.key)) {
			completed = [...completed, shift.key];
			saveBuild();
		}
	}
	// Transport and drag previews pause the floor without deselecting
	// the customer's carton. A journal jump can still select a different one.
	function seekFloor(t: number) {
		seek(t, undefined, false, !!kitFocus || !!readerFocus || !!dispatchFocus || !!missingDispatch || !!watchRead || !!missingRead || !!uplinkFocus);
	}
	function finish() {
		if (roofRepair) return;
		if (receipt.calendar && !pinnedForecast) forecast = receipt.calendar.focus;
		showGoals = collapsed = false;
		seekFloor(receipt.duration);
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
		// A fleet refit remeasures every hour. Keep the same order or the
		// closed bill in view so one dial can be compared with its predecessor.
		previousCalendar = intent === 'edit' && p.fleet ? receipt.calendar : undefined;
		if (previousCalendar) t = time;
		const refit = intent === 'edit' && tracingAddress && addressVisit
			? p.addresses?.refit(addressVisit, time) : undefined;
		tracingAddress = refit !== undefined;
		if (refit !== undefined) t = refit;
		pointBlade(-1, -1);
		if (intent === 'edit' && streamKey !== undefined && play.streams && p.streams?.get(streamKey))
			t = play.streams.retime(streamKey, t, p.streams);
		else streamKey = undefined;
		const nextJob = intent === 'edit' && followingJob ? p.jobs?.refocus(followingJob) : undefined;
		const nextKit = intent === 'edit' ? p.assembly?.refit(kitFocus?.kit) : undefined;
		const nextRead = intent === 'edit' ? p.reads?.refit(readerFocus?.visit) : undefined;
		const oldTrip = intent === 'edit' ? uplinkFocus : undefined;
		const nextTrip = p.uplink?.refit(oldTrip?.ticket);
		const zeroStep = stepped && time === 0 && nextTrip?.request.at === 0;
		if (intent === 'visit') previousLine = undefined;
		else if (benchmark === receipt) previousLine = play.uplink;
		const oldOwner = intent === 'edit' ? watchRead ?? missingRead : undefined;
		const nextOwner = p.migration?.refit(oldOwner);
		missingRead = nextOwner ? undefined : oldOwner;
		const oldDispatch = intent === 'edit' ? dispatchFocus?.dispatch ?? missingDispatch : undefined;
		const nextDispatch = p.dispatch?.refit(oldDispatch);
		missingDispatch = nextDispatch ? undefined : oldDispatch;
		lastKit = intent === 'edit' ? p.assembly?.refit(lastKit) : undefined;
		lastRead = intent === 'edit' ? p.reads?.refit(lastRead) : undefined;
		spot = undefined;
		// Compare the very same instant on a refitted rack. At close the
		// new shift still starts at zero and needs a fresh measurement.
		if ((nextKit || nextRead || oldDispatch || oldOwner || oldTrip) && time < receipt.duration) t = time;
		const matched = followingJob && nextJob ? refitJob(followingJob, nextJob, time, jobNote ?? play.chosen) : undefined;
		if (matched) t = matched.at;
		followingJob = nextJob;
		jobNote = matched?.mark;
		projection = undefined;
		// The original comparison bench has no construction tray. Keep
		// every machine accessible there even with all fibers unplugged.
		layout = !campaign ? p.shift.card.pads.map(() => ({ x: 0, y: 0 }))
			: p.build ? (sites.length === p.card.pads.length ? sites : layoutOf(p.build))
			: foundations(p.card, p.pins, sites);
		const regrow = !!p.build && p.card.pads.length !== play.card.pads.length;
		const roofChanged = play.roofSize?.width !== p.roofSize?.width || play.roofSize?.height !== p.roofSize?.height;
		const heightsChanged = p.shift.card.sockets.some((s, i) => s.coreSizes && p.pins[i] !== play.pins[i]);
		stepped = false;
		play = p;
		// A palette build grew or shrank: lay out a floor entry per building.
		if (regrow && field) resize();
		pinTrip(oldTrip && {
			ticket: nextTrip ?? oldTrip.ticket, missing: !nextTrip, back: p.uplink?.refit(oldTrip.back),
		});
		watchUntil = 0;
		rowFocus = undefined;
		watchRead = nextOwner;
		ownerDrag = undefined;
		p.migration?.pin(nextOwner, !!missingRead);
		kitFocus = undefined;
		readerFocus = undefined;
		dispatchFocus = undefined;
		if (p.dispatch) {
			p.dispatch.pinned = nextDispatch;
			// Let the player finish fitting the route they just touched.
			// Finish returns to the pinned order for the comparison.
			if (intent === 'visit') dispatchLane = p.dispatch.log.initial;
		}
		if (p.reads) p.reads.pinned = nextRead;
		if (p.assembly) p.assembly.pinned = nextKit;
		if (intent === 'visit' || !p.fleet?.tracks[forecast]) {
			forecast = 0;
			pinnedForecast = false;
			fleetPanel = fleetSource = undefined;
		}
		// One host opens on its program. Compare counters on the service floor.
		if (intent === 'visit') {
			const program = p.receipt.program;
			// A campaign level opens on the whole floor. The player opens a roof from its host.
			roofIndex = -1;
		}
		inspected = false;
		if (heightsChanged || roofChanged) resize();
		inside = false;
		carry = '';
		sheet = 0;
		saved = false;
		running = false;
		time = campaign && !previousCalendar && streamKey === undefined && t >= p.receipt.duration ? 0 : Math.min(t, p.receipt.duration);
		if (nextKit) kitFocus = p.assembly?.inspect(nextKit, time);
		if (nextRead) readerFocus = p.reads?.point(nextRead, time);
		if (nextDispatch) dispatchFocus = p.dispatch?.watch(nextDispatch, time);
		at = time ? p.at(time) : -1;
		clock.reset(time);
		if (zeroStep && nextTrip) {
			at = nextTrip.result.at === 0 ? nextTrip.index : p.receipt.marks.indexOf(nextTrip.input);
			stepped = at >= 0;
		}
		p.seek(time, stepped ? at : -1, followingJob, streamKey, forecast, jobNote);
		hint = '';
		if (end) benchmark = receipt;
		if ((!campaign || previousCalendar) && end && play.passed && !completed.includes(shift.key))
			completed = [...completed, shift.key];
		// Scenario goals inherit the closest earlier checkpoint until an
		// edit or a first win. Practice boards keep independent saves.
		const preview = intent === 'visit' && 'premise' in shift;
		restored = preview && memory.has(shift.key);
		saveBuild(preview);
	}
	// A construction floor measures in its worker. Share the campaign
	// checkpoint and navigation without measuring it again in Playback.
	function enterYard(board: Shift, contract: Contract, initial: YardLayout) {
		const index = shifts.indexOf(board);
		const before = shifts[index - 1], after = shifts[index + 1];
		let plan = initial;
		const props: YardProps = {
			contract, initial, chapter: board.chapter, total: board.total, goal: board.card.goal,
			onchange(nextPlan) {
				if (yard?.props !== props) return;
				plan = nextPlan;
				saveCheckpoint(board, plan);
			},
			onscore(won) {
				if (!won || yard?.props !== props) return;
				if (!completed.includes(board.key)) completed = [...completed, board.key];
				saveCheckpoint(board, plan);
			},
			onprevious: before ? () => open(before) : undefined,
			onnext: after ? () => open(after, true) : undefined,
			onscenarios() {
				rank = board.rank;
				search = '';
				panel = 'chapters';
			},
		};
		running = false;
		yard = { board, props };
		saveCheckpoint(board);
		const query = urlFor(board);
		if (location.search !== query) void tick().then(() => {
			if (yard?.props === props) replaceState('/campaign' + query, page.state);
		});
	}
	function open(s: Shift, advancing = false) {
		dismiss();
		clientFocus = undefined;
		info = false;
		clearTool();
		magnify = false;
		showGoals = collapsed = false;
		selected = slot = -1;
		benchmark = previous = undefined;
		history = [];
		undoCount = 0;
		const priorGoal = checkpoint(s, shifts, memory);
		if (s.card.shipyard && Shipyard) {
			enterYard(s, s.card.shipyard, memory.get(priorGoal?.key ?? s.key) ?? s.card.start);
			return;
		}
		// Reattach the ordinary floor before measuring its new geometry.
		if (yard) flushSync(() => { yard = undefined; });
		const continuing = advancing && shift.card.id === s.card.id;
		// A chapter can have a second bench with different equipment. Keep
		// each build on its own bench when moving between successive goals.
		// Compare the compiled goals: a palette run's own card is derived from its build.
		const compatible = (from?: Shift) => {
			const board = from && (shifts.find(x => x.key === from.key) ?? from);
			return board?.card.id === s.card.id &&
				s.card.sockets.length === board.card.sockets.length &&
				s.card.sockets.every((v, i) => v === board.card.sockets[i]);
		};
		const carriedFrom = priorGoal && priorGoal !== s ? priorGoal
			: continuing && compatible(shift) ? shift : undefined;
		const carried = carriedFrom === shift ? play.pins : carriedFrom && memory.get(carriedFrom.key);
		const carriedRoof = carriedFrom === shift ? play.roofSize : carriedFrom && roofSizes.get(carriedFrom.key);
		const remembered = memory.get(s.key);
		const carriedBuild = carriedFrom === shift ? play.build && withSites(play.build, layout)
			: carriedFrom && graphs.get(carriedFrom.key);
		// Continue at the same physical bench when the next brief carries
		// this installation. A different set of hosts gets its own entry view.
		const sameBench = continuing && compatible(shift) ? roofIndex : undefined;
		install(new Playback(s, remembered ?? carried ?? s.card.start,
			remembered ? roofSizes.get(s.key) : carried ? carriedRoof : undefined,
			remembered ? graphs.get(s.key) : carried ? carriedBuild : undefined), 0,
			layouts.get(priorGoal?.key ?? s.key) ?? (carried && compatible(shift) ? layout : []));
		if (sameBench === -1 || (sameBench !== undefined && play.receipt.program?.hosts[sameBench]))
			roofIndex = sameBench;
		if (continuing)
			carry = remembered ? 'Build restored' : carried ? 'Build carried over' : 'New equipment';
		resize();
		refitSavedRoof();
		replaceState('/campaign' + urlFor(s), page.state);
		field.closest('main')?.scrollTo(0, 0);
	}
	function restart(pins: readonly number[] = card.start, sites: Layout = [], size = pins === card.start ? undefined : play.roofSize) {
		history.push({ play, layout });
		if (history.length > 32) history.shift();
		undoCount = history.length;
		previous = benchmark;
		clearTool();
		// Starting over returns a palette card to its starting construction.
		const built = pins === card.start ? undefined : play.build && withSites(play.build, sites.length ? sites : layout);
		install(new Playback(shift, pins, size, built), 0, sites, 'edit');
		selected = slot = -1;
	}
	function place(index: number, value: number) {
		if (running) seekFloor(clock.playhead);
		selected = card.sockets[index].pad;
		slot = index;
		fit(value);
		selected = slot = linkSlot = -1;
	}
	function clearTool() {
		moduleArm = undefined;
		spot = undefined;
		pointBlade(-1, -1);
		projection = undefined;
		following = -1;
		tool = undefined;
		selected = slot = linkSlot = hover = cutting = -1;
		hint = '';
	}
	function chooseTool(next: Tool) {
		const cancel = next === tool;
		clearTool();
		if (!cancel) tool = next;
	}
	function put(i: number, by: Point, size?: RoofSize) {
		const type = placing(tool);
		if (type && play.build) {
			// Place another building of the armed type. The tool stays armed.
			if (i !== card.pads.length) return;
			rebuild(play.pins, [...layout, by], placeBuilding(play.build, type as BuildingType, null, size));
			return;
		}
		if (layout[i] || tool !== i) return;
		clearTool();
		rebuild(erect(card, play.pins, i), layout.with(i, by));
	}
	function cut(index: number) {
		clearTool();
		const pair = play.build ? card.links?.[index] : undefined;
		if (play.build && pair) {
			const ids = play.build.buildings;
			rebuild(play.pins, layout, unwireBuild(play.build, ids[pair[0]].id, ids[pair[1]].id));
			return;
		}
		place(index, 0);
	}
	function connect(a: number, b: number) {
		if (play.build) {
			// A fiber can join any two standing buildings; a second run removes it.
			if (a === b || !layout[a] || !layout[b]) {
				hint = 'Choose a different building';
				return;
			}
			const ids = play.build.buildings, x = ids[a].id, y = ids[b].id;
			const linked = play.build.cables.some(c => (c.a === x && c.b === y) || (c.a === y && c.b === x));
			clearTool();
			rebuild(play.pins, layout, linked ? unwireBuild(play.build, x, y) : wireBuild(play.build, x, y));
			return;
		}
		const index = fiberSlot(a, b);
		if (index < 0 || !layout[a] || !layout[b]) {
			hint = 'No matching sockets';
			return;
		}
		clearTool();
		place(index, play.pins[index] ? 0 : 1);
	}
	function openMachine(i: number, keyboard: boolean) {
		if (play.fleet) {
			if (i === play.fleet.press) return seek(time && nextChange ? nextChange : peak);
			if (i === play.fleet.client) return hourly ? zoomPacket() : watchPeak();
			const kind = track?.schedules[i]?.kind;
			if (kind === 'rentals' || kind === 'depot' || kind === 'billing')
				return openFleet(kind, field.querySelector<HTMLElement>('[data-pad="' + i + '"]') ?? undefined);
		}
		following = -1;
		focus(i);
		if (keyboard && selected === i) focusParts(i);
	}
	function focusParts(i: number) {
		void tick().then(() => {
			if (selected !== i || !bench) return;
			const choice = bench.querySelector<HTMLButtonElement>('.choices button[aria-pressed="true"]')
				?? bench.querySelector<HTMLButtonElement>('.rule-choices button')
				?? bench.querySelector<HTMLButtonElement>('button:enabled:not(.close)')
				?? bench.querySelector<HTMLButtonElement>('.close');
			choice?.focus();
		});
	}
	function closeParts() {
		const machine = selected;
		clearTool();
		void tick().then(() => {
			const target = integrated ? field.closest('main')?.querySelector<HTMLButtonElement>('[data-peer="' + machine + '"]')
				: field.querySelector<HTMLButtonElement>('[data-pad="' + machine + '"]');
			target?.focus();
		});
	}
	function focus(i: number) {
		if (owners && owners.router !== i && !tool && !details) {
			const control = field.querySelector<HTMLButtonElement>('[data-owner-pad="' + i + '"]');
			if (control) control.focus();
			else void revealOrders();
			return;
		}
		if (bundling) {
			linkSlot = linkSlot === i ? -1 : i;
			return;
		}
		if (wiring) {
			if (linkSlot === i) linkSlot = -1;
			else if (linkSlot < 0) linkSlot = i;
			else connect(linkSlot, i);
			return;
		}
		if (tool === 'remove') {
			if (movable.has(i)) {
				clearTool();
				if (play.build) rebuild(play.pins, layout.filter((_, k) => k !== i), removeBuilding(play.build, play.build.buildings[i].id));
				else rebuild(dismantle(card, play.pins, i), layout.with(i, null));
			}
			return;
		}
		if (tool !== undefined) return;
		// A server platform in a build opens its own window.
		if (!integrated && showPlatform(i)) return;
		spot = undefined;
		if (minimum && !readers && receipt.fitted?.[i]?.host && !operable[i].length && !details)
			return revealStamps();
		if (running) seekFloor(clock.playhead);
		hint = '';
		if (building && i !== keyedTable?.pad && !fixedApplication(i) && (!play.bays[i] || receipt.fitted?.[i]?.offline) && (!operable[i].length || card.site) && !details &&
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
		slot = readers?.lease?.socket.pad === i ? readers.lease.index : operable[i][0] ?? -1;
	}
	function fit(i: number) {
		if (slot < 0 || i === play.pins[slot] || i < 0 || i >= socket.options.length) return;
		const pins = [...play.pins];
		pins[slot] = i;
		rebuild(pins);
	}
	// A move between bays is one edit, including when the CPUs trade places.
	function rebuild(pins: readonly number[], sites = layout, build = play.build) {
		if (running) seekFloor(clock.playhead);
		const fresh = new Playback(shift, pins, play.roofSize, build && withSites(build, sites));
		history.push({ play, layout });
		if (history.length > 32) history.shift();
		undoCount = history.length;
		previous = benchmark;
		install(fresh, (end && !followed) || hasDeck || sites !== layout || (lesson && benchmark === receipt) ? 0 : time, sites, 'edit');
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
		} else install(last.play, (end && !followed) || hasDeck ? 0 : time, last.layout, 'edit');
	}
	// Keep like-for-like comparisons open when stepping through the tray.
	// An event without that view falls back to its own delivery.
	function browseBox(i: number) {
		if (readerFocus && play.reads) {
			const v = play.reads.visits[i];
			if (v) followWindow(play.reads.point(v, play.reads.stop(v)));
			return;
		}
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
		const ticket = play.uplink?.owner(receipt.marks[i]);
		if (ticket) pinTrip({ ticket });
		seek(receipt.marks[i].at, i, false, !!ticket);
		revealArray();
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
		if (roofRepair) return;
		spot = undefined;
		// Keep the same instrument in view when starting from a station jump.
		if (!watched) clearTool();
		sheet = 0;
		inside = false;
		if (running) {
			const resumeUntil = watchUntil;
			seek(clock.playhead, undefined, false, true);
			watchUntil = resumeUntil;
			return;
		}
		if ((readerFocus || dispatchFocus || rowFocus) && !watchUntil) seekFloor(time);
		if (play.fleet && !watchUntil) play.fleet.detailed = false;
		if (end) seek(0, -1, false, !!kitFocus || !!readerFocus || !!dispatchFocus || !!watchRead || !!missingRead || !!uplinkFocus);
		if (card.cargo === 'order') saved = false;
		if (card.cargo && !campaign) showPacket();
		selected = slot = -1;
		running = true;
	}
	function drop(event: DragEvent, i: number) {
		event.preventDefault();
		hover = -1;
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
		if (yard || !art) return;
		const a = art,
			p = play,
			view = caseView;
		const handles: CutHandle[] = [];
		const draw = printFloor(canvas, floor.b, floor, a, p, openFloor ? undefined : deckSurface, {
			cartons,
			layout: building ? layout : undefined,
			candidate,
			switches: fittings.installed,
			ghosts,
			removing: tool === 'remove',
			cuts: tool === 'remove' ? handles : undefined,
		});
		cuts = handles;
		render = (now, still) => {
			onReceiver = p.streams?.current;
			const job = p.jobOnDock;
			dockNumber = job?.at(now)?.issued === undefined ? undefined : job.log.key;
			if (!deckOpen) draw(now, still, marks, cutting, aiming ? selected : -1, recordKey, projection, tracingAddress, workerAim, lifted, yardAim, ownerFocus, selected);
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
		if (!yard && !running) {
			play.seek(time, stepped ? at : -1, followingJob, streamKey, forecast, jobNote);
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
		if (yard) return;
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
		let recent: Shift | undefined;
		try {
			const data = resume(localStorage, campaign, 'scenarios');
			completed = data.completed;
			memory = data.builds;
			graphs = data.graphs;
			roofSizes = data.roofs;
			layouts = data.layouts;
			if (!id) recent = campaign.find((s) => s.key === data.last);
		} catch {
			// A private window can still play the entire course.
		}
		const first =
			campaign.find((s) => s.card.id === id && s.card.goal === goal) ??
			campaign.find((s) => s.card.id === id) ??
			campaign[0];
		const initial = recent ?? first;
		const from = checkpoint(initial, campaign, memory) ?? initial;
		const pins = memory.get(from.key) ?? initial.card.start;
		if (initial.card.shipyard && Shipyard) enterYard(initial, initial.card.shipyard, pins);
		else {
			install(new Playback(initial, pins, roofSizes.get(from.key), graphs.get(from.key)), 0, layouts.get(from.key) ?? []);
			const installed = play;
			void tick().then(() => { if (play === installed && roofRepair) { resize(); refitSavedRoof(); } });
		}
		if (from !== initial) carry = 'Build carried over';
		rank = initial.rank;
		opened = true;
	});
	$effect(() => {
		if (opened && !yard) return untrack(mountWorkshop);
	});
	function mountWorkshop() {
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
			if (!canvas || !field) return;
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
		// Campaign floors render the brief only inside the Receipts window.
		if (brief?.parentElement) reg.observe(brief.parentElement);
		window.addEventListener('resize', align);
		window.addEventListener('resize', resize);
		resize();
		if (!art) worksArt()
			.then((a) => (art = a))
			.catch((e) => (hint = String(e)));
		const loop = startPaceLoop(
			{
				active: () => running,
				pace: () => tracingAddress && watchUntil && play.addresses ? play.addresses.scale
					: followingJob && watchUntil && play.jobRoute ? play.jobRoute.scale
					: rowFocus && watchUntil ? rowFocus.pace : readerFocus && watchUntil && play.reads
					? play.reads.speed
						: dispatchFocus && watchUntil
							? Math.max(webTiming.pace, (dispatchFocus.until - dispatchFocus.from) / 3100)
							: watchRead && watchUntil ? Math.max(webTiming.pace, (watchRead.until - watchRead.from) / 3000) : play.pace,
				speed: () => watchingHours ? 1 / detailSlowdown : speed * replayRate,
				busy: () => true,
				traffic: () => undefined,
				advance: (t) => {
					if (watchUntil && t >= watchUntil) {
						if (tracingAddress || followingJob) seek(watchUntil, undefined, false, true);
						else if (rowFocus) {
							const delivery = rowFocus.trip.result;
							seek(watchUntil, delivery?.at === watchUntil ? receipt.marks.indexOf(delivery) : undefined, false, true);
						} else if (readerFocus || kitFocus || dispatchFocus) seek(watchUntil, (readerFocus ?? kitFocus ?? dispatchFocus)?.index, false, true);
						else if (watchRead) seek(watchUntil, watchRead.index, false, true);
						else if (uplinkFocus) seek(watchUntil, uplinkFocus.ticket.index, false, true);
						else seek(watchUntil, play.replayContact ? play.problem : undefined);
						return time;
					}
					if (t >= receipt.duration) {
						finish();
						return receipt.duration;
					}
					// The overlaid module lights and the inspector belong to
					// the same frame as the cargo underneath them.
					play.seek(t, -1, followingJob, streamKey, forecast);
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
			render = undefined;
			snapDeck = undefined;
			reg.disconnect();
			window.removeEventListener('resize', align);
			obs.disconnect();
			window.removeEventListener('resize', resize);
			motion.removeEventListener('change', change);
		};
	}
</script>

<svelte:head
	><title
		>{yard?.board.card.title ?? card.title} · Scale Me to the Moon</title
	></svelte:head
>
<svelte:window
	onkeydown={(e) => {
		if (yard || e.target instanceof HTMLSelectElement) return;
		const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
		if (moduleArm && !typing && !e.repeat && (e.key === 'r' || e.key === 'R')) {
			moduleTurn++;
			return;
		}
		if (e.key === 'Escape' && moduleArm) {
			moduleArm = undefined;
			platformIssue = '';
			return;
		}
		if (e.key === 'Escape' && !panel) {
			if (showGoals) showGoals = false;
			else if (platformId >= 0) closePlatform();
			else if (magnify) zoomPacket();
			else if (fleetPanel) closeFleet();
			else if (selected >= 0) closeParts();
			else if (tool === undefined && roofIndex >= 0 && !integrated) viewFloor(-1);
			else clearTool();
		}
		if (!panel && !e.repeat && e.key === 'Alt') {
			e.preventDefault();
			details = !details;
		}
	}}
/>
{#snippet verdict()}
	<RunVerdict
		{campaign} {card} {check} {cleared} {compact} {compared} {delivery} {incident}
		{magnify} {missedTrip} {next} {nextLabel} {play} {prior} {receipt}
		{recipe} {replayIssue} {shift} {track} {trip} {unfinished} {uplinkFocus} {dismiss}
		{jump} {open} {seek} {watchContact}
	/>
{/snippet}
{#snippet chapterPicker()}
	<button
		class="pick"
		aria-label="Scenarios"
		title="Scenarios and main menu"
		onclick={() => {
			if (running) seekFloor(clock.playhead);
			rank = shift.rank;
			search = '';
			panel = 'chapters';
		}}
		><PixelIcon name="Scenarios" size={18} /></button
	>
{/snippet}
{#snippet transport()}
	<TransportBar
		{chapterPicker} {action} {art} {at} {card} {clock} {description} {dispatchFocus}
		{dispatchPane} {end} {followingJob} {iconControls} {items} {lesson} {logEntry} {magnify}
		{missingDock} {play} {projector} {readerFocus} {receipt} {reset} {roofRepair}
		{rowFocus} {running} {time} {tracingAddress} {track} {undoCount} {watched} {watchingHours}
		{watchRead} {watchUntil} {workerLine} {ordersHidden} {clearTool} {customers} {finish} {receipts}
		{refitSavedRoof} {restart} {revealOrders} {seekFloor} {toggle} {undo} {zoomPacket} bind:details
		bind:panel bind:speed
	/>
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

{#snippet briefPanel()}
	<BriefPanel
		{addressVisit} {at} {bill} {card} {carry} {check} {clock} {deckOpen}
		{delivery} {deliveryMiss} {description} {details} {diskNote} {dispatchFocus} {dispatchNote}
		{displayed} {dropped} {earlier} {editing} {editSteps} {end} {fault} {field} {fleetChange}
		{fleetHour} {floor} {followed} {followingJob} {forecast} {height} {hint} {hourly} {incident}
		{input} {inspectedStage} {inspecting} {items} {jobStep} {jobVisit} {joint}
		{keyedTable} {kitFocus} {kitNote} {later} {lesson} {logEntry} {magnify} {nextChange}
		{nextPair} {nextStep} {order} {orderPage} {pageCount} {pairing} {pairNote} {pairStep} {pending}
		{pinnedRead} {play} {previous} {previousPair} {prevStep} {productionJob} {productionNote}
		{readerFocus} {readNote} {readTrip} {receipt} {recipe} {recipeStep} {replies} {replyLabel}
		{request} {requestLabel} {restored} {result} {returnToMiss} {running} {savedRecipe} {sharedRack}
		{shift} {showingOrder} {showingResult} {showTrace} {site} {soloReads} {spare} {stableVisit}
		{stage} {stamp} {stepped} {streamVisit} {time} {tracingAddress} {track} {trip}
		{tripNote} {unit} {viewingRows} {watched} {watchUntil} {width} {browseBox} {focus}
		{jump} {open} {openFleet} {receipts} {seek} {selectForecast} {targets} {toggle} {trackAddress}
		{trackJob} {trackStream} {visit} {visitStream} {watchAddress} {watchJob} {watchPeak}
		{watchScale} {zoomPacket} bind:brief bind:caseView bind:inside bind:inspected bind:saved
		bind:sheet
	/>
{/snippet}
{#if yard && Shipyard}
	{#key yard}<Shipyard {...yard.props} />{/key}
	{@render chapterMenu()}
{:else}
<main class:loadingBoard={!opened} style:--recipe-sheet={recipeSheet} use:pixelDensity class:above class:expanse={!!card.site} class:flight={!!campaign} class:workbench={!campaign} class:pairedDials class:constructing={building && !deckOpen} class:programming={deckOpen} class:overlay={openFloor}>
	{#if !campaign || card.site}
	<div class="window console desktop-window desktop-panel" class:game-keys={!campaign} class:compact class:stableVisit>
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
			<div class="title" title={chapter}>
				<h1>{shift.chapter}</h1>
			</div>


			{#if receipt.clients?.length}
				<button class="people" title="Customers" aria-label="Customers" onclick={customers}>
					<PixelIcon name="Users" size={16} />{#if !compact} Customers{/if}
				</button>
			{/if}
		</header>
		{/if}
		{@render briefPanel()}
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
	{/if}
	{#if cue && selected < 0}<WorkshopCue {cue} ready={!!art && opened} />{/if}
	{#if campaign}
		<div class="transport desktop-panel game-keys">{@render transport()}</div>
	{/if}
	{#if podDeck && deckOpen}
		<div class="roof">
			<ClusterDeck {play} {art} {time} {reduced} onalign={alignRoof} onindex={place}
				seek={seekFloor}
				onwatch={followWindow} focus={kitFocus} {previous} onreader={followWindow} readFocus={readerFocus} onservice={followService} />
		</div>
	{:else if receipt.program && roofHost}
		<div class="roof unfolded">
			<ProgramRoof inspector={integrated && selected >= 0 ? fitting : undefined}
				openHost={{ pad: roofHost.pad, play, layout, art, inspect: inspectPeer, dismiss: integrated ? clearTool : undefined }}
				resize={campaign && shift.card.roof ? {
					plan: resizeRoof, begin: () => { if (running) seekFloor(clock.playhead); },
				} : undefined}
				{reduced} sockets={card.sockets} pins={play.pins} program={receipt.program} host={roofHost} {time} resetKey={shift.key}
				onpick={(cell) => roofCell = cell}
				{rowFocus} onrows={followRows}
				{trip} {uplinkFocus} {previousLine} {stepped} mounts={integrated ? mounts : undefined}
				oninspect={inspectTrip} onunpin={() => seek(time)} ontrip={followTrip} onservice={followService}
				oncustomer={visitCustomer} onedit={fitProgram} onalign={alignRoof} {seek} onindex={place}
				onclose={integrated ? undefined : () => viewFloor(-1)} />
		</div>
	{/if}
	<!-- Dragging empty floor pans the view. Every control on it is its own button. -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="stage" class:open={openFloor} style:width={card.site ? floor.b.w * floor.unit + 'px' : undefined} style:--art-unit={floor.unit + 'px'}
		onpointerdown={panFloor} onwheel={scroll}>
		{#if campaign}<WorkshopSky unit={deckOpen ? roofPitch : floor.unit} {field}
			reference={deckOpen ? roofCanvas : undefined} bind:surface={deckSurface} />{/if}
		<div class="field" class:patching={!!card.site && (wiring || bundling)} class:lifting={!!lifted} inert={deckOpen} bind:this={field} style:height={Math.max(floor.b.h * floor.unit, rentTop + 44, controllerBottom, workerBottom, dispatchBottom) + 'px'}
			style:width={openFloor ? floor.b.w * floor.unit + 'px' : undefined}
			style:left={openFloor ? pan.x + 'px' : undefined} style:top={openFloor ? pan.y + 'px' : undefined}>
			<canvas
				bind:this={canvas}
				style:width={floor.b.w * floor.unit + 'px'}
				style:height={floor.b.h * floor.unit + 'px'}
				aria-label="Pallet factory"
			></canvas>
			{#if art && opened}
				{#if receipt.scale}
					<ScaleFloor {floor} {time} scale={receipt.scale} pins={play.pins} sockets={card.sockets} {rebuild} {seek}
						onpreview={aim => yardAim = aim} pause={() => { if (running) seek(clock.playhead); }} />
				{:else}
				{#if owners && !tool && !details}
					<OwnershipBoard {play} {owners} {floor} {time} onindex={place} seek={seekFloor}
						bind:drag={ownerDrag} pause={() => { if (running) seekFloor(clock.playhead); }} />
				{/if}
				{#each floor.order as i (i)}
					{@const p = floor.positions[i]}
					{@const pad = card.pads[i]}
					{@const pins = operable[i]}
					{@const pool = campaign && !details && !tool && poolControl(receipt.fitted?.[i], pins, card.sockets)}
					{@const policies = campaign && !details && !tool && (pad.kind === 'store' || pad.kind === 'replica')
						&& pairControls(pins, card.sockets)}
					{@const lowerTower = pool && pool.loan !== undefined && !floor.b.compact &&
						floor.positions.find((other, j) => other.y > p.y && floor.tiles?.[j] === taskFootprint.tiles)}
					{@const pods = podState(i)}
					{@const panelSeats = panels[i]}
					{@const dispatchParts = dispatchKnobs?.[i]}
					{@const single = projector !== undefined && !panelSeats && !details && !tool && pins.length === 1 &&
						(pad.controlHost !== undefined || receipt.fitted?.[i]?.host) ? card.sockets[pins[0]] : undefined}
					{@const tap = taps[i]}
					{@const gauge = gauges[i]}
					{@const counter = play.addresses?.counters.get(i)}
					{@const tryCounter = projection?.counters.get(i)}
					{@const hostRack = play.addresses?.entrances.has(i) && receipt.fitted?.[i]?.host}
					{@const queue = tracingAddress && play.addresses?.queued(i, time)}
					{@const remaining = tracingAddress ? play.addresses?.remaining(i, time) : undefined}
					{@const rack = sizing || hasPodPanels ? receipt.fitted?.[i]?.host : undefined}
					{@const fixedUnits = receipt.fitted?.[i]?.fixedPods?.units}
					{@const reservation = rack && reservationAt(i)}
					{@const used = reservation?.used}
					{@const base = gauge?.axis === 'minimum'}
					{@const cells = contacts?.[i]}
					{@const controller = readers?.controller === i}
					{@const traffic = readers && time && !projection && play.reads?.hosts.get(i)}
					{@const endpoint = canWire(i)}
					{@const removing = tool === 'remove' && movable.has(i)}
					{@const fixed = !pins.length && !play.bays[i]}
					{@const mountedHost = platformPads.has(i)}
					{@const taskPeer = campaign && !floor.b.compact && !details && ports[i].length === 1 &&
						card.sockets[ports[i][0]].dial && floor.tiles?.[i] === taskFootprint.tiles
						? floor.positions.find((other, j) =>
							j !== i && other.x === p.x && floor.tiles?.[j] === taskFootprint.tiles)
						: undefined}
					<!-- Leave 72 CSS pixels for the label, dial and gap above the next reel's hit area. -->
					{@const sideDial = taskPeer && (Math.abs(taskPeer.y - p.y) - 112) * floor.unit < 72}
					<!-- On a compact floor the bottom worker sits just above the transport.
					     Keep its dial on the inside of the deck, level with the machine. -->
					{@const innerDial = floor.b.compact && !details && ports[i].length === 1 &&
						card.sockets[ports[i][0]].dial && floor.tiles?.[i] === taskFootprint.tiles &&
						p.y > floor.b.h * .7 && Math.abs(p.x - floor.b.w / 2) * floor.unit >= 95}

					{@const installed = receipt.fitted?.[i]?.installedSlots}
					{@const slotDial = installed !== undefined && floor.b.compact && direct}
					{@const labelY = (p.y + (slotDial ? 19 : mountedHost ? 60 : taskPeer ? 16 : sharedRack && rack ? 23 : 37)) * floor.unit}
					{@const crane = i === dockPad}
					{@const labelLeft = Math.round(Math.max(
						track ? 76 : 0,
						track ? Math.min(p.x * floor.unit, field.clientWidth - 76) : p.x * floor.unit,
					))}
					<!-- Leave room above the next dish for the group’s cache control. -->
					{@const streamDock = play.streams?.client === i}
					{@const ticketDock = play.jobs?.tracks[0]?.log.client === i}
					{@const labelTop = Math.round(labelY - (play.addresses?.log.client === i || ticketDock || streamDock ? 9 : 0))}
					{@const screen = projector === i && !details && !tool}
					{@const pick = cartons?.pad === i && !details && !tool && play.assembly}
					{@const waiting = pick && time ? play.stations[i].line.depth : 0}
					{@const meter = receipt.fitted?.[i]?.batches?.at(time)}
					{@const canResume = !running && !!watched && following === i}
					{@const scheduled = track?.schedules[i]?.kind}
					{@const paired = play.fleet?.press === i}
					<!-- The painter and the hit layer share one look per building. -->
					{@const shape = hitShape(play, i, looks[i], scheduled)}
					{@const disk = receipt.disks?.at(time)}
					{@const power = receipt.fitted?.[i]?.host?.power}
					{@const clockPin = disk ? pins.find(j => card.sockets[j].leaseClock) : undefined}
					{@const diskPin = disk ? pins.find(j => j !== clockPin) : undefined}
					{@const diskControl = diskPin === undefined ? undefined : card.sockets[diskPin]}
					{#if layout[i] && !receipt.fitted?.[i]?.vacant}
					{#if owners?.router === i && !tool && !details}
						<!-- The usual below-machine plate would sit on the front marker. -->
						<button class="router-core" aria-label={pad.name + ' · Application'} data-pad={i}
							style:left={floor.feet[i].x * floor.unit + 'px'} style:top={floor.feet[i].y * floor.unit + 'px'}
							aria-pressed={selected === i} onclick={e => openMachine(i, e.detail === 0)}></button>
					{:else if disk && !tool && !details && (pad.type === 'volume-bay' || power || diskControl?.templateUnits) &&
						pins.length <= (clockPin === undefined ? 1 : 2)}
						<DiskPlate frame={disk} pad={i} name={pad.name} {power} phase={reservationAt(i)?.phase}
							visit={receipt.disks?.active(time, disk.pad)}
							pressure={power && disk.pad === i ? receipt.disks?.pressure(time, i, disk.group) : undefined}
							control={diskControl} option={diskPin === undefined ? 0 : play.pins[diskPin]}
							clock={clockPin === undefined ? undefined : card.sockets[clockPin]}
							{rentTop}
							start={clockPin === undefined ? 0 : play.pins[clockPin]}
							rent={value => clockPin !== undefined && place(clockPin, value)}
							left={labelLeft} top={Math.round((p.y + (pad.type === 'volume-bay' ? 20 : 30)) * floor.unit)}
							unit={floor.unit} onclick={e => diskPin !== undefined && diskControl
								? place(diskPin, (play.pins[diskPin] + 1) % diskControl.options.length) : openMachine(i, e.detail === 0)} />
						{#if tap && tap.index >= 0}<PowerTapTarget {tap} {place} />{/if}
					{:else}
					<button
						class="machine"
						class:gauged={!!gauge || !!rack || !!fixedUnits}
						class:podInstrument={!!panelSeats && floor.b.compact || !!(base && pods)}
						style:--instrument-width={base && pods
							? 2 * Math.min(labelLeft, field.clientWidth - labelLeft) - 8 + 'px' : undefined}
						class:shaped={!!shape && shape !== 'dns' && shape !== 'seal' && shape !== 'entrance'}
						class:taskPair={!!taskPeer}
						class:fleetLabel={!!track}
						class:localHost={!!play.bays[i]}

						class:remove={removing}
						class:origin={(wiring && linkSlot === i) || pull?.from === i}
						disabled={tool !== undefined && !endpoint && !removing && linkSlot !== i}
						class:mountedHost
						class:miss={faultPad === i}
						class:bladeHost={bladeHost === i}
						class:destination={endpoint || removing}
						class:here={endpoint || removing || fiberGroup?.members.has(i) || linkSlot === i || pull?.to === i ||
							selected === i ||
							hover === i ||
							(source >= 0 && fiberSlot(source, i) >= 0)}
						class:active={!track && stamp?.pad === i && time > 0}
						class:outage={outage(i)} class:reader={!!cells}
						class:fixed
						class:quiet={!track && !sizing && !details && !receipt.fitted?.[i]?.offline && !pods?.pending && !disk &&
							((!building && fixed) || (tool === undefined && !pods && !rack && !gauge && !play.bays[i] && !card.site))}
						aria-label={screen && proof ? 'Project film #' + proof.key : pick ? (waiting ? 'Select a waiting ' : 'Find next ') + pick.item + (waiting ? '' : ' arrival')
							: paired ? 'Pod press · ' + (time && nextChange ? 'Next change' : 'Peak')
							: owners && !tool && !details ? pad.name + ' · Inspect'
							: track && scheduled ? pad.name + ' · Adjust'
							: canResume ? 'Resume at ' + pad.name : pad.name +
							(removing ? ' · Remove' : tool === 'fabric' ? ' · Attach fabric' : tool === 'switch' ? ' · Bundle fibers' : !tool && fixedApplication(i) ? ' · Application' : wiring || (card.site && !details) ? ' · Fiber' : fixed
									? ' · Inspect'
									: ' · Fit parts')}
						title={pick ? (waiting ? 'Tap a carton or select the next waiting order' : 'Find next arrival') : leads?.[i] || pods?.reason || play.topology?.buildings[i]?.reason || undefined}
						aria-pressed={selected === i || linkSlot === i}
						onmouseenter={() => { hover = i; }}
						onmouseleave={() => { if (hover === i) hover = -1; }}
						onfocus={() => { hover = i; }}
						onblur={() => { if (hover === i) hover = -1; }}
						data-pad={i}
						style:--tower-rise={localRise(receipt.fitted?.[i]?.localCpus)}
						style:left={labelLeft + 'px'}
						style:top={labelTop + 'px'}
						style:width={(disk && pods?.pending ? 150 : track ? 144 : Math.min(
									Math.max(111, 145 * floor.unit),
									floor.b.compact ? field.clientWidth * 0.43 : field.clientWidth * 0.205,
								)) + 'px'}
						onclick={(e) => screen && proof ? project() : pick ? followWindow(pick.sorter(time, cartons?.select(canvas, e))) :
							canResume ? toggle() : openMachine(i, e.detail === 0)}
						ondblclick={() => {
							// Double-clicking an app host opens its roof, like Edit roof in its fitter.
							const roof = receipt.program?.hosts.findIndex(host => host.pad === i) ?? -1;
							if (!integrated && !tool && roof >= 0 && layout[i] !== null) viewFloor(roof);
						}}
						onpointerdown={(e) => { if (!canResume) startPull(e, i); }}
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
						{#if shape === 'crane'}
							<CraneTarget camera={floor.camera} base={floor.bases[i]} left={labelLeft} top={labelTop}
								images={art.all} {play} now={time} {reduced} {tracingAddress} {onReceiver} />
							{#if screen && proof}
								<SpriteTarget camera={floor.camera} at={boothMount(floor.camera, floor.bases[i]).anchor}
									left={labelLeft} top={labelTop} art={art.all[boothArt]} frame={boothFrames[0]} />
							{/if}
						{:else if shape === 'dns' && play.addresses}
							<SpriteTarget camera={floor.camera} at={floor.camera.anchor(floor.bases[i])}
								left={labelLeft} top={labelTop} art={art.all[dnsArt]}
								frame={dnsFrame(play.addresses.resolver(time, reduced, tracingAddress))} />
						{:else if shape === 'seal' && counter}
							<SpriteTarget camera={floor.camera} at={floor.camera.anchor(floor.bases[i])}
								left={labelLeft} top={labelTop} art={art.all[sealArt]}
								frame={tryCounter ? sealFrame(-1, tryCounter.installed, false, false, false, tryCounter.ready)
									: sealFrame(counter.stroke(time, reduced, tracingAddress), counter.installed,
									counter.waiting, counter.refused, counter.selected(tracingAddress), counter.ready)} />
						{:else if shape === 'entrance' && play.addresses}
							{@const phase = reservationAt(i)?.phase}
							<SpriteTarget camera={floor.camera} at={floor.camera.anchor(floor.bases[i])}
								left={labelLeft} top={labelTop} art={art.all[entranceArt]}
								frame={entranceFrame(play.addresses.closure(i, play.flights, time, reduced, tracingAddress),
									phase !== 'starting' && phase !== 'offline' && phase !== 'unavailable', tracingAddress && play.addresses.lit(i, time))} />
						{:else if shape === 'host-bank' || shape === 'pod-press'}
							{@const pivot = floor.camera.anchor(floor.bases[i])}
							<SpriteTarget camera={floor.camera} at={pivot} left={labelLeft} top={labelTop}
								art={art.all.foundation} frame={foundationPlate} />
							{#if shape === 'host-bank'}
								<SpriteTarget camera={floor.camera} at={pivot} left={labelLeft} top={labelTop}
									art={art.all[hostBankArt]} frame={hostBankFrame(scheduled === 'depot')} />
							{:else}
								<SpriteTarget camera={floor.camera} at={pivot} left={labelLeft} top={labelTop}
									art={art.all[podPressArt]} frame={pressFrame} />
								<SpriteTarget camera={floor.camera} at={pivot} left={labelLeft} top={labelTop}
									art={art.all[podPressArt]} frame={pressHead(paired ? fleetHour : pressHour(play, i, time), play.fleet?.pressTime(time) ?? play.pace.screenAt(time), reduced)} />
							{/if}
						{:else if shape === 'vault'}
							<VaultTarget camera={floor.camera} base={floor.bases[i]} left={labelLeft} top={labelTop}
								paired={play.pair}
								images={art.all} station={play.stations[i]} pace={play.pace} now={time} {reduced} />
						{:else if shape === 'gpu' && installed !== undefined}
							<GpuTarget camera={floor.camera} base={floor.bases[i]} left={labelLeft} top={labelTop}
								images={art.all} {play} now={time} {reduced} {installed}
								tracedSlot={busySlot(followed, i, time)} />
						{:else if shape === 'instrument'}
							{@const at = floor.camera.anchor(floor.bases[i])}
							<SpriteTarget camera={floor.camera} {at} left={labelLeft} top={labelTop} art={art.all[taskArt]} frame={instrumentPlate} />
							{#if looks[i].family === 'timer'}
								<SpriteTarget camera={floor.camera} {at} left={labelLeft} top={labelTop} art={art.all[taskArt]} frame={timerCase} />
								<SpriteTarget camera={floor.camera} {at} left={labelLeft} top={labelTop} art={art.all[taskArt]}
									frame={timerReader(play.stations[i].schedule, time, reduced)} />
							{:else}
								<SpriteTarget camera={floor.camera} {at} left={labelLeft} top={labelTop}
									art={art.all[filmFor(pad) === 'otel' ? 'otel' : 'terminal']} frame={[0, 0, 136, 132, -68, -116]} />
							{/if}
						{:else if shape === 'blender'}
							<BlenderTarget camera={floor.camera} base={floor.bases[i]} left={labelLeft} top={labelTop}
								images={art.all} {play} now={time} {reduced} />
						{:else if shape === 'celery'}
							<CeleryTarget camera={floor.camera} base={floor.bases[i]} left={labelLeft} top={labelTop}
								images={art.all} {play} now={time} {reduced} />
						{:else if shape === 'broker'}
							<BrokerTarget camera={floor.camera} base={floor.bases[i]} left={labelLeft} top={labelTop}
								images={art.all} {play} now={time} {reduced} />
						{/if}
						{#if focusedJob?.log.bank?.pad === i && focusedStep}
							{@const durable = focusedJob.log.bank.durable}
							{@const at = floor.camera.anchor(floor.bases[i])}
							{@const pace = play.jobRoute?.scale ?? play.pace}
							<SpriteTarget camera={floor.camera} {at}
								left={labelLeft} top={labelTop} art={art.all[checkArt]}
								frame={checkBase(durable)} />
							{#each checkPins as pin (pin)}
								<SpriteTarget camera={floor.camera} {at} left={labelLeft} top={labelTop} art={art.all[checkArt]}
									frame={checkPinFrame(durable, focusedJob, focusedStep.stamps, pin, time, pace, reduced)} />
							{/each}
						{/if}
						<!-- Move only the name clear of the neighbouring tower or press mast. -->
						<span style:position="relative" style:left={lowerTower
							? Math.min(0, Math.round((lowerTower.x - p.x - taskFootprint.halfWidth) * floor.unit) - 42) + 'px'
							: floor.b.compact && pad.kind === 'client' && recipe ? Math.max(-40, 50 - labelLeft) + 'px' : undefined}
							>{faultPad === i
									? play.production && fault?.slip?.late && pad.kind === 'queue' ? 'Delay · ' : '× '
									: ''}{#if paired}{fleetHour ? fleetHour.pods + ' Pods running' : 'Pod press'}{:else if scheduled === 'rentals' && fleetHour}{fleetHour.ready - fleetHour.owned} rentals ready{:else if narrowSite && pad.kind === 'worker'}{pad.name.split(' ').at(-1)}{:else}{pad.name}{/if}{#if crane && addressVisit}{' · '}{addressVisit.call.cohort + 1}{/if}{#if (base || fixedUnits) && pods}
								{#if controller}
									<br />{pods.ready}/{pods.desired} ready{#if pods.starting}<br />{pods.starting} starting{/if}
								{:else}
									{' · '}{pods.ready} {pods.ready === 1 ? 'Pod' : 'Pods'} ready{#if pods.starting}{' · '}{pods.starting} starting{/if}
								{/if}
							{/if}{#if pods?.pending}<span class="pending">{#if controller}<br />{:else}{' · '}{/if}{pods.pending} pending</span>{:else if rack && used !== undefined}{' · '}{used}/{rack.capacity}{#if reservation?.waiting && sharedRack}
								<span class="pending">{' · '}{reservation.waiting.free} free</span>
							{:else if (minimum || panelSeats) && reservation}
								{#if reservation.phase === 'starting'}{' · '}Booting{:else if reservation.phase === 'idle'}{' · '}Idle{:else if reservation.phase !== 'ready'}{' · '}Offline{:else if reservation.draining}{' · '}{reservation.draining} draining{/if}
							{/if}{/if}</span
						>
						{#if paired}
							{#if fleetHour?.pending}<small class="fleet-read warn">{fleetHour.pending} waiting</small>{/if}
							{#if fleetHour?.warming}<small class="fleet-read booting">{fleetHour.warming} starting</small>
							{:else if !fleetHour?.pending}<small class="fleet-read">2 Pods = 1 lot/h</small>{/if}
						{:else if scheduled === 'rentals' && fleetHour && (fleetHour.starting || fleetHour.cooling)}
							<small class="fleet-read" class:booting={fleetHour.starting} class:cool={fleetHour.cooling}>
								{fleetHour.starting ? fleetHour.starting + ' booting' : fleetHour.cooling + ' cooling'}
							</small>
						{:else if scheduled === 'depot' && fleetHour && (fleetHour.owned || fleetHour.offline)}
							<small class="fleet-read" class:warn={fleetHour.offline}>
								{fleetHour.owned} ready{#if fleetHour.offline} · {fleetHour.offline} down{/if}
							</small>
						{:else if scheduled === 'depot' && fleetHour && receipt.calendar?.delivery}
							<small class="fleet-read booting">Due day {receipt.calendar.delivery}</small>
						{:else if play.fleet?.client === i && fleetHour}
							<small class="fleet-read" class:warn={fleetHour.served < fleetHour.wanted}>
								{fleetHour.served}/{fleetHour.wanted} {receipt.calendar?.part === 4 ? 'tank' : 'cone'} lots
							</small>
						{/if}
						{#if meter}
							<small class="totals" class:counting={meter.stroke !== undefined}
								class:blocked={!meter.connected || !meter.counter} class:tallied={meter.counted > 0}>
								<span>{meter.connected ? meter.logged + ' logged' : 'No log'}</span>
								<span>{meter.counter ? meter.counted + ' counted' : 'No counter'}</span>
								{#if meter.processing}<span>{meter.processing} in press</span>{/if}
								{#if end && meter.pending}<span>{meter.pending} pending</span>{/if}
								{#if canResume}<span>▶ Resume</span>{/if}
							</small>
						{/if}
						{#if screen && play.assembly}
							<small class="hardware">{proof ? '▶ ' : ''}Films {screened}/{play.assembly.films}</small>
						{:else if cells && projector === undefined}
							<small class="hardware">
								{#if tap}Zone {tap.zone}{tap.index >= 0 ? ' ↻' : ''}{/if}
								{#if readers?.lease?.socket.pad === i}
									· {readers.lease.socket.options[play.pins[readers.lease.index]]}
								{/if}
								{#if traffic}
									<br />{time && traffic.routed} routed{#if time && traffic.lost}{' · '}{traffic.lost} missed{/if}
								{/if}
							</small>
						{:else if pick}
							<small class="hardware">{waiting} waiting</small>
						{:else if gauge}
							{@const amount = gauge.stops[(projection?.pins ?? play.pins)[gauge.index]]}
							{@const singleLine = receipt.fitted?.[i]?.host?.assembly && !sharedRack}
							<small class="hardware" style:white-space={singleLine ? 'nowrap' : undefined}>
								{#if controller && pods}
									{#if !pods.starting || !pods.pending}{projection ? '→ ' : ''}{amount} base Pod{amount === 1 ? '' : 's'}{/if}
								{:else if base && pods}
									{projection ? '→ ' : !time ? 'Drag across · ' : ''}{amount} base Pod{amount === 1 ? '' : 's'}{#if time || projection || pods.desired !== amount}{' · '}{pods.desired} desired{/if}
								{:else}
									{projection ? '→ ' : time ? '' : singleLine ? 'Drag · ' : 'Drag across · '}{amount} {gauge.axis === 'units' ? (amount === 1 ? 'slot/' : 'slots/') + (card.sockets[gauge.index].podGauge?.unitLabel ?? 'Pod') : amount === 1 ? 'Pod' : 'Pods'}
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
						{:else if pad.controlHost !== undefined && pins.length === 1 && !details && !single}
							<small class="hardware" style:white-space="nowrap">
								<span>{card.pads[pad.controlHost].name}</span>
								<span>{card.sockets[pins[0]].options[play.pins[pins[0]]]}</span>
							</small>
						{:else if card.site && wiring && endpoint && linkSlot >= 0}
							{@const lead = fiberSlot(linkSlot, i)}
							<small class="loads" class:missed={!!play.pins[lead]}>
								{play.pins[lead] ? (narrowSite ? 'Cut' : 'Cut fiber') : 'Connect'}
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
						{#if !panelSeats && !gauge && !fixed && (!campaign || details)}<small
								>{pins.map(mounted).join(' · ')}</small
							>{/if}
					</button>
					{#if play.addresses?.log.client === i && !tool && !details && !magnify}
						{@const call = addressVisit?.call}
						{@const stored = call?.address && time < call.expires}
						<button class="address" class:missed={!end && !!call && !call.admitted && (!call.address || !!stored)}
							style:left={labelLeft + 'px'} style:top={labelTop + 21 + 'px'}
							disabled={!call} aria-pressed={tracingAddress}
							aria-label={call ? (end ? 'Watch group ' : 'Follow address for group ') + (call.cohort + 1) : 'Address cache'}
							title={end ? 'Replay this group’s route' : 'Follow this group’s address'} onclick={trackAddress}>
							<SpriteTarget camera={floor.camera} at={floor.camera.anchor(floor.bases[i])}
								left={labelLeft} top={labelTop + 21} art={art.all[clockArt]} frame={clockFrame} />
							<PixelIcon name={end ? 'Play' : 'Timer'} size={18} />
							{#if !call}Address cache
							{:else if end}Watch group {call.cohort + 1}
							{:else if !call.address}No address
							{:else if stored}{call.address} · {((call.expires - time) / 1000).toFixed(2)} s
							{:else if call.expires === call.issued}DNS → {call.address}
							{:else}Expired{/if}
							{#if call && !end}<PixelIcon name={tracingAddress ? 'ChevronLeft' : 'ChevronRight'} size={12} />{/if}
						</button>
					{/if}
					{@const serviceWait = followingJob?.waitAt(i, time) ?? queue}
					{@const paid = jobCharge?.mark.pad === i && jobStep?.tokens ? jobCharge : undefined}
					{#if !tool && !details && retry && retry.mark.pad === i && play.jobs && followingJob?.log.provider}
						{@const stop = play.jobs.nextRetryEvent(retry, time)}
						{@const pulse = play.jobs.provider(i, time)?.active + '/' + followingJob.log.provider.quota}
						{@const left = Math.ceil(retry.until - time)}
						<button class="seat-note waited retry" style:left={labelLeft + 'px'} style:top={labelTop - 21 + 'px'}
							aria-label={'Provider ' + pulse + ' calls · Retry in ' + left + ' ms · See ' + stop + ' ms'}
							title={stop < retry.until ? 'See a provider call finish' : 'See the next attempt'}
							onclick={() => seek(stop)}>{pulse} · Retry {left} ms ›</button>
					{:else if !tool && !details && paid && !(serviceWait && time < serviceWait.until!)}
						<button class="seat-note paid" style:left={labelLeft + 'px'} style:top={labelTop - 21 + 'px'}
							aria-label={'See ' + pad.name + ' spend ' + paid.tokens + ' tokens at ' + paid.from + ' ms'}
							title={'Total for ' + followingJob?.log.request.address + ' · Last charge ' + paid.tokens + ' · Rewind to charge'}
							onclick={() => rewindJob(paid.mark, paid.from)}>{jobStep?.tokens} tokens ↺</button>
					{:else if !tool && !details && bladeHost === i && bladePad >= 0 && (projection || (!queue && remaining === undefined))}
						<div class="seat-note fitting" style:left={labelLeft + 'px'} style:top={labelTop - 21 + 'px'}>
							{card.pads[bladePad].name} ·
							{#if projection}
								{@const count = card.sockets[projection.index].options[projection.pins[projection.index]]}
								{count} {count === '1' ? 'Pod' : 'Pods'}
							{:else}Drag ↔{/if}
						</div>
					{:else if !tool && !details && !projection && remaining !== undefined}
						<div class="seat-note refused" style:left={labelLeft + 'px'} style:top={labelTop - 21 + 'px'}
							title={Number(remaining.toFixed(2)) + ' ms left when refused'}>{Math.round(remaining)} ms left</div>
					{:else if !tool && !details && !projection && serviceWait && serviceWait.until !== undefined}
						{@const spent = Math.min(serviceWait.until, time) - serviceWait.at}
						<button class="seat-note waited" style:left={labelLeft + 'px'} style:top={labelTop - 21 + 'px'}
							aria-label={'See ' + pad.name + ' wait at ' + Number(serviceWait.at.toFixed(2)) + ' ms'}
							title={Number(spent.toFixed(2)) + ' ms waiting · Rewind to arrival'}
							onclick={() => rewindJob(serviceWait)}>{time >= serviceWait.until ? 'Waited ' : 'Waiting '}{Math.round(spent)} ms ↺</button>
					{/if}
					{#if hostRack && !tool && source < 0}
						<ServiceBlades {play} sheet={art.all[podArt]} camera={floor.camera} base={floor.bases[i]}
							host={hostRack} now={time} still={reduced} tracking={tracingAddress} point={pointBlade}
							preview={gaugePreview} {place} open={openMachine} />
					{/if}
					{#if cells && !tool && !details}
						{#each cells as cell}
							<button class="rack-lid"
								style:left={cell.x * floor.unit + 'px'} style:top={cell.y * floor.unit + 'px'}
								style:width={cell.width * floor.unit + 'px'} style:height={cell.height * floor.unit + 'px'}
								aria-label={'Inspect ' + pad.name + ' slot ' + (cell.slot + 1)}
								aria-pressed={spot?.pad === i && spot.slot === cell.slot}
								title="Inspect this slot or follow its current order"
								onclick={() => inspectHost(i, cell.slot)}></button>
						{/each}
					{:else if rack && minimum && !tool}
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
					{#if dispatchParts && !details && !tool}
						<div class="mounts desktop-panel machine-parts" style:--mount-x={labelLeft + 'px'}
							style:--inset={dispatchParts.length * 37 + 'px'} style:top={labelTop + (meter ? 60 : 26) + 'px'}>
							{#each dispatchParts as control (control.slot)}
								{@const down = powerCut?.slots.includes(control.slot)}
								<button title={control.help} aria-label={control.name + ' · ' + control.label}
									class:outage={down} onclick={() => place(control.slot, control.next)}>
									{control.name}<span>{down ? 'Offline' : control.label + ' ↻'}</span>
								</button>
							{/each}
						</div>
					{:else if single}
						{@const current = play.pins[pins[0]]}
						{@const next = (current + 1) % single.options.length}
						<div class="mounts desktop-panel worker-switch" style:--mount-x={labelLeft + 'px'} style:top={labelTop + 26 + 'px'}>
							<button title={single.help} aria-label={single.title + ' · ' + single.options[current] + ' → ' + single.options[next]}
								onclick={() => place(pins[0], next)}>
								{single.options[current]}{pad.controlHost === undefined ? ' slots' : ''} ↻
							</button>
						</div>
					{:else if readers?.controller === i && !details && !tool && readers.controls.length}
						<div class="mounts desktop-panel governor" style:--mount-x={labelLeft + 'px'} style:top={labelTop + controllerLabel + 'px'}>
							{#each readers.controls as control (control.index)}
								<button title={control.help} data-policy={control.index} aria-label={control.name}
									onclick={() => place(control.index, control.next)}>{control.label} ↻</button>
							{/each}
						</div>
					{/if}
					{#if gauge && !tool}
						<PodGaugeTargets {gauge} pin={play.pins[gauge.index]} {place} preview={gaugePreview} />
					{:else if panelSeats && !tool}
						<PodTargets seats={panelSeats} pins={play.pins} sockets={card.sockets} {place} />
					{/if}
					{#if streamDock && direct && !tool && onReceiver}
						<div class="mounts desktop-panel stream-controls" style:left={labelLeft + 'px'} style:top={labelTop + 21 + 'px'}>
							{#if followed}
								<button aria-label="Previous request" onclick={() => trackStream(-1)}><PixelIcon name="ChevronLeft" size={14} /></button>
							{/if}
							<button class="track-job" aria-pressed={!!followed} onclick={() => trackStream()}
								aria-label={followed ? 'Release tracked reply' : 'Follow reply'}
								title="Follow a request from the queue to its first and last tokens">
								{!followed && !tokens ? 'Track' : '#' + onReceiver.key}
								<span>{!followed && !tokens ? '#' + onReceiver.key : tokens + '/' + onReceiver.count}</span>
							</button>
							{#if followed}
								<button aria-label="Next request" onclick={() => trackStream(1)}><PixelIcon name="ChevronRight" size={14} /></button>
							{/if}
						</div>
					{:else if track && pins.length && !details}
						<FleetFittings sockets={card.sockets} slots={pins} pins={play.pins} {place}
							outage={scheduled === 'depot' ? outageAt : undefined} watch={watchWindow}
							left={labelLeft} top={labelTop + (scheduled === 'rentals' || scheduled === 'depot' ? 41 : 24)} />
					{:else if direct && pins.length && tool !== 'remove'}
						<div
							class="mounts desktop-panel"
							style:left={Math.round(p.x * floor.unit) + 'px'}
							style:top={labelTop + (slotDial ? 18 : ticketDock ? 21 : 26) + 'px'}
						>
							{#if ticketDock && !tool}
								<button class="track-job" aria-pressed={!!followingJob} onclick={trackJob}
									aria-label={followingJob ? 'Release tracked job' : 'Follow job'}
									title="Follow one job from submission to the crew’s status reply">
									{#if followingJob}
										{jobStep?.issued === undefined ? 'Crew' : (followingJob.hasPolls && observed !== 'ID' ? 'GET ' : '') + '#' + followingJob.log.key}
										<span class:failed={observed === '404' || observed === 'Failed'}>{observed === 'Completed' ? 'Done' : observed === 'ID' ? 'ID only' : observed ?? 'Waiting'}</span>
									{:else if dockNumber !== undefined}
										Track <span>#{dockNumber}</span>
									{:else}
										Track <PixelIcon name="ChevronRight" size={12} />
									{/if}
								</button>
							{/if}
							<FloorControls
								{installed} live={receipt.fitted?.[i]?.tier}
								{sample}
								reader={receipt.reader}
								{card}
								slots={pins}
								pins={play.pins}
								{place}
								compact={floor.b.compact || floor.b.w * floor.unit < 960}
							/>
						</div>
					{:else if play.migration && shelfRow && play.stations[i].diskBank && !tool && !details}
						<OwnerShelf trace={play.migration} row={shelfRow}
							destination={play.stations[i].diskBank!.destination} {time} seek={seekFloor}
							left={labelLeft} top={labelTop} />
					{:else if policies}
						<PairControls switches={policies} pair={play.pair} {time} replica={pad.kind === 'replica'}
							left={labelLeft} top={labelTop} unit={floor.unit} compact={floor.b.compact}
							pins={play.pins} sockets={card.sockets} {place} />
					{:else if pool}
						<PoolControls {pool} left={labelLeft} top={labelTop} unit={floor.unit}
							compact={floor.b.compact} split={receipt.fitted?.some(f => f.lanes === 2) ?? false}
							helping={time > 0 && play.stations[i].helping} pins={play.pins} sockets={card.sockets} {place}
							inspect={(index) => {
								if (running) seek(clock.playhead);
								selected = i;
								slot = index;
								info = true;
							}} />
					{:else if campaign && !details && !tool && pins.length === 2 &&
						(receipt.fitted?.[i]?.sendSlots !== undefined || pins.some(j => card.sockets[j].waitingRack))}
						<!-- Pair the rate and the waiting space at each end of the cable.
						     Stack at the left edge when the first bend crosses the dock apron. -->
						{@const dock = floor.b.compact && receipt.fitted?.[i]?.sendSlots !== undefined}
						{@const stack = dock && labelLeft < 110}
						<div class="mounts desktop-panel flowControls" class:stack role="group" aria-label={pad.name}
							style:--mount-x={(stack ? Math.round(labelLeft * .6) : labelLeft - (dock ? 10 : 0)) + 'px'}
							style:top={labelTop + 24 + 'px'}>
							{#each pins as index}
								{@const port = card.sockets[index]}
								{@const value = play.pins[index]}
								{@const next = (value + 1) % port.options.length}
								<button
									aria-label={port.title + ' · ' + port.options[value]}
									title={'Change to ' + port.options[next] + ' · ' + port.help}
									onclick={() => place(index, next)}>
									<span>{port.title}</span>
									<span>{port.options[value]} ↻</span>
								</button>
							{/each}
						</div>
					{:else if campaign && !details && ports[i].length && tool !== 'remove'}
						{@const multipleDials = ports[i].length > 1 && card.sockets[ports[i][0]].dial}
						<div
							class="mounts desktop-panel"
							class:aimPod={bladePad === i}
							class:singleDial={ports[i].length === 1 && card.sockets[ports[i][0]].dial}
							class:multipleDials
							class:stackedDials={multipleDials && floor.b.compact && Math.min(p.x, floor.b.w - p.x) * floor.unit < 154}
							style:--mount-x={Math.round(p.x * floor.unit + (sideDial ? -95 : innerDial ? (p.x < floor.b.w / 2 ? 101 : -101) : 0)) + 'px'}
							style:top={Math.round(labelY) + (sideDial ? -5 : innerDial ? -58 : 26) + 'px'}
						>
							{#each ports[i] as index}
								{@const port = card.sockets[index]}
								{@const value = (projection?.pins ?? play.pins)[index]}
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
											if (running) seekFloor(clock.playhead);
											selected = i;
											slot = index;
											info = true;
										}}
										>{#if port.dialLabel || innerDial}<span>{port.title}</span>{/if}{port.options[value]}</button
									>
									<button
										class="nudge"
										data-increase={index}
										aria-label={'Increase ' + port.title}
										disabled={value + 1 === port.options.length}
										onclick={() => place(index, value + 1)}>+</button
									>
								{/if}
							{/each}
						</div>
					{/if}
					{/if}
					{/if}
				{/each}
				{/if}
				{#if !tool && !details && !magnify && !panel && selected < 0 && !deckOpen}
					{#each handoffs as h (h.bay)}
						<WorkerHandoff mounted={h.bay.installed} name={h.name}
							home={card.pads[h.bay.host].name} remote={card.pads[h.awayPad].name}
							local={h.local} away={h.away}
							carry={(x, y) => carryGauge(h.bay.slot, x, y)}
							pause={() => { if (running) seek(clock.playhead); }}
							change={() => commitLocal(h.bay)} aim={side => workerAim = side} />
					{/each}
				{/if}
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
				{#if building && !running && !details && !magnify && !panel && selected < 0}
					<ConstructionTools {ghosts} switches={fittings.installed} {fitSwitch} wireOwner={focus} floor={placement?.floor ?? floor}
						base={placement?.base ?? baseFloor} play={placement?.play ?? play} {art} layout={placement?.layout ?? layout} {field} {tool}
						start={linkSlot} fiberHint={fiberGroup?.hint} choose={chooseTool} {put} {cut} {cuts} bind:cutting platforms={platformPads} tutorial={!!cue}
						placing={placement?.pad} previewOf={play.build ? previewOf : undefined} {sizedPreview} />
					{#if moduleArm && openPlatform?.entity}
						<PlatformCells camera={floor.camera} unit={floor.unit} board={floor.b} platform={openPlatform.entity}
							grid={openPlatform.grid} width={openPlatform.size.width} name={moduleArm.name} block={moduleArm.block}
							quarter={moduleTurn} onfit={fitCell} />
					{/if}
					{#if play.topology && !details && !magnify}
						<!-- A fiber that carries nothing says why where it crosses the floor. -->
						{#each play.topology.cables as cable (cable.a + '/' + cable.b)}
							{@const a = floor.positions[padOf(play.build!, cable.a)]}
							{@const b = floor.positions[padOf(play.build!, cable.b)]}
							{#if !cable.carries && a && b}
								<span class="idle-fiber" role="note" title={cable.reason} aria-label={cable.reason}
									style:left={(a.x + b.x) / 2 * floor.unit + 'px'} style:top={((a.y + b.y) / 2 - groundOffset) * floor.unit + 'px'}>?</span>
							{/if}
						{/each}
					{/if}
				{/if}
				{#if pull && pull.to < 0 && floor.positions[pull.from]}
					{@const p = floor.positions[pull.from]}
					<CableLead from={{ x: p.x * floor.unit, y: (p.y - groundOffset) * floor.unit }} to={pull} />
				{/if}
			{:else}<span class="loading">{hint || 'Fitting machines…'}</span>{/if}
		</div>
	</div>
	{#if receipt.calendar && fleetChange && fleetPanel && !magnify}
		<section class="window fleet-pane desktop-panel desktop-window" tabindex="-1" bind:this={fleetPane}
			aria-label={card.pads[fleetPad]?.name ?? 'Crew orders'} {@attach dragWindow({ key: 'crew-orders' })}>
			<TitleBar title={card.pads[fleetPad]?.name ?? 'Crew orders'} icon="Users" onclose={closeFleet} />
			{#key fleetPanel}
				<FleetPlan selected={fleetPanel} calendar={receipt.calendar} {forecast} {selectForecast}
					sockets={card.sockets} slots={play.pinsByPad[fleetPad] ?? []} pins={play.pins}
					change={fleetChange} passed={play.passed} onindex={place} {seek} close={closeFleet} />
			{/key}
		</section>
	{/if}
	{#if play.dispatch && !magnify && !deckOpen}
		<section class="window dispatch-strip desktop-panel desktop-window" hidden={selected >= 0 || ordersHidden} bind:this={dispatchPane} aria-label="Order routes"
			style:--unit={floor.unit + 'px'} {@attach dragWindow({ key: 'order-routes' })}>
			<TitleBar title="Order routes" icon="Route" onclose={() => (ordersHidden = true)} closeLabel="Hide order routes" />
			{#key shift}
				<DispatchBoard {play} {art} {time} {layout} {previous} focus={dispatchFocus} missing={missingDispatch}
					selected={dispatchLane} onselect={selectLane} onindex={place} onwatch={followWindow}
					follow={followStation} locate={locateDispatch} seek={seekFloor} />
			{/key}
		</section>
	{:else if owners && !magnify && !deckOpen}
		<section class="window dispatch-strip desktop-panel desktop-window" hidden={selected >= 0 || ordersHidden} bind:this={dispatchPane}
			aria-label="Blueprint routes" style:--unit={floor.unit + 'px'} {@attach dragWindow({ key: 'blueprint-routes' })}>
			<TitleBar title="Blueprint routes" icon="Route" onclose={() => (ordersHidden = true)} closeLabel="Hide blueprint routes" />
			{#key shift}
				<OwnerOrders {play} {time} {previous} focus={watchRead} missing={missingRead} onwatch={followRead}
					seek={seekFloor} locate={revealShelves} clear={clearRead} />
			{/key}
		</section>
	{/if}
	{#if pressLine && play.assembly && !magnify && !deckOpen && selected < 0}
		{@const pods = podState(pressLine.controller)}
		{@const host = reservationAt(pressLine.rack)}
		<section class="window assembly-controls desktop-panel desktop-window" aria-label="Worker line" bind:this={workerLine}
			hidden={ordersHidden} {@attach dragWindow({ key: 'worker-line' })}>
			<TitleBar title="Worker line" icon="Workflow" onclose={() => (ordersHidden = true)} closeLabel="Hide worker line" />
			{#if spot}<SlotDetail {spot} {time} inspect={inspectHost} onreader={followWindow} />{/if}
			<div class="row">
				{#if projection}
					<span>Release to apply · {pods?.ready ?? 0} ready</span>
				{:else if readerFocus && play.reads}
					<span>{time && play.reads.recorded}/{time && play.reads.answered} replies logged</span>
					<span>{time && play.reads.rejected} refused</span>
				{:else if time && pods?.blocked?.by === 'taint'}
					<span>Reserved host · Job needs a toleration</span>
				{:else if time && pods?.blocked?.by === 'gpu'}
					<span>Free CPU slots can’t run a GPU Pod</span>
				{:else if time}
					{#if projector !== undefined}
						<span>{time && play.stations[pressLine.broker].line.depth} queued</span>
					{:else}
						<span>{pods?.ready ?? 0} ready</span>
						{#if pods?.starting}<span>{pods.starting} starting</span>{/if}
					{/if}
					{#if moving}<span>{moving} moving</span>{/if}
					<span>{working} working</span>
					<span>{shipped} shipped</span>
				{:else}
					<span>Drag stamps or tap a machine</span>
				{/if}
				{#if !readerFocus && host?.waiting}<span>Needs {host.waiting.units} · {host.waiting.free} free</span>{/if}
				{#if projector !== undefined && time}
					<button onclick={locateWorker}>Locate ↑</button>
				{/if}
			</div>
			{#if readerFocus && play.reads}
				<ReadTrip trace={play.reads} focus={readerFocus} {time} {previous} onreader={followWindow} />
				<button class="follow-order" onclick={() => play.assembly && followWindow(play.assembly.inspect(lastKit ?? play.assembly.current, time))}>
					{lastKit ? 'Back to ' + kitLabel(lastKit) : 'Browse packages'}
				</button>
			{:else}
				<AssemblyTrip {play} {time} onwatch={followWindow} focus={kitFocus} {previous} recovery={projector !== undefined} />
				{#if play.reads && lastRead}
					{@const back = lastRead}
					<button class="follow-order" onclick={() => play.reads && followWindow(play.reads.point(back, time))}>
						Back to Read {back.index + 1}
					</button>
				{:else if play.reads && time >= play.reads.visits[0].at}
					{@const trace = play.reads}
					{@const issue = trace.issue ?? trace.unlogged[0] ?? trace.failures[0]}
					{@const problem = issue && trace.stop(issue) <= time ? issue : undefined}
					<button class="follow-order" onclick={() => followWindow(problem
						? trace.point(problem, trace.stop(problem)) : trace.point(trace.current, time))}>
						{problem?.logged === false ? 'Missing log' : problem ? 'Missed read' : 'Blueprint'} · Read {(problem ?? trace.current).index + 1}
					</button>
				{/if}
			{/if}
		</section>
	{/if}
	{#if readers && !magnify && !deckOpen && selected < 0}
		<ReaderLine {play} {time} {spot} {previous} focus={readerFocus} hasLease={!!readers.lease}
			onreader={followWindow} onindex={place} seek={seekFloor} inspect={inspectHost} />
	{/if}
	{#if !integrated && selected >= 0}{@render fitting()}{/if}
	{#if openPlatform}
		<PlatformWindow name={card.pads[openPlatform.pad]?.name ?? 'Server platform'} pad={openPlatform.pad} size={openPlatform.size}
			grid={openPlatform.grid} modules={moduleChoices} armed={moduleArm?.id} bind:tab={platformTab} issue={platformIssue}
			sqlite={!!openPlatform.building.sqlite} onsqlite={fitSqlite} onarm={armModule} onresize={resizeOpenPlatform} onwatch={watchPlatform} onremove={removePlatform} onclose={closePlatform} />
	{/if}
	{#snippet fitting()}
		<PartFitter
			{aiming} {art} {at} {bay} {building} {card} {contacts} {control} {cue} {dispatches}
			{dispatchFocus} {integrated} {keyedTable} {layout} {linkedTool} {machineStops} {opened}
			{operable} {operations} {play} {projector} {readers} {receipt} {selected} {socket} {tableRows}
			{time} {choiceStyle} {chooseTool} {closeParts} {entryText} {fit} {focus} {inspectHost} {jump}
			{podState} {seekFloor} {selectLocal} {viewFloor} bind:bench bind:carrying bind:hover bind:info
			bind:linkSlot bind:slot
		/>
	{/snippet}
	<section class="controls desktop-panel" class:game-keys={!campaign} class:window={!campaign} class:desktop-window={!campaign} class:empty={campaign && !hint && !details}>
		{#if !campaign}<div class="transport">{@render transport()}</div>{/if}
		{#if hint}<p role="alert">{hint}</p>{/if}
		{#if end && !campaign && !card.site && !card.cargo}
			{@render verdict()}
		{/if}
		{#if !campaign && !card.cargo && stamp}<p class="bench-reading">{entryText(stamp)}</p>{/if}
		{#if details}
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
	{@render chapterMenu()}
	<GameWindow title={'Customers · ' + timestamp(time)} icon="Users" open={panel === 'clients'}
		{dismiss} closeLabel="Close customers">
		{#if panel === 'clients' && receipt.clients}
			<ClientInspector people={clientsAt(receipt.clients, play.uplink && !stepped && time === 0 ? -Infinity : time, highlighted)} bind:selection={clientFocus}>
				{#snippet children(person)}
					{@const kit = play.assembly?.forCustomer(person.sourceVisit)}
					{@const offer = play.uplink?.forCustomer(person.sourceVisit)}
					{#if offer}
						<button class="follow-kit" onclick={() => { dismiss(); followTrip(offer); }}>
							Follow {offer.action} at {offer.request.at} ms ↗
						</button>
					{:else if kit}
						<button class="follow-kit" onclick={() => followCustomerKit(kit)}>Follow kit #{kit.key} ↗</button>
					{/if}
				{/snippet}
			</ClientInspector>
		{/if}
	</GameWindow>
	<GameWindow title={shift.chapter} icon={lesson ? 'BookOpen' : 'Crosshair'} open={panel === 'intro'} remember={false} {dismiss}
		closeLabel={lesson ? 'Start the tutorial' : 'Start'} dismissOnBackdrop={false}>
		{#if panel === 'intro'}
			<div class="intro">
				{#if lesson}<p class="intro-tip" role="note">Hit × to start the tutorial.</p>{/if}
				{#if shift.premise}<p>{shift.premise}</p>{/if}
				<h3>Goals</h3>
				<ol class="intro-goals">
					{#each goals as s}
						{@const done = completed.includes(s.key)}
						<li class:done class:current={s === shift}>
							<span class="mark" aria-label={done ? 'Passed' : s === shift ? 'Current goal' : undefined}
								>{done ? '✓' : s === shift ? '▸' : ''}</span><span>{s.followup ?? s.card.brief}</span>
						</li>
					{/each}
				</ol>
			</div>
		{/if}
	</GameWindow>
	<GameWindow
		title={shift.chapter + ' · Goal ' + card.goal}
		icon={panel === 'targets' ? 'Crosshair' : 'Receipt'}
		size={panel === 'receipts' && campaign && magnify ? 'large' : 'standard'}
		open={panel === 'receipts' || panel === 'targets'}
		{dismiss}
		closeLabel={panel === 'targets' ? 'Close targets' : 'Close receipts'}
	>
		{#if panel === 'targets'}
			<small>Goal {card.goal} of {shift.total} · {shift.followup ?? card.title}</small>
			<p>{card.brief}</p>
			{#if card.site}<p>Connect two machines with Fiber. To share a trunk, select a machine with multiple links and place a Switch for up to {fiberPitchLimit - 1} branches or Fabric for up to {fabricBranches}. Remove restores the direct runs. Timing, capacity and rent stay the same.</p>{/if}
			{#if card.site && end && play.passed}<p>{card.lesson}</p>{/if}
			<h3>Shipment targets</h3>
			{#if end && previous}
				<div class="run-legend"><span>Previous</span><PixelIcon name="ArrowRight" />This run</div>
			{/if}
			{#each receipt.checks as c, i}
				{@const visible = end || (c.dueAt !== undefined && time >= c.dueAt)}
				<div class="metric">
					<div class="test" class:missed={visible && !passes(c)}>
						<PixelIcon name={c.bill || c.unit?.includes('$') || c.unit === 'cr' ? 'Coins' : c.resource === 'cpu' ? 'Cpu' : c.resource === 'origin' ? 'Database' : c.unit === 'ms' || c.unit === 's' ? 'Timer' : 'Crosshair'} size={18} />
						<span
							>{goalText(c)}{#if end && c.bill}<small class="bill">{c.bill.text}</small>{/if}</span
						>
						{#if visible}
							{@const before = previous?.checks[i]}
							<b>
								{#if before}{before.unmeasured ?? measure(before)} → {/if}
								{#if c.unmeasured}{c.unmeasured}{:else}{measure(c)} {passes(c) ? '✓' : '×'}{/if}
							</b>
						{/if}
					</div>
					{#if visible}<TargetMeter check={c} before={previous?.checks[i]} />{/if}
				</div>
			{/each}
			{#if shift.premise}
				<details class="context"><summary>Scenario brief</summary><p>{shift.premise}</p></details>
			{/if}
		{/if}
		{#if panel === 'receipts'}
			{#if campaign && !card.site}<div class="live-receipt">{@render briefPanel()}</div>{/if}
			<h3>{receiptStream?.label ?? 'Receipts'} · tap to replay</h3>
			{#if receiptStream}<p>{streamReading(receiptStream, time, card.pads)}</p>{/if}
			{#each campaign ? receipt.marks.slice(0, at + 1) : receipt.marks as m, i}
				{#if !receiptStream || m.key === receiptStream.key}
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
				{/if}
			{/each}
		{/if}
	</GameWindow>
	{#if !card.site}
		<GameWindow title={play.passed ? 'Goal passed' : 'Goal missed'} icon={play.passed ? 'Check' : 'X'}
			tone={play.passed ? 'success' : 'warning'} open={panel === 'result'} remember={false} {dismiss} closeLabel="Close result">
			{#if panel === 'result' && end}
				{@render verdict()}
				<div class="row result-actions">
					{#if play.passed && next && unfinished}
						<button class="advance" title={next.card.title} onclick={() => open(next, true)}>Next {nextLabel} →</button>
					{/if}
					{#if at >= 0}<button onclick={receipts}><PixelIcon name="Receipt" size={16} />Receipts</button>{/if}
					<button onclick={targets}><PixelIcon name="Crosshair" size={16} />Goal details</button>
				</div>
			{/if}
		</GameWindow>
	{/if}
</main>
{/if}

{#snippet chapterMenu()}
	<ChapterMenu
		{campaign} {card} {cleared} {completed} {groups}
		{layouts} {panel} {previousShift} {reusable} {searching} {shift}
		{stored} {unfinished} {yard} {dismiss} {open} {restart} {targets}
		bind:rank bind:search
	/>
{/snippet}

<style>
	main.loadingBoard { visibility: hidden; }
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
	.flight .machine {
		max-width: 145px;
		color: var(--lunar-text);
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
	.flight .machine.reader.outage { text-decoration: none; }
	.flight .machine.reader.outage > span { text-decoration: line-through; }
	.flight .machine.outage {
		color: var(--lunar-muted);
		text-decoration: line-through;
		border-style: dashed;
	}
	.flight .machine.bladeHost { color: var(--lunar-mint); }
	/* Keep both sockets still and the casting visible as it crosses the
	   space occupied by the switches on a narrow platform. */
	.field.lifting :is(.mounts, .seat-note, .machine) { visibility: hidden; }
	.flight .seat-note {
		position: absolute;
		z-index: 3;
		transform: translateX(-50%);
		white-space: nowrap;
		font: var(--game-label);
		padding: 1px 5px;
		color: var(--lunar-mint);
		background: var(--lunar-panel);
		border: 1px solid var(--lunar-rim);
		pointer-events: none;
	}
	.flight .seat-note.refused { color: var(--lunar-coral); }
	.flight .seat-note.waited { color: #ffdf9d; }
	.flight button.seat-note { cursor: pointer; pointer-events: auto; }
	.flight button.seat-note:is(:hover, :focus-visible) { border-color: currentColor; }
	.flight .mounts.aimPod button { border-color: var(--lunar-mint); }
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
		left: var(--mount-x, auto);
		width: max-content;
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: 2px;
	}
	/* Keep both controls in reach at the edge of the field. One dial
	   spans up to 30 + 2 + 85 + 2 + 30 CSS pixels. */
	.mounts.singleDial,
	.mounts.flowControls,
	.mounts.multipleDials {
		--inset: 78px;
		left: clamp(var(--inset), var(--mount-x), 100% - var(--inset));
		/* The neighbouring machine's transparent inspection area may
		   overlap the visible button on a narrow deck. */
		z-index: 1;
	}
	/* Stack the two dials beside the deck edge on a compact floor.
	   Wide floors have room for one row below the host. */
	.mounts.multipleDials:not(.stackedDials) {
		--inset: 154px;
	}
	.mounts.stackedDials {
		display: grid;
		grid-template-columns: repeat(3, auto);
	}
	.mounts button {
		display: flex;
		padding: 2px 6px;
		align-items: center;
		justify-content: center;
		min-height: 34px;
		min-width: 36px;
		background: var(--lunar-inset);
	}
	.stream-controls { z-index: 1; }
	.stream-controls button:not(.track-job) {
		height: 42px;
		padding: 0;
		border: 0;
		background: var(--lunar-raised);
		color: var(--lunar-light);
	}
	.stream-controls button:is(:hover, :focus-visible) { border-color: var(--lunar-mint); }
	.mounts button.track-job {
		height: 42px;
		font: var(--game-label);
		color: var(--lunar-light);
		border: 1px solid var(--lunar-rim);
		gap: 2px;
		min-width: 66px;
	}
	.mounts button.track-job:has(span) {
		flex-direction: column;
		font-size: 12px;
		line-height: 1.15;
	}
	.track-job span { color: var(--lunar-light); }
	.track-job span.failed { color: var(--lunar-coral); }
	.mounts button.track-job:is(:focus-visible, :hover, [aria-pressed=true]) {
		border-color: var(--lunar-mint);
		color: var(--lunar-mint);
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
	.mounts.flowControls {
		display: grid;
		grid-template-columns: 62px 78px;
		gap: 3px;
	}
	.mounts.flowControls.stack { --inset: 44px; grid-template-columns: 80px; }
	.flight .mounts.flowControls button {
		min-height: 44px;
		flex-direction: column;
		gap: 2px;
		padding: 1px;
		font-size: 11px;
		line-height: 1.2;
	}
	.flowControls button span + span { color: var(--lunar-mint); }
	.good {
		color: var(--lunar-mint);
	}
	.transport button {
		min-height: 36px;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 7px;
	}
	.people { display: inline-flex; gap: 6px; align-items: center; justify-content: center; padding: 5px 8px; }
	.flight header {
		padding: 0;
		border: 0;
	}
	.flight .compact header {
		background: var(--desktop-title);
		gap: 3px;
		padding: 3px 3px 3px 6px;
	}
	.flight .compact header h1 { color: white; }
	.flight .compact header button {
		border: 1px solid;
		border-color: var(--desktop-bevel);
		background: var(--lunar-panel);
		color: black;
	}
	.flight .compact header button:is(:hover, :focus-visible, [aria-pressed=true]) {
		background: white;
		color: var(--desktop-title);
	}
	.flight .console button:hover { background-color: var(--lunar-inset); }
	@media (max-width: 740px) {
		.flight h1 {
			overflow-wrap: anywhere;
		}
		.flight .mounts button {
			min-height: 38px;
		}
	}
	main.above {
		display: flex;
		flex-direction: column;
	}
	.above .transport,
	.above header {
		order: -2;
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
	header,
	.row,
	.test {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	header {
		padding-bottom: 9px;
		border-bottom: 2px solid var(--lunar-track);
	}
	header,
	.test {
		justify-content: space-between;
	}
	button {
		font: var(--game-label);
		background: var(--lunar-raised);
		color: var(--lunar-light);
		border: 0;
		padding: 2px 5px;
	}
	button {
		cursor: pointer;
	}
	.follow-kit { min-height: 44px; }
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
	.title,
	.slip p {
		flex: 1;
	}
	small {
		font: var(--game-label);
		color: var(--lunar-muted);
	}
	.stage {
		position: relative;
	}
	.machine.mountedHost {
		max-width: min(135px, 32vw);
	}
	.flight .address {
		position: absolute;
		transform: translateX(-50%);
		box-sizing: border-box;
		width: 138px;
		min-height: 34px;
		padding: 3px;
		gap: 5px;
		background: var(--lunar-panel);
		font: var(--game-label);
		color: var(--lunar-light);
		z-index: 1;
	}
	.flight .address[aria-pressed=true] {
		border-color: var(--lunar-mint);
	}
	.flight .address.missed {
		color: var(--lunar-coral);
	}
	.machine.mountedHost:before {
		pointer-events: none;
	}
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
	.intro { display: grid; gap: 8px; }
	.intro p,
	.intro h3,
	.intro ol { margin: 0; }
	.intro h3 { font: var(--game-label); }
	.intro-goals { display: grid; gap: 4px; padding: 0; list-style: none; }
	.intro-goals li { display: flex; gap: 6px; color: var(--lunar-muted); }
	.intro-goals .mark { flex: none; width: 1.2em; }
	.intro-goals .done { color: var(--lunar-mint); }
	.intro-goals .current { color: inherit; font-weight: bold; }
	/* A balloon under the title bar, pointing up at the close button. */
	.intro-tip {
		position: relative;
		justify-self: end;
		margin-top: 4px !important;
		padding: 4px 8px;
		border: 1px solid #000;
		background: #ffffe1;
		color: #000;
		font: var(--game-label);
	}
	.intro-tip::before,
	.intro-tip::after {
		content: '';
		position: absolute;
		right: 8px;
		border: 7px solid transparent;
		border-top: 0;
	}
	.intro-tip::before { top: -8px; border-bottom: 8px solid #000; }
	.intro-tip::after { top: -7px; border-bottom: 8px solid #ffffe1; }
	/* The open floor fills the screen behind the panels. The field moves under it. */
	.flight .stage.open {
		position: absolute;
		inset: 0;
		width: auto;
		margin: 0;
		overflow: hidden;
		touch-action: none;
	}
	.flight:has(.stage.open) .console { z-index: 2; }
	.stage.open .field { position: absolute; }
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
		background: var(--lunar-inset);
		border: 1px solid #746142;
	}
	.router-core {
		position: absolute;
		width: 44px;
		height: 44px;
		transform: translate(-50%, -50%);
		background: transparent;
		border: none;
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
		color: var(--lunar-text);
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
	.flight .machine.podInstrument {
		max-width: min(36vw, var(--instrument-width, 36vw));
		width: max-content !important;
		text-decoration: none;
	}
	.flight .machine.podInstrument > span {
		display: block;
		white-space: normal;
		text-wrap: balance;
	}
	.flight .machine.podInstrument .pending { white-space: normal; }
	.flight .machine.fleetLabel,
	.flight .machine .fleet-read { white-space: nowrap; }
	.flight .machine .fleet-read { display: block; font: var(--game-label); color: #adf1be; }
	.flight .machine .fleet-read.warn { color: #ff9e89; }
	.flight .machine .fleet-read.cool { color: #a7d6ef; }
	.flight .machine .fleet-read.booting { color: #ffda8b; }
	.machine .totals {
		display: grid; justify-content: center; font: var(--game-label); font-size: 12px;
		color: var(--lunar-sand); white-space: nowrap;
	}
	.totals.tallied span:nth-child(2) { color: var(--lunar-mint); }
	.totals.blocked,
	.totals.counting span:nth-child(3) { color: #ffe08b; }
	.machine small.hardware:not(.pending) {
		color: var(--lunar-cyan);
	}
	.hardware span + span:before {
		content: ' · ';
	}
	.machine.fixed {
		background: var(--lunar-glass);
		color: var(--lunar-muted);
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
	.mounts.governor {
		left: clamp(109px, var(--mount-x), 100% - 109px);
		z-index: 2;
	}
	.mounts.worker-switch {
		left: clamp(52px, var(--mount-x), 100% - 52px);
		z-index: 2;
	}
	.mounts.machine-parts {
		left: clamp(var(--inset), var(--mount-x), 100% - var(--inset));
		z-index: 2;
	}
	.mounts.machine-parts button {
		display: block;
		font-size: 11px;
		min-height: 44px;
		width: 72px;
		padding: 1px;
	}
	.mounts.machine-parts span { display: block; }
	.mounts.machine-parts button.outage { color: var(--lunar-coral); }
	.fleet-pane {
		flex: none;
		box-sizing: border-box;
		width: min(calc(100% - 2 * var(--desktop-gap)), 840px);
		margin: 4px auto;
	}
	.dispatch-strip {
		flex: none;
		box-sizing: border-box;
		margin: 0 auto;
		width: min(calc(100% - 2 * var(--desktop-gap)), 928px);
	}
	.mounts.worker-switch button,
	.mounts.governor button {
		font-size: 11px;
		padding: 3px;
		min-width: 44px;
		min-height: 44px;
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
	.row {
		flex-wrap: wrap;
		gap: 6px;
	}
	.controls {
		margin: 10px 0;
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
	.workbench .console > header {
		background: var(--desktop-title);
		color: white;
		padding: var(--ui-seam) var(--ui-gap);
		border: 0;
	}
	.workbench .console { max-width: 900px; }
	.workbench .console > header h1 { margin: 0; color: inherit; }
	.workbench .machine:not(.here, .miss, .active, .destination, .outage, :hover, :focus-visible) {
		background: transparent;
		border-color: transparent;
	}
	.workbench .controls { margin-block: var(--ui-gap); }
	.workbench .transport {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--ui-gap);
	}
	.workbench .transport button { display: grid; place-items: center; }
	.workbench *:is(:global(.bench-target), .transport button, :global(.stepper button), :global(.comparison button), header button) {
		min-width: var(--ui-key-height);
		min-height: var(--ui-key-height);
		padding: var(--ui-key-padding);
	}
	.bench-reading { margin: var(--ui-gap) 0 0; }
	.run-legend { display: flex; align-items: center; gap: 6px; justify-content: end; font: var(--game-label); }
	.run-legend span { color: var(--lunar-muted); }
	.test > span { flex: 1; }
	.test b { text-align: right; }
	.context summary { cursor: pointer; padding-block: 3px; font: var(--game-label); color: var(--lunar-sand); }
	.metric { padding-block: 4px; }
	.entry {
		background: transparent;
		border: 1px solid transparent;
		text-align: left;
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
	.reading { flex: 1; }
	.reading :global(svg) { vertical-align: middle; }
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
		main {
			padding: 6px 1vw;
			font-size: 14px;
		}
		header {
			gap: 5px;
		}
		h1 {
			font-size: 17px;
		}
		button,
		.slip button {
			font-size: 12px;
			padding: 7px 6px;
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
	}
	.flight {
		isolation: isolate;
		position: relative;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		max-width: none;
		--dock: 46px;
		height: calc(100dvh - var(--dock));
		padding: var(--desktop-gap) 0 0;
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
	.assembly-controls {
		flex: none;
		box-sizing: border-box;
		margin: 0 auto;
		width: min(calc(100% - 2 * var(--desktop-gap)), 390px);
		padding: 4px;
		font: var(--game-label);
		font-size: 12px;
	}
	.assembly-controls .follow-order {
		width: 100%;
		min-height: 44px;
		font: inherit;
		margin-top: 4px;
	}
	.assembly-controls .row {
		/* Leave two lines for a pending reservation. A preview must never
		   slide the neighboring stamp under a stationary pointer. */
		min-height: 40px;
		line-height: 17px;
		justify-content: space-around;
		flex-wrap: wrap;
		gap: 3px;
	}
	.roof {
		width: min(calc(100% - 2 * var(--desktop-gap)), 1360px);
		margin: auto;
	}
	@media (max-width: 665px) {
		/* The roof grows with the tools on phones. Open Call below
		   the deck without moving the socket under the player's finger. */
		.roof { margin-block-start: 0; }
	}
	.flight.programming .stage {
		position: absolute;
		top: 0;
		height: 0;
		overflow: clip;
	}
	.programming .field { visibility: hidden; }
	@media (min-width: 960px) {
		.flight.programming .console.compact { position: absolute; }
		.flight.programming .roof { padding-top: 36px; }

	}
	.flight .console {
		flex: none;
		box-sizing: border-box;
		position: relative;
		z-index: 2;
		margin-inline: auto;
		width: min(calc(100% - 2 * var(--desktop-gap)), 1220px);
	}
	.flight .console.compact {
		width: min(calc(100% - 2 * var(--desktop-gap)), 382px);
		margin: 0 var(--desktop-gap);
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
	@media (min-width: 560px) and (max-width: 899px) and (max-height: 520px) {
		/* Keep the followed crew and its stops together while the player
		   scrolls between the two rows of machines. Close restores the goal. */
		.flight .compact:not(.collapsed):has(:global(.addressWatch), :global(.jobWatch)) {
			position: sticky;
			top: 0;
			width: calc(100% - 16px);
			margin-inline: auto;
			padding: 3px 6px;
		}
		.compact:not(.collapsed):has(:global(.addressWatch), :global(.jobWatch)) header {
			display: none;
		}
	}
	.controls.empty {
		display: none;
	}
	.flight .machine.quiet:not(:hover, :focus-visible, .here, .miss, .active, .outage) {
		color: transparent;
		background: transparent;
		border-color: transparent;
		box-shadow: none;
		outline-color: transparent;
	}
	.flight .controls {
		box-sizing: border-box;
		width: min(calc(100% - 2 * var(--desktop-gap)), 1080px);
		margin: 4px auto;
		position: relative;
		flex: none;
	}
	.flight .controls .slip {
		background: var(--lunar-panel);
		padding: 6px;
	}
	/* The center building tools share the bottom strip with playback. */
	.flight::before {
		content: '';
		position: fixed;
		inset: auto 0 0;
		height: 46px;
		box-sizing: border-box;
		border-top: 2px solid white;
		background: var(--desktop-face);
		pointer-events: none;
		z-index: 2;
	}
	@media (max-width: 810px) {
		.flight::before { height: 48px; }
	}
	.flight .transport {
		position: fixed;
		inset: auto var(--desktop-gap) var(--ui-seam);
		display: flex;
		align-items: center;
		justify-content: space-between;
		pointer-events: none;
		z-index: 5;
	}
	.flight .transport button {
		min-width: 36px;
		padding: 0 var(--ui-gap);
		height: 100%;
		background: var(--lunar-panel);
	}
	.flight .transport button:enabled:hover {
		background: var(--lunar-inset);
		color: var(--desktop-title);
	}
	.flight .transport button:active,.flight .compact header button:active { border-color: var(--desktop-pressed); }
	@media (min-width: 960px) and (pointer: fine) {
		.flight .compact header {
			padding: var(--ui-seam) var(--ui-seam) var(--ui-seam) var(--ui-gap);
			gap: var(--ui-seam);
		}
		.flight .compact header button {
			min-width: var(--ui-key-height);
			min-height: var(--ui-key-height);
			padding: var(--ui-key-padding);
			gap: var(--ui-gap);
		}
		.flight .compact header button.people {
			padding-inline: var(--ui-seam);
		}
		.flight { --dock: var(--ui-bar-height); }
		.flight::before { height: var(--ui-bar-height); }
		.flight .transport { bottom: var(--ui-bar-inset); }
		.flight .transport button {
			min-width: var(--ui-tool-size);
			min-height: var(--ui-tool-size);
			padding: var(--ui-key-padding);
			gap: var(--ui-seam);
		}
	}
	@media (max-width: 940px) {
		.flight .transport button {
			min-width: 33px;
			padding: 4px;
		}
	}
	@media (max-width: 810px) {
		.flight { --dock: 48px; }
		.flight.constructing { --dock: 92px; }
		.flight.constructing.pairedDials {
			--dock: 62px;
		}
		.flight .stage {
			width: 100%;
		}
	}
	@media (max-width: 380px) and (max-height: 760px) {
		/* Keep both capacity buttons visible under a two-line receipt.
		   The six promise lamps can pack tighter than a touch control. */
		.flight.constructing.pairedDials {
			--dock: 55px;
			padding-top: 4px;
		}
	}
	@media (max-width: 500px) {
		/* Give the drawer title its own line. Keep the evidence and its
		   tabs with the tray, ahead of the longer mission text. */
		.flight .console:has(:global(.magnify)) header { flex-wrap: wrap; }
		.flight .console:has(:global(.magnify)) .title { flex-basis: 100%; }
		.flight .transport button {
			min-width: 32px;
			padding: 3px;
		}
	}
	@media (max-width: 365px) {
		.flight .transport button {
			min-width: 28px;
			padding: 1px;
		}
	}
	/* Keep the scrubber and Finish inside the viewport even with both
	   fractional speed and a five-digit clock reading. */
	@media (max-width: 385px) {
		.flight .transport:has(:global(.order-jump)) button { min-width: 28px; padding-inline: 1px; }
	}
	@media (max-width: 340px) {
		main.flight {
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
	.expanse header,
	.site-result,
	.mission {
		display: flex;
		align-items: center;
		gap: 6px;
		border: 0;
		padding: 0;
	}
	.expanse h1 { font: var(--game-reading); color: var(--lunar-light); }
	.expanse .console button { font: var(--game-label); padding: 6px; }
	.expanse .mission { color: var(--lunar-mint); background: var(--lunar-selected); }
	/* Keep the deck still as deadlines and late uploads replace the brief. */
	.cut-slot { display: grid; align-items: center; font: var(--game-label); }
	.cut-slot > * { grid-area: 1 / 1; }
	.cut-slot > span { padding-block: 8px; }
	.cut-slot > span:has(+ .live-cuts) { visibility: hidden; }
	.live-cuts { display: flex; align-items: center; gap: 6px; }
	.idle-fiber {
		position: absolute; z-index: 2; transform: translate(-50%, -50%);
		width: 16px; height: 16px; display: grid; place-items: center;
		font: var(--game-label); font-size: 11px; line-height: 1;
		color: var(--lunar-sand); background: var(--lunar-panel);
		border: 1px solid var(--lunar-edge); cursor: help;
	}
	.live-cuts > span { padding-inline: 8px; }
	.expanse .logbook { display: flex; align-items: center; }
	/* A neighbouring disabled label must never intercept a fiber tap.
	   Keep the sprite layer visible while clearing its nameplate. */
	.expanse .patching .machine:disabled { pointer-events: none; }
	.expanse .patching .machine:disabled > :is(span,small),
	.expanse .patching .mounts { visibility: hidden; }
	.expanse .machine {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0;
		max-width: max(44px, calc(176 * var(--art-unit)));
	}
	.expanse .machine:before { height: calc(153 * var(--art-unit)); }
	.expanse .machine > span,
	.expanse .machine .loads {
		background: var(--lunar-glass);
		padding: 2px 4px;
		width: max-content;
		margin-inline: auto;
	}
	.expanse .machine > span,
	.expanse .machine .loads {
		max-width: 100%;
		white-space: normal;
	}
	.expanse .machine .loads { margin-top: 3px; }
	.expanse .machine .loads.missed,
	.expanse .machine span.missed { color: #ff9e89; }
	.expanse .mounts button { min-height: 28px; }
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
	/* Open campaign floors: the floor fills the window and every panel
	   floats above it. Nothing here takes part in layout, so opening,
	   closing or resizing a panel never moves the floor. */
	main.flight.overlay {
		position: fixed;
		inset: 0;
		height: auto;
		padding: 0;
		display: block;
		overflow: hidden;
		pointer-events: none;
	}
	main.flight.overlay::before { display: none; }
	main.flight.overlay > :global(:not(.transport)) { pointer-events: auto; }
	.flight.overlay .stage.open { inset: 0; }
	/* A narration without a control floats over the top of the floor. */
	.flight.overlay > :global(.prompt[data-tool-cue]:not(.floating)) {
		position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 6;
		width: max-content; max-width: min(420px, calc(100vw - 32px));
		border: 1px solid #222; background: var(--tooltip-paper);
	}
	.flight.overlay > :global(.prompt[data-tool-cue]:not(.floating) > span) {
		padding: 6px 9px; color: var(--lunar-light); font-size: 14px;
	}
	.flight.overlay .controls {
		position: fixed;
		left: 50%;
		bottom: calc(var(--dock) + var(--ui-gap));
		transform: translateX(-50%);
		width: min(calc(100% - 2 * var(--desktop-gap)), 1080px);
		margin: 0;
		z-index: 4;
	}
	.flight.overlay :is(.fleet-pane, .dispatch-strip) {
		position: fixed;
		left: 50%;
		bottom: calc(var(--dock) + var(--ui-gap));
		transform: translateX(-50%);
		max-height: calc(45dvh - var(--dock));
		overflow: auto;
		margin: 0;
		z-index: 3;
	}
	.flight.overlay *:is(:global(.fitter:not(.inline)), .assembly-controls) {
		position: fixed;
		inset: auto var(--desktop-gap) calc(var(--dock) + var(--ui-gap)) auto;
		width: min(calc(100% - 2 * var(--desktop-gap)), 420px);
		max-height: calc(100dvh - var(--dock) - 64px);
		overflow: auto;
		margin: 0;
		z-index: 5;
	}
	.flight.overlay .roof {
		position: fixed;
		inset: 0 0 var(--dock);
		width: auto;
		margin: 0;
		padding: 52px var(--desktop-gap) var(--desktop-gap);
		box-sizing: border-box;
		overflow: auto;
		z-index: 1;
	}
	@media (max-width: 665px) {
		.flight.overlay *:is(:global(.fitter:not(.inline)), .assembly-controls) {
			inset: auto var(--desktop-gap) calc(var(--dock) + var(--ui-gap));
			width: auto;
			max-height: 55dvh;
		}
	}
	.live-receipt { margin-bottom: 10px; }
	.result-actions { margin-top: 10px; }
	.result-actions button { display: inline-flex; align-items: center; gap: 6px; }
</style>
