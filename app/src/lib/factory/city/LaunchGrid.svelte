<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { startPaceLoop } from '../../ui/pace-loop';
	import { PaceClock, roofCloseUpPace } from '../../game/pace';
	import MapView from '../Map.svelte';
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import PixelIcon from '../PixelIcon.svelte';
	import CameraControls from '../CameraControls.svelte';
	import AppProgram from './AppProgram.svelte';
	import RecordFields from './RecordFields.svelte';
	import { filterRoutes } from '../../pallet/works/filter-routes';
	import { isSplitter, tileOwners, type Direction, type Grid, type Step, type TrainTrace } from '../../game/resources/module-grid';
	import { collectionRecipes, resultNames } from '../../game/resources/collection-assembly';
	import { defaultRoof, type RoofSize } from '../../game/resources/node-program';
	import type { OpenRoof } from '../open-roof';
	import { canonicalEndpoint, handles, installedEndpoints } from './app-program';
	import { LaunchTrace } from './launch-trace';
	import { hybridDistrict } from './hybrid-district';
	import { pixelDensity } from '../pixel-density';
	import type { CableRims, Connection } from '../topology';
	import { CityWorld } from './world';
	import { equipment, equipmentName, siteAt, type Layout, type Role, type Unit } from './network';
	import { launchDistrict } from './launch-district';
	import { launchTraffic, launchSeconds, stressTraffic, stressTrafficRate } from './launch-traffic';
	import { cityArt, cityMap } from './map-view';
	import { cityPromiseMs, trafficGroups } from './score';
	import { servesPosts, verbs, maxNodeFloors, podBootSeconds, type CloudCapacity, type Operation } from './operations';
	import type { CitySample, CityWanFailure } from './state';
	import type { Rendition, ScreeningMode } from './film-delivery';
	import { briefingTraffic, deadlineStudy, parallelBriefingTraffic, rolloutStudy, roofStudy } from './roof-study';
	import { batchStudyTraffic, flightRecordStudy, flightRecordTraffic, linkedStudyTraffic, linkedTableStudy, refitStudy, refitTraffic, refitPromises } from './linked-study';
	import { canIndex } from './linked-tables';
	import { audienceStudy, audienceTraffic, audienceFollowUp, audienceBriefingProgram, audienceBriefingSize, feedInbox, feedPilot } from './feed-study';
	import { receiptHosts, receiptStudy, receiptTraffic } from './receipt-study';
	import { upgradeCityRoof, upgradeCityRoofs } from './roof-upgrade';
	import { needsRoofUpgrade } from '../../game/resources/roof-upgrade';

	type Study = '1' | 'parallel' | 'keys' | 'batch' | 'refit' | 'flight-record' | 'deadline' | 'rollout' | 'audience' | 'outage' | 'receipts';
	let { size, hybrid, study, round = 1 }: { size: 60 | 100; hybrid: boolean; study?: Study; round?: 1 | 2 } = $props();
	const collectionSections = ['posts', 'posts-and-headline'] as const;
	const sectionName = { posts: 'Posts only', 'posts-and-headline': 'Posts + headline' };
	const parallel = $derived(study === 'parallel');
	const rolloutPilot = $derived(size === 100 ? 'app-15' : 'app-4');
	const focusOperation = $derived(study === 'rollout' || study === 'audience' || (study === 'outage' && !hybrid)
		? 'feed' : study === 'outage' ? 'play' : undefined);
	function starter() {
		const layout = hybrid ? hybridDistrict(size) : launchDistrict(size);
		if (study === 'keys' || study === 'batch') return linkedTableStudy(layout, study === 'batch');
		if (study === 'refit') return refitStudy(layout);
		if (study === 'flight-record') return flightRecordStudy(layout);
		if (study === 'deadline') return deadlineStudy(layout);
		if (study === 'rollout') return rolloutStudy(layout, rolloutPilot);
		if (study === 'audience') return audienceStudy(layout, round);
		if (study === 'receipts') return receiptStudy(layout);
		if (study === 'outage') return layout;
		return study ? roofStudy(layout, parallel) : layout;
	}
	const outage = untrack(() => {
		if (study !== 'outage') return;
		const wan = starter().cables.find(link => link.trunk);
		const station = wan?.from ?? 'gateway-2';
		return { station, name: wan ? 'WAN' : 'Gateway 2', wan: !!wan, start: 12000, end: 20000 };
	});
	function districtUrl(count = size, useHybrid = hybrid, useStudy: Study | false | undefined = study, next = round) {
		return '/workshops/launch-grid?size=' + count + (useHybrid ? '&hybrid=1' : '')
			+ (useStudy ? '&roof-study=' + useStudy : '') + (useStudy === 'audience' && next === 2 ? '&round=2' : '');
	}
	const save = untrack(() => 'moon-everything-app-v3-' + size + (hybrid ? '-hybrid' : '')
		+ (study ? '-roof-study' : '') + (study && study !== '1' ? '-' + study : ''));
	const end = launchSeconds * 1000;
	const districtSizes = [60, 100] as const;
	const wanLabels = { offline: 'route blocked by the WAN cut', 'at-capacity': 'WAN capacity refusal',
		interrupted: 'interrupted WAN transfer' } satisfies Record<CityWanFailure['kind'], string>;
	const noWanFailures: readonly CitySample[] = [];
	const clock = new PaceClock();
	const samples = new LaunchTrace();
	const roles = (Object.keys(equipment) as Role[]).filter(role => role !== 'uplink' && role !== 'fiber' && role !== 'collector');
	let map = $state<MapView>();
	let viewTurn = $state<Direction>(0);
	let inspector = $state<HTMLElement>();
	let roofToolbar = $state<HTMLElement>();
	let roofTransport = $state<HTMLElement>();
	let revision = $state(0);
	let cursor = $state(0);
	let running = $state(false);
	let selected = $state('');
	const appSections = [
		{ name: 'Program', icon: 'Workflow' },
		{ name: 'Host', icon: 'Server' },
		{ name: 'Wiring', icon: 'Cable' },
	] as const;
	let appSection = $state<(typeof appSections)[number]['name']>('Program');
	function selectAppSection(section: typeof appSection) {
		appSection = section;
		outlet = undefined;
		const host = selected;
		void tick().then(() => { if (selected === host) map?.frameRoof(host); });
	}
	let toolbarHeight = $state(0);
	let footerHeight = $state(0);
	let crew = $state.raw<CitySample>();
	let selectedScreening = $state<number>();
	let adding = $state(false);
	let finding = $state(false);
	let edited = $state(false);
	let tool = $state<Role>();
	let carriedHandler = $state<{ source: string; operation: Operation }>();
	function putAwayHandler() {
		carriedHandler = undefined;
		notice = '';
	}
	function takeHandler() {
		if (carriedHandler?.source === selected && carriedHandler.operation === endpoint) return putAwayHandler();
		stop();
		outlet = undefined;
		notice = '';
		carriedHandler = { source: selected, operation: endpoint };
	}
	function fitCarriedHandler(to: string) {
		if (!carriedHandler) return;
		stop();
		const { source, operation } = carriedHandler;
		const before = copy();
		const original = world.net.units.get(to)?.roofSize ?? defaultRoof;
		const issue = world.copyHandler(source, to, operation);
		if (issue) { notice = issue; return; }
		const held = crew;
		commit(before);
		crew = held;
		const size = world.net.units.get(to)?.roofSize ?? defaultRoof;
		const grown = size.width !== original.width || size.height !== original.height;
		const installed = world.net.units.get(to)?.programs?.[operation];
		const missing = installed ? world.missingHandlerLeads(to, operation, installed) : [];
		notice = 'Fitted ' + verbs[operation] + ' on ' + to +
			(grown ? ' · roof is now ' + size.width + '×' + size.height : '') +
			(missing.length ? ' · Needs route to ' + missing.join(', ') : '.');
	}
	let notice = $state('');
	const displayed = new Map<string, Operation>();
	let endpoint = $state<Operation>('read');
	let socket = $state(0);
	let outlet = $state<'found' | 'miss'>();
	let roofTick = $state(0);
	let realTime = $state(false);
	let contact = $state.raw<ReturnType<CityWorld['advanceToModule']> | null>();
	function selectHandler(operation: Operation) {
		const op = canonicalEndpoint(operation);
		outlet = undefined;
		stop();
		contact = undefined;
		endpoint = op;
		if (displayed.get(selected) !== op) {
			displayed.set(selected, op);
			revision++;
		}
		socket = 0;
	}
	function refit(source: Operation) {
		stop();
		const before = copy(), held = crew;
		const issue = world.importHandler(selected, source);
		if (issue) { notice = issue; return; }
		commit(before);
		crew = held;
		selectHandler(source);
		notice = 'Saved fittings restored on ' + selected + ' · ' + verbs[endpoint];
		void tick().then(() => map?.focusRoof(selected));
	}
	function install(grid: Grid) {
		const host = world.net.units.get(selected);
		if (!host?.programs) return;
		outlet = undefined;
		const held = crew;
		revise(() => {
			host.programs = { ...host.programs, [endpoint]: grid };
			if (host.roofRepairs?.includes(endpoint) && !needsRoofUpgrade(grid, (host.roofSize ?? defaultRoof).width))
				host.roofRepairs = host.roofRepairs.filter(op => op !== endpoint);
		});
		crew = held;
	}
	function copyToPeers() {
		stop();
		outlet = undefined;
		const before = copy(), held = crew;
		let fitted = 0;
		const { wired, missing } = world.handlerRollout(selected, endpoint);
		for (const host of wired) {
			if (!world.copyHandler(selected, host, endpoint)) fitted++;
		}
		if (fitted) {
			commit(before);
			crew = held;
		}
		notice = fitted ? 'Fitted ' + verbs[endpoint] + ' on ' + fitted + (fitted === 1 ? ' peer.' : ' peers.')
			+ (missing.length ? ' ' + missing.length + (missing.length === 1 ? ' roof needs' : ' roofs need') + ' a route.' : '')
			: 'No compatible wired peer needed a new handler.';
	}
	function resizeRoof(size: RoofSize) {
		stop();
		const before = copy();
		const blocked = world.resizeRoof(selected, size);
		if (blocked?.issue) {
			if (blocked.operation !== undefined) {
				selectHandler(blocked.operation);
				socket = blocked.index;
			}
			notice = blocked.issue;
			return;
		}
		const held = crew;
		outlet = undefined;
		socket = 0;
		commit(before);
		crew = held;
	}
	function selectSocket(index: number) {
		appSection = 'Program';
		stop();
		contact = undefined;
		const grid = machine?.programs?.[endpoint];
		const filter = grid?.[socket];
		if (outlet && grid && filter && (filter.kind === 'filter' || isSplitter(filter)) && index !== socket) {
			const owners = tileOwners(grid, roofSize.width)!;
			const paths = filterRoutes(grid, roofSize.width, socket, 'Call', owners);
			const route = paths.find(path => path.tiles[0] === index);
			if (!route) {
				notice = 'Choose the first socket on an outgoing belt.';
				return;
			}
			install(grid.with(socket, { ...filter, [outlet]: route.direction }));
			return;
		}
		outlet = undefined;
		notice = '';
		socket = index;
	}
	const openRoof: OpenRoof | undefined = $derived.by(() => {
		roofTick;
		const grid = machine?.programs?.[endpoint];
		if (!grid) return;
		const traces = world.roofPresentation(selected, endpoint, grid);
		return { host: selected, grid, width: roofSize.width, traces,
			resize: { size: roofSize, begin: () => { stop(); notice = ''; },
				preview: size => world.planRoof(selected, size).issue ?? '',
				commit: resizeRoof,
			},
			selected: socket, choose: selectSocket, focus: contact?.id ?? crew?.id };
	});
	const selectedFitting = $derived(openRoof?.grid[tileOwners(openRoof.grid, openRoof.width)?.[socket] ?? socket]?.kind);
	let previous = $state.raw<Design>();
	let baseline = $state<number>();
	let outageEnabled = $state(true);
	const readStress = $derived(study === 'refit' || study === 'flight-record');
	let highTraffic = $state(untrack(() => study !== 'audience' && !readStress));
	let drag: Design | undefined;
	type Design = { layout: Layout; policy: CityWorld['s']['policy']; auto: Record<string, boolean>;
		cloudCapacity?: Record<string, CloudCapacity>; runOutage?: boolean; splitModules?: true };
	function revise(apply: () => void) {
		stop();
		const before = copy();
		apply();
		commit(before);
	}
	function changeNodeFloors(floors: number) {
		const host = selected;
		revise(() => world.setNodeFloors(host, floors));
		void tick().then(() => map?.focusRoof(host));
	}
	function program(patch: Partial<Unit>, peers?: Operation) {
		revise(() => {
			for (const host of world.s.layout.units) {
				if (host.role === 'app' && (peers ? handles(host, peers) : host.id === selected))
					Object.assign(host, patch);
			}
		});
	}
	function design(): Design {
		const fleets = Object.entries(world.s.fleets);
		const cloudCapacity: Record<string, CloudCapacity> = {};
		for (const [id, f] of fleets) {
			if (world.net.units.get(id)?.role === 'app' && world.net.hosting(id) === 'cloud')
				cloudCapacity[id] = { min: f.min, reserved: f.reserved };
		}
		return { layout: world.designLayout(), policy: world.s.policy, cloudCapacity, splitModules: true,
			auto: Object.fromEntries(fleets.map(([id,f]) => [id,f.auto])), ...(outage && { runOutage: outageEnabled }) };
	}
	function create(layout: Layout, settings?: Design) {
		samples.clear();
		const focus = study === 'keys' ? linkedStudyTraffic : study === 'batch' ? batchStudyTraffic
			: study === 'refit' ? refitTraffic
			: study === 'flight-record' ? flightRecordTraffic
			: study === 'audience' ? round === 2 ? audienceFollowUp : audienceTraffic : study === 'receipts' ? receiptTraffic
			: study === '1' || parallel || study === 'deadline' ? [parallel ? parallelBriefingTraffic : briefingTraffic] : [];
		const state = launchTraffic(layout, study === 'audience' || study === 'receipts' ? [] : focus);
		if (study === 'audience')
			state.traffic = [...state.traffic!.filter(wave => !servesPosts(wave.operation) && wave.operation !== 'message'), ...focus];
		if (study === 'receipts')
			state.traffic = [...state.traffic!.filter(wave => wave.operation !== 'publish' && wave.operation !== 'shorten'), ...receiptTraffic];
		if (highTraffic && state.traffic) {
			const demand = readStress ? focus.filter(wave => wave.operation === 'linked-read') : focus;
			state.traffic = stressTraffic(state.traffic, demand);
		}
		if (settings) Object.assign(state.policy, settings.policy);
		const city = new CityWorld(state, reply => samples.add(reply));
		if (settings) for (const [id, auto] of Object.entries(settings.auto ?? {})) {
			if (city.s.fleets[id]) city.s.fleets[id].auto = auto;
		}
		for (const [id, capacity] of Object.entries(settings?.cloudCapacity ?? {})) city.setCloudCapacity(id, capacity);
		outageEnabled = settings?.runOutage !== false;
		if (outage && outageEnabled) {
			const target = outage.wan
				? layout.cables.find(link => link.trunk && (link.from === outage.station || link.to === outage.station))?.id
				: outage.station;
			if (target) city.scheduleOutage({ target, start: outage.start, end: outage.end });
		}
		return city;
	}
	function load() {
		try {
			const raw = localStorage.getItem(save);
			if (raw) {
				const saved: Design = JSON.parse(raw);
				if (!saved.splitModules) upgradeCityRoofs(saved.layout);
				return create(saved.layout, saved);
			}
		} catch { /* Use the installed layout if storage is unavailable. */ }
		return create(starter());
	}
	let world = $state.raw(untrack(load));
	// Round links (including browser Back) keep this exact installation, even
	// when storage is blocked. A new offer mix needs a fresh clock and pin.
	let activeRound = untrack(() => round);
	$effect(() => {
		if (activeRound === round) return;
		activeRound = round;
		untrack(() => {
			const build = copy();
			samples.watched = undefined;
			restart(build.layout, build);
			baseline = undefined;
		});
	});
	const scheduledOutage = $derived.by(() => {
		revision;
		return !!world.s.outages?.length;
	});
	const outageActive = $derived.by(() => {
		revision;
		return !!world.s.outageCuts.length;
	});
	const scene = $derived.by(() => {
		revision;
		return cityMap(world, undefined, displayed);
	});
	const score = $derived.by(() => {
		cursor;
		const counts = focusOperation && world.s.score.operations?.[focusOperation];
		return { ...world.s.score, services: Object.entries(world.s.score.services),
			library: world.s.layout.linkedSchema?.root.storable
				? (['linked-read', 'linked-write'] as const).map(operation => {
					const tally = world.s.score.operations[operation];
					const visits = samples.operation(operation);
					return { operation, ...tally, sample: visits?.miss ?? visits?.last };
				}) : [],
			sections: collectionSections.flatMap(section => {
				const tally = world.s.score.collections?.[section];
				const pair = samples.collection(section);
				return tally ? [{ section, ...tally, sample: pair?.miss ?? pair?.win }] : [];
			}),
			focused: counts && { ...counts }, receipts: study === 'receipts' ? receiptTraffic.map(({ operation }) => {
				const tally = world.s.score.operations[operation];
				return tally && { ...tally };
			}) : [] };
	});
	const watched = $derived.by(() => {
		revision;
		cursor;
		return samples.watched;
	});
	const uploadRetry = $derived.by(() => {
		revision;
		cursor;
		return samples.uploadRetry;
	});
	const filmProgress = $derived.by(() => {
		revision;
		cursor;
		return crew?.upload?.receipt ? world.filmProgress(crew) : [];
	});
	const pickupSource = $derived(crew?.film && world.filmPickup(crew.film.address)?.upload);
	const screening = $derived.by(() => {
		revision;
		cursor;
		return crew && world.screeningFor(crew, selectedScreening);
	});
	const lastScreening = $derived.by(() => { revision; return world.s.screenings.at(-1); });
	const storePickups = $derived.by(() => {
		revision;
		cursor;
		return world.net.units.get(selected)?.role === 'object' ? world.filmPickupsAt(selected) : [];
	});
	const roofSize = $derived.by(() => { revision; return world.net.units.get(selected)?.roofSize ?? defaultRoof; });
	const olderPage = $derived.by(() => {
		revision;
		cursor;
		return samples.olderPage;
	});
	const machine = $derived.by(() => {
		revision;
		const unit = world.net.units.get(selected);
		return unit && { ...unit };
	});
	const table = $derived.by(() => {
		const schema = world.s.layout.linkedSchema;
		if (!schema || machine?.role !== 'writer') return;
		const dataset = world.s.dbs[machine.id]?.dataset ?? machine.id;
		return schema.root.id === dataset ? schema.root : schema.related.id === dataset ? schema.related : undefined;
	});
	const rootVault = $derived.by(() => {
		revision;
		const root = world.s.layout.linkedSchema?.root;
		if (!root?.storable) return;
		const writer = world.s.layout.units.find(unit => unit.role === 'writer' &&
			(world.s.dbs[unit.id]?.dataset ?? unit.id) === root.id);
		return writer && { id: writer.id, title: root.title };
	});
	const fleet = $derived.by(() => {
		revision;
		const pool = world.s.fleets[selected];
		return pool && { ...pool };
	});
	const policy = $derived.by(() => {
		revision;
		return { ...world.s.policy };
	});
	const routes = $derived.by(() => {
		revision;
		return world.s.layout.units.filter(u => u.role === 'gateway' || u.role === 'writer' || u.role === 'reader' || u.role === 'uplink' || u.role === 'log');
	});
	const hosts = $derived.by(() => {
		revision;
		return world.s.layout.units.filter(u => u.role === 'app').map(u => ({
			id: u.id, hosting: world.net.hosting(u.id),
			roofSize: u.roofSize ?? defaultRoof,
			endpoints: installedEndpoints(world.s.traffic?.filter(wave => handles(u, wave.operation)).map(wave => wave.operation) ?? []).length,
		}));
	});
	const uplink = $derived.by(() => {
		revision;
		const trunk = world.s.layout.cables.find(w => w.trunk && (w.from === selected || w.to === selected));
		return trunk && { ...trunk };
	});
	const wanFailures = $derived.by(() => {
		revision;
		cursor;
		return (uplink && samples.wanFailuresAt(uplink.id)) ?? noWanFailures;
	});
	const poolTimeout = $derived.by(() => {
		revision;
		cursor;
		return machine ? samples.poolTimeoutAt(selected) : undefined;
	});
	const stats = $derived.by(() => {
		cursor;
		return machine ? world.inspect(machine.id) : [];
	});
	const refusedAdmission = $derived.by(() => {
		revision;
		cursor;
		return machine?.role === 'app' ? samples.firstAdmissionRefusalAt(selected) : undefined;
	});
	const routeFailure = $derived.by(() => {
		revision;
		cursor;
		if (machine?.role === 'app') return samples.firstRouteFailureAt(selected, 'interrupted-host');
		if (machine?.role === 'gateway') return samples.firstRouteFailureAt(selected, 'no-app-route');
	});
	const wires = $derived(scene.board.links.filter(([a,b]) => a === selected || b === selected));
	const paused = $derived(!running);
	const finished = $derived(cursor >= end);
	function advance(to: number, findMotion = false) {
		contact = undefined;
		const second = world.s.time;
		const cuts = world.s.outageCuts.length;
		const target = Math.min(end, to);
		if (findMotion) {
			// A normal frame could cross an entire conveyor move. Stop the
			// replay at the first observed roof work on the floor so
			// the following frames can play it at the close-up pace.
			while (world.now < target) {
				const next = world.nextEventTime;
				// The engine stops before deliveries on an exact boundary.
				world.advanceTo(next === undefined ? target : Math.min(target, next + .125));
				if (world.roofHasMotion()) break;
			}
		} else world.advanceTo(target);
		if (selected) roofTick++;
		if (second !== world.s.time || cuts !== world.s.outageCuts.length) revision++;
		if (world.now >= end) running = false;
		return world.now;
	}
	onMount(() => startPaceLoop({
		active: () => running, speed: () => 1, pace: () => !realTime && world.roofHasMotion() ? roofCloseUpPace : 1,
		busy: () => true, advance: target => advance(target, !realTime && !world.roofHasMotion()),
		traffic: () => world.packets, changed() { cursor = world.now; },
	}, clock).stop);
	function stop() {
		running = false;
		cursor = world.now;
	}
	function clear(keepHandler = false) {
		if (!keepHandler) carriedHandler = undefined;
		outlet = undefined;
		contact = undefined;
		notice = selected = '';
		adding = finding = false;
		if (!carriedHandler) {
			crew = undefined;
			selectedScreening = undefined;
		}
		tool = undefined;
	}
	function restart(next: Layout, settings?: Design) {
		if (world.now === end) baseline = world.s.score.timely;
		clear();
		running = false;
		world = create(next, settings);
		edited = false;
		cursor = 0;
		clock.reset();
		revision++;
	}
	function changeTraffic() {
		const build = copy();
		const host = selected;
		const tile = socket;
		highTraffic = !highTraffic;
		samples.watched = undefined;
		restart(build.layout, build);
		baseline = undefined;
		selected = host;
		socket = tile;
	}
	function toggle() {
		outlet = undefined;
		if (running) return stop();
		if (finished) {
			const build = copy();
			const inspect = selected;
			restart(build.layout, build);
			selected = inspect;
		}
		running = true;
	}
	function compareOutage() {
		const build = copy();
		build.runOutage = !outageEnabled;
		restart(build.layout, build);
		storeBuild();
	}
	function changeTableIndex() {
		if (!table || !canIndex(table) || !machine) return;
		stop();
		const id = selected, enabled = !machine.tableIndex;
		const before = copy();
		if (world.now > 0) {
			const build = structuredClone(before);
			restart(build.layout, build);
			find(id);
		}
		if (world.setTableIndex(id, enabled)) commit(before);
	}
	function jump(to: number) {
		outlet = undefined;
		stop();
		cursor = advance(to);
		clock.reset(cursor);
	}
	function nextModule() {
		outlet = undefined;
		stop();
		// A quiet or miswired endpoint should never swallow an entire shift.
		contact = world.advanceToModule(selected, endpoint, Math.min(end, world.now + 1000)) ?? null;
		if (contact) socket = contact.index;
		notice = '';
		cursor = world.now;
		clock.reset(cursor);
		revision++;
	}
	function copy() { return structuredClone(design()); }
	function commit(before: Design) {
		contact = undefined;
		edited = finished;
		previous = before;
		crew = undefined;
		world.trackScoreDesign();
		revision++;
		storeBuild();
	}
	function storeBuild() {
		try { localStorage.setItem(save, JSON.stringify(design())); }
		catch { notice = 'Saved for this tab only'; }
	}
	function restore(next: Layout | Design) {
		const before = copy();
		if ('layout' in next) restart(next.layout, next);
		else restart(next);
		commit(before);
		void tick().then(() => map?.controls.fitNetwork());
	}
	function choose(id: string) {
		if (carriedHandler) return fitCarriedHandler(id);
		adding = finding = false;
		stop();
		if (selected !== id) appSection = 'Program';
		selected = id;
		const host = world.net.units.get(id);
		if (host?.programs) {
			const subject = focusOperation ?? (world.s.layout.linkedSchema ? 'linked-read' : 'feed');
			const op = crew?.operation ?? displayed.get(id) ?? (study && handles(host, subject) ? subject : handles(host, 'read') ? 'read' :
				handles(host, 'feed') ? 'feed' : world.s.traffic?.find(row => handles(host, row.operation))?.operation);
			selectHandler(op ?? 'read');
			void tick().then(() => map?.focusRoof(id));
		}
		tool = undefined;
		notice = '';
	}
	function find(id: string) {
		choose(id);
		if (!world.net.units.get(id)?.programs) map?.focusNode(id, true);
	}
	function fitAudienceBriefing(host: string) {
		stop();
		const before = copy(), held = crew;
		const blocked = world.resizeRoof(host, audienceBriefingSize, { operation: 'feed', grid: audienceBriefingProgram });
		clear();
		find(host);
		selectHandler('feed');
		if (blocked?.issue) {
			notice = blocked.issue;
			crew = held;
			return;
		}
		commit(before);
		crew = held;
		notice = 'Fitted the launch briefing branch on ' + host + '.';
	}
	function follow(service: string, success = false) {
		const pair = samples.get(service);
		inspectCall(success ? pair?.win : pair?.miss ?? pair?.win);
	}
	function showRequest(call?: CitySample) {
		crew = call;
		selectedScreening = undefined;
		if (call) void tick().then(() => { if (crew === call) inspector?.scrollTo({ top: 0 }); });
	}
	function resendUpload(call: CitySample) {
		stop();
		if (world.now >= end || (samples.uploadRetry && !samples.uploadRetry.reply)) return;
		const id = world.retryUpload(call);
		if (id === undefined) return;
		samples.watchUploadRetry(call, id);
		revision++;
	}
	function uploadBurst(call: CitySample, repeat: boolean) {
		stop();
		world.sendUploadBurst(call, 6, repeat);
		notice = repeat ? 'Six resends queued at the public entrance.' : 'Six new uploads queued at the public entrance.';
	}
	function watchFilm(call: CitySample, rendition: Rendition) {
		stop();
		world.watchFilm(call, rendition);
		revision++;
	}
	function startScreening(call: CitySample, mode: ScreeningMode) {
		stop();
		const id = world.screen(call, mode);
		if (id !== undefined) {
			selectedScreening = id;
			revision++;
		}
	}
	function showScreening(id: number) {
		const wave = world.s.screenings[id - 1];
		if (!wave) return;
		inspectCall(wave.source);
		selectedScreening = id;
	}
	function inspectCall(call?: CitySample) {
		stop();
		clear();
		showRequest(call);
		const id = crew && (servesPosts(crew.operation) || crew.film || crew.records || crew.edit) && crew.roof
			? crew.handler ?? crew.units.at(-1) : crew?.units.at(-1);
		if (id) find(id);
		else notice = 'No completed request yet';
	}
	function move(id: string, x: number, y: number) {
		const site = siteAt(world.s.layout, { x, y });
		if (site && world.move(id, site.id, { x: x - site.x, y: y - site.y })) revision++;
	}
	function put(x: number, y: number) {
		const site = siteAt(world.s.layout, { x, y });
		if (!tool || !site) return;
		const before = copy();
		const n = world.build(site.id, tool, { x: x - site.x, y: y - site.y });
		if (!n) { notice = 'Choose an open tile'; return; }
		commit(before);
		choose(n.id);
	}
	function connect(a: string, b: string, replace?: Connection, rims?: CableRims) {
		stop();
		const before = copy(), held = crew;
		if (replace?.[0] === a && replace[1] === b) {
			const cable = world.net.cables.get(replace[2] ?? '');
			if (cable) cable.rims = rims;
		} else {
			notice = world.connect(a, b);
			if (notice) return;
			world.s.layout.cables.at(-1)!.rims = rims;
			if (replace?.[2]) world.removeCable(replace[2]);
		}
		commit(before);
		crew = held;
	}
	function disconnect(a: string, b: string) {
		const c = world.s.layout.cables.find(w => w.from === a && w.to === b);
		if (!c) return;
		stop();
		const before = copy(), held = crew;
		world.removeCable(c.id);
		commit(before);
		crew = held;
	}
	function power(id: string) {
		stop();
		const before = copy();
		const held = crew;
		world.toggle(id);
		commit(before);
		crew = held;
	}
</script>

<svelte:window onkeydown={event => {
	if (carriedHandler && event.key === 'Escape') putAwayHandler();
}} />

<div class="game-session lab" style:--toolbar-height={toolbarHeight + 'px'} style:--footer-height={footerHeight + 'px'} use:pixelDensity>
	<main>
		<MapView {openRoof} inspectionPanel={inspector} {roofToolbar} {roofTransport} bind:this={map} bind:viewTurn board={scene.board} sim={scene.sim} {clock} {revision} {selected}
			markedPath={crew?.units ?? []} followSelection={false} editable fitBoard dockCamera allowOrbit showTrafficKey={false}
			{paused} speed={1} inspect={n => { if (!carriedHandler) crew = undefined; choose(n.id); }}
			cablePolicy={{ issue: scene.sim.connectionIssue, reject: issue => { notice = issue; } }}
			placing={tool ? equipment[tool][1] : null} placingArt={tool === 'app' ? 'nodejs' : tool && cityArt[tool]}
			placingLabel={tool && equipment[tool][0]} {put} {connect} {disconnect} {move}
			beginMove={() => { stop(); drag = copy(); }} endMove={() => { if (drag) commit(drag); drag = undefined; }}
			cancel={() => clear()} />
	</main>
	<header class="window desktop-window desktop-panel" bind:this={roofToolbar} bind:offsetHeight={toolbarHeight}>
		<a href="/campaign">Campaign</a>
		<strong>Everything app</strong>
		{#each districtSizes as count}
			<a class="game-key" aria-current={size === count ? 'page' : undefined} href={districtUrl(count)}>{count}</a>
		{/each}
		<a class="game-key" href={districtUrl(size, !hybrid)}>{hybrid ? 'Single site' : 'Hybrid'}</a>
		<a class="game-key" href={districtUrl(size, hybrid, study ? false : '1')}>{study ? 'Standard floor' : 'Roof study'}</a>
		{#if study && study !== '1'}<a class="game-key" href={districtUrl(size, hybrid, '1')}>Replica study</a>{/if}
		{#if study === '1'}<a class="game-key" href={districtUrl(size, hybrid, 'parallel')}>Parallel study</a>{/if}
		{#if study && study !== 'keys'}<a class="game-key" href={districtUrl(size, hybrid, 'keys')}>Key study</a>{/if}
		{#if study && study !== 'batch'}<a class="game-key" href={districtUrl(size, hybrid, 'batch')}>Batch study</a>{/if}
		{#if !study || study === 'keys' || study === 'batch'}<a class="game-key" href={districtUrl(size, hybrid, 'refit')}>Refit study</a>{/if}
		{#if study === 'refit'}<a class="game-key" href={districtUrl(size, hybrid, 'flight-record')}>Flight record</a>{/if}
		{#if study === 'flight-record'}<a class="game-key" href={districtUrl(size, hybrid, 'refit')}>Refit study</a>{/if}
		{#if study && study !== 'deadline'}<a class="game-key" href={districtUrl(size, hybrid, 'deadline')}>Deadline study</a>{/if}
		{#if study === 'deadline'}<a class="game-key" href={districtUrl(size, hybrid, 'rollout')}>Rollout study</a>{/if}
		{#if study !== 'audience'}<a class="game-key" href={districtUrl(size, hybrid, 'audience')}>Audience study</a>{/if}
		{#if !outage}<a class="game-key" href={districtUrl(size, hybrid, 'outage')}>Outage study</a>{/if}
		{#if study !== 'receipts' && (!study || outage)}<a class="game-key" href={districtUrl(size, hybrid, 'receipts')}>Receipts study</a>{/if}
		<span>{scene.board.nodes.length - routes.filter(n => n.role === 'uplink').length} buildings · {scene.board.links.length} links</span>
		<button class="game-key" onclick={() => { stop(); clear(true); finding = true; }}>Find service · {hosts.length} Node.js</button>
		<b title="Correct replies that arrived by the caller’s deadline">{score.timely.toLocaleString()} / {score.offered.toLocaleString()} timely{edited ? ' · last run' : ''}</b>
		{#if finished && baseline !== undefined}<span>Prior {baseline.toLocaleString()}</span>{/if}
	</header>
	{#if selected || adding || finding || crew}
		<aside class="window desktop-panel desktop-window" class:app-inspector={machine?.role === 'app'}
			class:schematic-inspector={!!crew?.records || !!crew?.edit || (machine?.role === 'app' && appSection === 'Program' && (selectedFitting === 'read' || selectedFitting === 'query'))} bind:this={inspector}>
			<div class="title-bar game-titlebar inspector-title">
				<span>
					{#if finding}Routing and storage
					{:else if adding}Place equipment
					{:else if crew}#{crew.id} · {crew.film ? 'Get ' + crew.film.address.rendition : verbs[canonicalEndpoint(crew.operation)]}
					{:else if machine}{equipmentName(machine)}{machine.role === 'app' && world.net.hosting(machine.id) === 'cloud' ? ' · Kubernetes' : ''} · {machine.id}
					{/if}
				</span>
				<button class="game-key window-close" aria-label="Close" title="Close" onclick={() => clear()}><PixelIcon name="X" /></button>
			</div>
			{#if finding}
				{#each routes as route}
					<button class="game-key" onclick={() => { clear(); find(route.id); }}>{route.id} · {route.role === 'gateway' ? 'Load balancer' : route.role === 'uplink' ? 'WAN' : route.role === 'reader' ? 'PostgreSQL replica' : route.role === 'log' ? 'Kafka' : 'PostgreSQL'}</button>
				{/each}
				<strong>Node.js · installed endpoints</strong>
				{#each hosts as host}
					<button class="game-key" onclick={() => find(host.id)}
						disabled={!!carriedHandler && host.id === carriedHandler.source}>
						{host.id} · {host.hosting ?? 'pool'} · {host.roofSize.width}×{host.roofSize.height} · {host.endpoints} endpoints
					</button>
				{/each}
			{:else if adding}
				{#each roles as role}
					<button class="game-key" onclick={() => { clear(); tool = role; }}>{equipment[role][0]}</button>
				{/each}
			{:else}
				{#if crew}
					{#if crew.collection}
						<p>Requested · {sectionName[crew.collection.sections]} · {crew.collection.scope === 'following' ? 'Following' : 'Public'}</p>
					{/if}
					<p>{edited ? 'Last run · ' : ''}{crew.quality} · {crew.upload?.elapsed ?? crew.ms} ms / {crew.promiseMs ?? cityPromiseMs} ms</p>
					{#if crew.film}
						<p>{crew.film.address.store} · File {crew.film.address.file}</p>
						{#if pickupSource}
							<button class="game-key" onclick={() => inspectCall(pickupSource)}>Upload receipt</button>
						{/if}
					{/if}
					{#if crew.upload}
						{#if crew.id !== crew.upload.intent}
							<p>Retry of upload #{crew.upload.intent} · This trip {crew.ms} ms</p>
						{/if}
						{#if crew.upload.receipt}
							<p>{crew.upload.receipt.reused ? 'Original upload receipt' : 'Stored upload'} · {crew.upload.store} · File {crew.upload.receipt.file}</p>
							{#each filmProgress as render}
								<div class="reading">
									<span>{render.type} · {render.state}</span>
									{#if render.worker}
										<button class="game-key" onclick={() => find(render.worker!)}>{render.worker}</button>
									{/if}
								</div>
								{#if render.pickup}
									{@const pickup = render.pickup}
									<div class="reading">
										<span>{pickup.duration !== undefined
											? (pickup.late ? 'Received late in ' : 'Received in ') + +(pickup.duration / 1000).toFixed(3) + ' s'
											: pickup.late ? 'Pickup deadline missed' : pickup.pending ? 'Checking for ' + render.type
												: pickup.noticeMode && !pickup.notice ? 'Listening for ready notice' : 'Pickup not received'} / {pickup.allowance / 1000} s</span>
										{#if pickup.last}
											<button class="game-key" onclick={() => inspectCall(pickup.last)}>Last {render.type} check</button>
										{/if}
									</div>
									{#if crew.ok && !finished && pickup.canCheckAgain}
										<button class="game-key" title="Ask again for this exact file. The original pickup deadline still applies."
											onclick={() => watchFilm(crew!, render.type)}>Check {render.type} again</button>
									{/if}
									{#if pickup.duration === undefined && pickup.last}
										<p>{pickup.last.film?.reply?.status ?? pickup.last.detail}</p>
									{/if}
									{#if pickup.noticeMode}
										{@const notice = pickup.notice}
										<div class="reading">
											<span>{notice?.arrivedAt !== undefined
												? 'Ready notice at ' + +(notice.arrivedAt / 1000).toFixed(3) + ' s'
												: pickup.publication?.expired ? 'Ready notice expired' : notice?.failed ?? 'Ready notice pending'}</span>
											{#if pickup.listener}
												<button class="game-key" onclick={() => find(pickup.listener!.host)}>Relay {pickup.listener.host}</button>
											{/if}
										</div>
										{#if pickup.publication}
											{@const publication = pickup.publication}
											<div class="reading">
												<span>{publication.expired ? 'Kafka retention expired'
													: publication.offset === undefined ? 'Waiting to publish' : 'Logged at offset ' + publication.offset}
													{publication.offset !== undefined && !publication.confirmed ? ' · awaiting publish receipt' : ''}
													{notice?.replays ? ' · ' + notice.replays + ' replayed' : ''}</span>
												{#if publication.log}
													<button class="game-key" onclick={() => find(publication.log!)}>Kafka</button>
												{/if}
											</div>
										{/if}
									{/if}
								{:else if crew.ok && !finished}
									<button class="game-key" title="The creator asks for this exact file and keeps checking if it is still rendering."
										onclick={() => watchFilm(crew!, render.type)}>Get {render.type}</button>
								{/if}
							{/each}
							{#if crew.id === crew.upload.intent}
								<button class="game-key" disabled={cursor + 250 >= end} onclick={() => uploadBurst(crew!, true)}>Send six retries</button>
								<button class="game-key" disabled={cursor + 250 >= end} onclick={() => uploadBurst(crew!, false)}>Send six new uploads</button>
							{/if}
						{/if}
						{#if uploadRetry?.before.id === crew.id && uploadRetry.reply}
							<button class="game-key" onclick={() => inspectCall(uploadRetry.reply)}>Follow retry #{uploadRetry.id}</button>
						{:else if uploadRetry?.before.id === crew.id}
							<p>Retry #{uploadRetry.id} submitted</p>
						{:else if uploadRetry?.reply === crew}
							<button class="game-key" onclick={() => inspectCall(uploadRetry.before)}>Original attempt #{uploadRetry.before.id}</button>
						{/if}
						{#if !crew.ok && !(uploadRetry?.before.id === crew.id && uploadRetry.reply?.ok)}
							<button class="game-key" disabled={finished || !!(uploadRetry && !uploadRetry.reply)}
								onclick={() => resendUpload(crew!)}>Resend same upload</button>
						{/if}
					{/if}
					{#if screening || crew.ok && crew.upload?.receipt && world.s.screeningProfile}
						<details open={!!screening}>
							<summary>{screening ? 'Screening crew ' + screening.id + ' · ' + screening.acknowledged + '/' + screening.profile.creators + ' receipts' : 'Screening rush'}</summary>
							{#if screening && lastScreening && lastScreening.id > 1}
								<button class="game-key" disabled={screening.id <= 1} onclick={() => showScreening(screening!.id - 1)}>Earlier crew</button>
								<button class="game-key" disabled={screening.id >= lastScreening.id} onclick={() => showScreening(screening!.id + 1)}>Later crew</button>
							{/if}
							{#if crew.ok && crew.upload?.receipt && crew.screening === undefined}
								<button class="game-key" disabled={finished} onclick={() => startScreening(crew!, 'uploads')}>Send uploads only</button>
								<button class="game-key" disabled={finished} onclick={() => startScreening(crew!, 'poll')}>Send screening crew</button>
								<button class="game-key" disabled={finished} onclick={() => startScreening(crew!, 'notice')}>Send crew for notices</button>
								<button class="game-key" disabled={finished} onclick={() => startScreening(crew!, 'notice-and-poll')}>Notices with fallback</button>
								<button class="game-key" disabled={finished} onclick={() => startScreening(crew!, 'log-notice')}>Use Kafka notices</button>
							{/if}
							{#if screening}
								{#if screening.mode !== 'uploads'}
									<p>{screening.timely}/{screening.profile.creators} picked up on time · {screening.delivered} received</p>
									<p>Pickup opens at {+(screening.opensAt / 1000).toFixed(3)} s · {screening.sent} reads sent · {screening.refused} failed</p>
									{#if screening.mode !== 'poll'}
										<p>{screening.notices} notices arrived · {screening.missedNotices} lost · {screening.fallbacks} fallback timers fired</p>
										{#if screening.mode === 'log-notice'}<p>{screening.logged} ready events logged</p>{/if}
									{/if}
								{/if}
								<div class="route">
									{#each screening.uploads as row (row.id)}
										<button class="game-key" disabled={!row.upload} onclick={() => inspectCall(row.upload ?? undefined)}>
											#{row.id} · {row.status}
										</button>
									{/each}
								</div>
							{/if}
						</details>
					{/if}
					{#if watched?.current === crew}
						<p>Before · {watched.before.quality} · {watched.before.ms} ms · {watched.before.units.join(' → ')}</p>
						{#if watched.before.records}<RecordFields reply={watched.before.records.returned} label="Previously received" />{/if}
					{/if}
					{#if crew.timing}
						{#if crew.roof?.branches}<p>Work across both lanes</p>{/if}
						<p>Network {crew.timing.network} ms{#if crew.timing.cpu} · Node.js {crew.timing.cpu} ms{/if} · Wait {+crew.timing.wait.toFixed(2)} ms · Query {+crew.timing.query.toFixed(1)} ms{#if crew.timing.replicaApply} · Replica apply {crew.timing.replicaApply} ms{/if}</p>
						{#if crew.timing.cpuWait && crew.timing.cpuWait > 0}
							<p>Waiting for Node.js CPU · {+crew.timing.cpuWait.toFixed(2)} ms</p>
						{/if}
					{/if}
					{#if crew.sqlCommit}
						{@const write = crew.sqlCommit}
						<p>{write.writer} saved the write at {+(write.committedAt / 1000).toFixed(3)} s</p>
						{#if write.required === 'replica'}
							{#if write.acknowledgedAt !== undefined}
								<p>{write.replica} confirmed at {+(write.acknowledgedAt / 1000).toFixed(3)} s</p>
							{:else if write.appliedAt !== undefined}
								<p>{write.replica} applied the write. Its confirmation was lost.</p>
							{:else}
								<p>Replica confirmation missing{write.replica ? ' from ' + write.replica : ''}</p>
							{/if}
						{/if}
					{/if}
					{#if crew.requireReplicaAck}<p>Customer promise · a replica must confirm the save</p>{/if}
					<p>{crew.detail}</p>
					{#if crew.edit}
						{#if crew.mutation?.target === 'related'}
							<p>{crew.edit.owner} · Revise engine #{crew.edit.id}{crew.committed ? '' : ' · No commit'}</p>
							<RecordFields reply={{ root: {}, related: crew.edit }} label="Submitted" />
						{:else}
							<p>{crew.edit.owner} · Plan #{crew.edit.id}
								· {crew.mutation?.retention === 'as-submitted' ? 'Preserve as submitted'
									: crew.mutation?.retention === 'follow' ? 'Follow the shared engine'
									: crew.edit.engine_id === undefined ? 'No engine' : 'Engine #' + crew.edit.engine_id}
								{#if !crew.committed} · No commit{/if}</p>
							{#if crew.savedRow && crew.mutation?.component}
								{@const reference = world.s.layout.linkedSchema?.reference}
								<p>{reference && Object.hasOwn(crew.savedRow, reference) ? 'Stored the engine key' : 'Stored the submitted engine with the plan'}</p>
							{/if}
							<RecordFields reply={{ root: crew.edit, related: crew.mutation?.component }} label="Submitted" />
							{#if crew.mutation && crew.edit.id !== undefined}
								{@const pickup = samples.record({ id: crew.edit.id })?.last}
								{#if pickup}<button class="game-key" onclick={() => inspectCall(pickup)}>Latest pickup #{pickup.id}</button>{/if}
							{/if}
						{/if}
					{/if}
					{#if crew.records}
						<p>{crew.reader ? crew.reader.name + ' · ' : ''}
							{crew.records.request.take === undefined
								? 'Plan #' + crew.records.request.address.id + ' · ' + (crew.records.request.related.length ? 'Plan and engine' : 'Selected fields')
								: crew.records.request.address.owner + '’s latest ' + crew.records.request.take + (crew.records.request.take === 1 ? ' plan' : ' plans')}</p>
						{#if crew.records.returned && !('items' in crew.records.returned) && !('items' in crew.records.expected)}
							<RecordFields reply={crew.records.returned} expected={crew.records.expected} label="Received" />
						{:else}
							<RecordFields reply={crew.records.expected} label="Expected" />
							<RecordFields reply={crew.records.returned} label="Received" />
						{/if}
						{#if crew.records.returned && 'items' in crew.records.returned && crew.records.returned.items.length}
							<details><summary>Returned components</summary>
								{#each crew.records.returned.items as item}<RecordFields reply={item} />{/each}
							</details>
						{/if}
					{/if}
					{#if crew.headline}
						<p>Headline · Expected v{crew.headline.expected}, received v{crew.headline.returned}</p>
					{/if}
					{#if crew.wanFailure}
						{@const wan = world.net.cables.get(crew.wanFailure.link)}
						{#if wan}
							<button class="game-key" onclick={() => find(wan.from)}>Locate {wanLabels[crew.wanFailure.kind]}</button>
						{:else}
							<p>{wanLabels[crew.wanFailure.kind]}</p>
						{/if}
					{/if}
					{#if crew.reader && servesPosts(crew.operation)}
						<p>{crew.reader.name + (crew.reader.known
							? ' last saw post ' + crew.reader.known.revision + ' on request #' + crew.reader.known.request
							: ' has no earlier post to compare')}.</p>
						{#if crew.reader.known}
							{@const earlier = samples.observation(crew.reader.known.request)}
							{#if earlier}
								<button class="game-key" onclick={() => inspectCall(earlier)}>Earlier read #{earlier.id}</button>
							{/if}
						{/if}
						{#if crew.reader.knownHeadline}
							{@const earlier = samples.observation(crew.reader.knownHeadline.request)}
							<p>Last saw headline v{crew.reader.knownHeadline.revision}.</p>
							{#if earlier}
								<button class="game-key" onclick={() => inspectCall(earlier)}>Earlier headline #{earlier.id}</button>
							{/if}
						{/if}
					{/if}
					{#if crew.feed}
						{#if crew.feedRegression}<p>This page is older than the one {crew.reader?.name} already saw.</p>{/if}
						<p>Feed · Expected {crew.feed.expected.join(' · ') || 'empty'}<br/>Received {crew.feed.returned.join(' · ') || 'empty'}</p>
					{/if}
					{#snippet socketStep(step: Step)}
						{@const port = step.port === undefined ? '' : ' → #' + (step.port + 1)}
						{@const name = 'Show socket #' + (step.index + 1) + (port ? ' and return' + port : '')}
						<HelpTip text={name} hold>
							{#snippet target(id)}
								<button class="game-key" aria-label={name} aria-describedby={id}
									onclick={() => { selectHandler(crew!.operation); selectSocket(step.index); }}>
									{step.index + 1}{step.port === undefined ? '' : '→' + (step.port + 1)}
								</button>
							{/snippet}
						</HelpTip>
					{/snippet}
					{#if crew.roof && crew.handler === selected && crew.roof.grid === machine?.programs?.[canonicalEndpoint(crew.operation)]}
						<div class="route">
							<span>{world.net.hosting(crew.handler) === 'owned' ? 'Floor' : 'Pod'} {crew.roof.pod}</span>
							{#each [...(crew.roof.prefix?.steps ?? []), ...crew.roof.trace.steps] as step}
								{@render socketStep(step)}
							{/each}
						</div>
					{/if}
					{#if crew.roof?.branches}
						{@const joinedAt = Math.max(...crew.roof.branches.map(lane => lane.arrivedAt))}
						{@const receiver = crew.roof.branches.some(lane => lane.trace.steps.at(-1)?.merge) ? 'Merge' : 'Pack'}
						{#each crew.roof.branches as lane (lane.lane)}
							<p>Lane {lane.lane} · {lane.failure ?? (lane.arrivedAt === joinedAt ? 'Last at ' + receiver : 'Waited ' + +(joinedAt - lane.arrivedAt).toFixed(2) + ' ms at ' + receiver)}</p>
							{#if crew.handler === selected && crew.roof.grid === machine?.programs?.[canonicalEndpoint(crew.operation)]}
								<div class="route">
									{#each lane.trace.steps as step}
										{@render socketStep(step)}
									{/each}
								</div>
							{/if}
						{/each}
					{/if}
					{#snippet trainReading(train: TrainTrace, label: string)}
						{@const received = train.cars.filter(car => !car.empty && car.arrived !== undefined)}
						{@const empty = train.cars.some(car => car.empty && car.arrived !== undefined)}
						<p>{label} · {empty ? 'Empty page returned' : received.length + '/' + train.total + ' arrived'}{train.failed ? ' · Interrupted' : ''}</p>
						{#if received.length}
							<p>{received.map(car => car.cargo === 'headline edition' ? 'Headline v' + car.value : car.value).join(' → ')}</p>
						{/if}
					{/snippet}
					{#if crew.roof?.trace.replyTrain}
						{@render trainReading(crew.roof.trace.replyTrain, 'Finished reply train')}
					{/if}
					{#snippet traceReadings(steps: readonly Step[], receipt: CitySample)}
						{#each steps as step}
							{@const train = step.call?.train ?? step.unanswered?.train}
							{#if step.trains && step.trains.length > 1}
								{#each step.trains as returned, index (returned.id)}
									{@render trainReading(returned, 'Call ' + (step.index + 1) + ' return train ' + (index + 1))}
								{/each}
							{:else if train}
								{@render trainReading(train, 'Call ' + (step.index + 1) + ' return train')}
							{/if}
							{#if step.assembly}
								{@const visit = step.assembly}
								{@const recipe = collectionRecipes[visit.recipe]}
								<p>Assembler {step.index + 1} · {recipe.title}{visit.error ? ' · ' + visit.error : ''}</p>
								{#each visit.slots as slot (slot.key)}
									{#if slot.status === 'accepted' && slot.input}
										<p>{recipe.slots.find(input => input.key === slot.key)?.name} · {slot.label} · {slot.input.source}
											{slot.input.value.kind === 'post-page' ? ' · ' + (slot.input.value.posts.join(' → ') || 'Empty page') : ''}</p>
									{/if}
								{/each}
								{#if visit.output}
									<p>Produced {resultNames[visit.output.kind]}{visit.outputLabel ? ' · ' + visit.outputLabel : ''}</p>
								{/if}
							{/if}
							{#if step.call?.lookup ?? step.unanswered?.lookup}
								{@const key = (step.call?.lookup ?? step.unanswered?.lookup)!}
								{#if key.keys}
									<p>Call {step.index + 1} · {key.mode === 'batch' ? 'Batch keys' : 'One at a time'}
										· {key.key} {key.input?.map(value => value ?? 'empty').join(' / ')}
										{key.mode === 'batch' && key.keys.length ? '→ ' + key.keys.join(' / ') : ''}
										· {key.queries} SQL · {key.received} {key.received === 1 ? 'row' : 'rows'} across {key.packets}
										{key.packets === 1 ? 'packet' : 'packets'}</p>
									{#if key.receivedKeys && key.receivedKeys.length > 1}
										<p>Returned in order {key.receivedKeys.join(' → ')}</p>
									{/if}
								{:else}
									<p>Call {step.index + 1} · {key.from === 'row' ? 'Returned row' : 'Ticket'} · {key.key}
										{key.embedded ? '· Component already in row · No query sent' : key.value === undefined ? '· Missing field · No query sent' : `→ ${key.field} = ${key.value}`}
										{key.page ? `· ${key.queries} SQL · ${key.examined ?? 0} examined · ${key.received} ${key.received === 1 ? 'row' : 'rows'} across ${key.packets} ${key.packets === 1 ? 'packet' : 'packets'}`
											: key.matches === undefined ? '' : `· ${key.matches > 1 ? 'Multiple matches' : key.matches === 1 ? 'One match' : 'No match'} · ${key.examined} examined`}</p>
								{/if}
							{/if}
							{#if step.call?.timeout}
								<p>Call {step.index + 1} · Miss · {step.call.timeout.target} did not reply within {step.call.timeout.ms} ms</p>
							{:else if step.call?.refusal}
								<p>Call {step.index + 1} · Miss · {step.call.refusal.detail}</p>
							{:else if receipt.edit && (step.call?.source === 'root-table' || step.call?.source === 'related-table')}
								<p>Call {step.index + 1} · SQL wait {+(step.call.start - step.call.arrive).toFixed(2)} ms
									· Write {+(step.call.end - step.call.start).toFixed(2)} ms</p>
							{:else if receipt.mutation && step.valueCheck}
								<p>Filter {step.index + 1} · {step.valueCheck.expected === 'related' ? 'Component edit?' : 'Preserve as submitted?'}
									· {step.matched ? 'Yes' : 'No'}</p>
							{:else if step.call?.target && step.call.found}
								<p>Call {step.index + 1} · Hit · {step.call.target} replied after {+(step.call.returned - step.call.depart).toFixed(2)} ms</p>
							{:else if servesPosts(receipt.operation) && step.call?.found && step.call.value === '0' && step.call.source === 'chat'}
								<p>Call {step.index + 1} · Hit · Empty page</p>
							{:else if step.revisionCheck}
								<p>Filter {step.index + 1} · {step.revisionKind === 'headline' ? 'headline v' + step.revisionCheck.returned
									: step.revisionCheck.returned === undefined ? 'empty page' : 'post ' + step.revisionCheck.returned}
									{step.revisionCheck.minimum === undefined ? '· first visit for this data'
										: '· last saw ' + (step.revisionKind === 'headline' ? 'v' : '') + step.revisionCheck.minimum}
									· {step.matched ? 'Yes' : 'No'}</p>
							{:else if receipt.records && step.valueCheck}
								<p>Filter {step.index + 1} · {step.valueCheck.received ?? 'No'} {step.valueCheck.received === '1' ? 'row' : 'rows'} · wants {step.valueCheck.expected}
									· {step.matched ? 'Yes' : 'No'}</p>
							{:else if receipt.roof?.grid[step.index]?.condition === 'headline-requested' && step.matched !== undefined}
								<p>Filter {step.index + 1} · Headline requested? {step.matched ? 'Yes' : 'No'}</p>
							{:else if servesPosts(receipt.operation) && step.valueCheck}
								<p>Filter {step.index + 1} · {step.valueCheck.received ?? 'No'} posts · wants {step.valueCheck.expected}
									· {step.matched ? 'Yes' : 'No'}</p>
							{/if}
						{/each}
					{/snippet}
					{@const trace = [...(crew.roof?.trace.steps ?? []), ...(crew.roof?.branches?.flatMap(lane => lane.trace.steps) ?? [])]}
					{#if crew.records && trace.some(step => step.call?.lookup || step.unanswered?.lookup || step.valueCheck)}
						<details>
							<summary>Query trace</summary>
							{@render traceReadings(trace, crew)}
						</details>
					{:else}
							{@render traceReadings(trace, crew)}
					{/if}
					{#if crew.steps.length}
						<details><summary>Request steps</summary>{#each crew.steps as step}<p>{step}</p>{/each}</details>
					{/if}
					<button class="game-key" onclick={() => { if (crew) samples.watch(crew); revision++; }}>
						{watched?.before === crew || watched?.current === crew ? 'Unpin request' : 'Pin for replay'}
					</button>
					{#if crew.records && world.s.layout.linkedSchema?.root.storable}
						{@const reads = samples.record(crew.records.request.address)}
						{#if reads && reads.first !== reads.last}
							<button class="game-key" onclick={() => inspectCall(crew === reads.first ? reads.last : reads.first)}>
								{crew === reads.first ? 'Latest read #' + reads.last.id : 'First read #' + reads.first.id}
							</button>
						{/if}
					{/if}
					{@const pair = crew.collection ? samples.collection(crew.collection.sections)
						: crew.records || crew.edit ? samples.operation(crew.operation) : samples.get(trafficGroups[crew.operation])}
					{#if pair?.win && pair.miss}
						<button class="game-key" onclick={() => inspectCall(crew?.quality === 'On time' ? pair.miss : pair.win)}>
							{crew.quality === 'On time' ? 'Show unsuccessful request' : 'Compare successful request'}
						</button>
					{/if}
					<div class="route">
						{#each crew.units as id}
							<button class="game-key" aria-pressed={id === selected} onclick={() => find(id)}>{crew.handler === id ? 'Node.js · ' : ''}{id}</button>
						{/each}
					</div>
				{/if}
				{#if machine}
					{#if crew}<strong>{equipmentName(machine)} · {machine.id}</strong>{/if}
					{#if machine.role === 'app'}
						<div class="app-sections" role="group" aria-label="Node.js inspector">
							{#each appSections as section}
								<button class="game-key" aria-pressed={appSection === section.name}
									onclick={() => selectAppSection(section.name)}>
									<PixelIcon name={section.icon} />{section.name}
								</button>
							{/each}
						</div>
						<div hidden={appSection !== 'Program'}>
							{#if machine.roofRepairs?.includes(endpoint)}
								<p role="status">Make room for the separate modules before running this handler.</p>
								<button class="game-key" onclick={() => {
									const host = selected;
									const before = copy();
									const draft = structuredClone(before);
									const unit = draft.layout.units.find(item => item.id === host);
									if (unit && upgradeCityRoof(draft.layout, unit)) { restart(draft.layout, draft); commit(before); }
									choose(host);
								}}>Refit saved modules</button>
							{/if}
							{#key machine.id}
								<AppProgram unit={machine} {world} {edited} trace={samples} {revision} {cursor} current={endpoint} select={selectHandler}
									index={socket} {viewTurn} bind:outlet {install} {refit} locate={() => map?.focusRoof(selected)}
									{copyToPeers} carry={takeHandler} carrying={carriedHandler?.source === selected && carriedHandler.operation === endpoint} change={program} fit={(gateway, op) => revise(() => world.fitBank(selected, gateway, op))} follow={sample => { stop(); showRequest(sample); }} />
							{/key}
						</div>
					{/if}
					{#if machine.role !== 'app' || appSection === 'Host'}
						{#each stats as [name, value]}
							<div class="reading"><span>{machine.role === 'uplink' && name === 'Status' ? 'Port power' : name}</span><b>{value}</b></div>
						{/each}
						{#if machine.role === 'app' && fleet}
							{#if refusedAdmission}
								<button class="game-key" onclick={() => inspectCall(refusedAdmission)}>Follow first admission refusal #{refusedAdmission.id}</button>
							{/if}
							{#if world.net.hosting(selected) === 'owned'}
								{@const floors = machine.level ?? 1}
								<div class="reading" title="Each floor runs the same program in its own CPU slot. All floors share the host’s power.">
									<span>Stacked floors · {floors}</span>
									<div class="route">
										<button class="game-key" aria-label="Remove Node.js floor" disabled={floors <= 1}
											onclick={() => changeNodeFloors(floors - 1)}>−</button>
										<button class="game-key" aria-label="Add Node.js floor" disabled={floors >= maxNodeFloors}
											onclick={() => changeNodeFloors(floors + 1)}>+</button>
									</div>
								</div>
							{:else}
								{#if world.net.hosting(selected) === 'cloud'}
									<div class="reading" title={'Extra Pods boot in ' + podBootSeconds + ' s during a run.'}>
										<span>Ready floor · {fleet.min}</span>
										<div class="route">
											<button class="game-key" aria-label="Lower ready floor" disabled={fleet.min <= 1}
												onclick={() => revise(() => world.setCloudCapacity(selected, { min: fleet.min - 1, reserved: fleet.reserved }))}>−</button>
											<button class="game-key" aria-label="Raise ready floor" disabled={fleet.min >= fleet.max}
												onclick={() => revise(() => world.setCloudCapacity(selected, { min: fleet.min + 1, reserved: fleet.reserved }))}>+</button>
										</div>
									</div>
									<div class="reading" title="Reservations change the lease rate for running Pods.">
										<span>Billing reservations · {fleet.reserved}</span>
										<div class="route">
											<button class="game-key" aria-label="Remove billing reservation" disabled={!fleet.reserved}
												onclick={() => revise(() => world.setCloudCapacity(selected, { min: fleet.min, reserved: fleet.reserved - 1 }))}>−</button>
											<button class="game-key" aria-label="Add billing reservation" disabled={fleet.reserved >= fleet.max}
												onclick={() => revise(() => world.setCloudCapacity(selected, { min: fleet.min, reserved: fleet.reserved + 1 }))}>+</button>
										</div>
									</div>
								{/if}
								<button class="game-key" onclick={() => revise(() => world.s.fleets[selected].auto = !fleet?.auto)}>Autoscaling · {fleet.auto ? 'On' : 'Off'}</button>
								<button class="game-key" disabled={finished || !machine.online || fleet.rolloutTarget !== undefined || fleet.copies.some(c => c.phase === 'starting')}
									onclick={() => { world.deploy(selected, true); revision++; }}>Roll out revision</button>
							{/if}
						{:else if machine.role === 'uplink' && uplink}
							{@const link = uplink}
							{#each world.inspect(link.id) as [label, value]}
								<div class="reading"><span>{label === 'Status' ? 'WAN link' : label}</span><b>{value}</b></div>
							{/each}
							{#each wanFailures as reply}
								{#if reply.wanFailure}
									<button class="game-key" onclick={() => { stop(); showRequest(reply); }}>
										Follow {wanLabels[reply.wanFailure.kind]} #{reply.id}
									</button>
								{/if}
							{/each}
							<button class="game-key" onclick={() => revise(() => world.net.cables.get(link.id)!.bandwidth = link.bandwidth === 100 ? 200 : 100)}>
								Lease {link.bandwidth === 100 ? 200 : 100} transfers/s
							</button>
						{:else if machine.role === 'gateway'}
							<button class="game-key" onclick={() => revise(() => world.s.policy.edge = !policy.edge)}>Shared edge cache · {policy.edge ? 'On' : 'Off'}</button>
						{:else if machine.role === 'object'}
							{#if storePickups.length}
								<details>
									<summary>Creator pickups · {storePickups.length}</summary>
									{#each storePickups as pickup}
										<button class="game-key" onclick={() => inspectCall(pickup.upload)}>File {pickup.address.file} · {pickup.address.rendition} · #{pickup.upload.id}</button>
									{/each}
								</details>
							{/if}
								<button class="game-key" aria-pressed={!!machine.reuseUploadReceipts}
									onclick={() => {
										const held = crew;
										revise(() => world.setUploadReceiptReuse(selected, !machine.reuseUploadReceipts));
										crew = held;
									}}>{machine.reuseUploadReceipts ? 'Reusing upload receipts' : 'Reuse upload receipts'}</button>
							{@const order = machine.renderPolicy ?? policy.schedule}
							<button class="game-key" onclick={() => {
								const held = crew;
								revise(() => world.setRenderOrder(selected, order === 'Previews first' ? 'HD first' : order === 'HD first' ? 'Arrival order' : 'Previews first'));
								crew = held;
							}}>Queue order · {order}</button>
						{:else if machine.role === 'worker'}
							<button class="game-key" title="Changes the next pickup. Preview then HD lends the worker while no Preview can be picked up. An encode in progress finishes."
								onclick={() => {
									const held = crew;
									revise(() => {
										if (machine.renderLend) world.setEncoderAssignment(selected);
										else if (machine.renderOnly === 'HD') world.setEncoderAssignment(selected, 'Preview', true);
										else world.setEncoderAssignment(selected, machine.renderOnly ? 'HD' : 'Preview');
									});
									crew = held;
								}}>Assignment · {machine.renderLend ? 'Preview then HD' : machine.renderOnly ? machine.renderOnly + ' only' : 'Shared'}</button>
						{:else if machine.role === 'cache'}
							<button class="game-key" onclick={() => revise(() => {
								world.s.policy.ttl = policy.ttl === 1 ? 2 : policy.ttl === 2 ? 6 : policy.ttl === 6 ? 0.5 : 1;
							})}>Cache lifetime · {policy.ttl} s</button>
						{:else if machine.role === 'reader'}
							<button class="game-key" aria-pressed={!!machine.holdReads}
								title="Hold new queries here while replication and admitted reads continue."
								onclick={() => revise(() => world.setReplicaHold(selected, !machine.holdReads))}>
								{machine.holdReads ? 'Release read hold' : 'Hold new reads'}
							</button>
							<button class="game-key" aria-pressed={!!machine.streamCommits}
								title="Send each committed update over the writer cable. Periodic copies still recover missed updates."
								onclick={() => revise(() => { world.net.units.get(selected)!.streamCommits = !machine.streamCommits; })}>
								{machine.streamCommits ? 'Streaming commits' : 'Stream commits'}
							</button>
						{:else if machine.role === 'chat' && world.s.layout.feedAudience}
							<label>Prepare lists through
								<select class="game-field" value={machine.inboxAudienceMax ?? ''}
									onchange={event => {
										const value = event.currentTarget.value;
										revise(() => { world.net.units.get(selected)!.inboxAudienceMax = value === '' ? undefined : Number(value); });
									}}>
									<option value="">No inbox worker</option>
									<option value={0}>No new copies</option>
									{#each [...new Set(Object.values(world.s.layout.feedAudience.authors).map(followers => followers.length))].sort((a, b) => a - b) as limit}
										<option value={limit}>{limit} followers</option>
									{/each}
								</select>
							</label>
						{:else if machine.role === 'writer'}
							{#if table && canIndex(table)}
								<button class="game-key" aria-pressed={!!machine.tableIndex}
									title="Rebuild from the original plans before the shift. Every save maintains the extra lookup."
									onclick={changeTableIndex}>
									{cursor > 0 ? machine.tableIndex ? 'Restart and remove' : 'Restart and add'
										: machine.tableIndex ? 'Remove' : 'Add'} {table.index.group} index
								</button>
								<p>Group by {table.index.group} · {table.index.order.map(term => term.field + (term.descending ? ' ↓' : ' ↑')).join(' · ')}</p>
							{/if}
							<button class="game-key" onclick={() => revise(() => world.s.policy.sync = !policy.sync)}>Default SQL writes · {policy.sync ? 'Wait for replica' : 'Local receipt'}</button>
						{/if}
						{#if poolTimeout}
							<button class="game-key" onclick={() => inspectCall(poolTimeout)}>Follow pool timeout #{poolTimeout.id}</button>
						{/if}
						{#if routeFailure}
							<button class="game-key" onclick={() => { stop(); showRequest(routeFailure); }}>
								{machine.role === 'app' ? 'Follow interrupted request' : 'Follow request with no app route'} #{routeFailure.id}
							</button>
						{/if}
						<button class="game-key" onclick={() => power(selected)}>{machine.online ? 'Take offline' : 'Restore power'}</button>
					{/if}
					{#if machine.role !== 'app' || appSection === 'Wiring'}
						<button class="game-key" onclick={() => map?.focusCableSource(selected)}>Connect cable</button>
						{#each wires as [a,b,id]}
							{@const peer = a === selected ? b : a}
							<div class="reading">
								<button class="game-key" onclick={() => find(peer)}>{a === selected ? '→' : '←'} {peer}</button>
								{#if id}<button class="game-key" onclick={() => power(id)}>{world.net.cables.get(id)?.online ? 'Cut' : 'Restore'}</button>{/if}
							</div>
						{/each}
					{/if}
				{/if}
			{/if}
		</aside>
	{/if}
	<footer class="window desktop-panel desktop-window" bind:this={roofTransport} bind:offsetHeight={footerHeight}>
		<div class="services">
			{#if outage}
				<button class="game-key" onclick={() => find(outage.station)}>
					{outage.name} · {outageActive ? 'cut until ' + outage.end / 1000 + ' s'
						: scheduledOutage ? 'cut ' + outage.start / 1000 + '–' + outage.end / 1000 + ' s'
						: outageEnabled ? 'cut target missing' : 'no scheduled cut'}
				</button>
				<button class="game-key" title="Start the same shift with the current installation" onclick={compareOutage}>
					{outageEnabled ? 'Compare without cut' : 'Repeat with cut'}
				</button>
			{/if}
			{#if study === 'audience'}
				<a class="game-key" href={districtUrl(size, hybrid, study, round === 1 ? 2 : 1)}
					title="Keep your installation and restart with a different mix of customer requests">
					{round === 1 ? 'Round 2 · Add headlines' : 'Round 1 · Live newsletter'}
				</a>
				<button class="game-key" onclick={() => find(feedInbox)}>Subscriber inbox</button>
				<button class="game-key" onclick={() => { find(feedPilot); selectHandler('feed'); }}>Collection pilot</button>
				{#if round === 2}
					{@const host = machine?.role === 'app' && handles(machine, 'feed') ? machine.id : feedPilot}
					<button class="game-key" title="Fit the 4×5 Open collection circuit on this host. Undo restores its current fittings."
						onclick={() => fitAudienceBriefing(host)}>Fit briefing on {host}</button>
				{/if}
			{/if}
			{#if study === 'receipts'}
				{#each receiptTraffic as { operation, promiseMs, requireReplicaAck }, index}
					{@const tally = score.receipts[index]}
					<span>{verbs[operation]} · {requireReplicaAck ? 'two copies' : 'fast receipt'} · {promiseMs} ms
						{#if tally} · {tally.timely}/{tally.offered}{/if}</span>
				{/each}
			{/if}
			{#if study === 'flight-record'}
				<button class="game-key" onclick={() => { clear(); find('app-4'); selectHandler('linked-write'); selectSocket(12); }}>Save roof</button>
			{/if}
			{#if score.library.length}
				{#if rootVault}
					<button class="game-key" onclick={() => { clear(); find(rootVault!.id); }}>{rootVault.title} vault</button>
				{/if}
				{#each score.library as { operation, sample, timely, offered }}
					{#if offered}
						<button class="game-key" disabled={!sample} onclick={() => inspectCall(sample)}
							title="Inspect the latest missed promise or a completed visit">
							{operation === 'linked-read' ? 'Reads' : 'Saves'} · {timely}/{offered}
						</button>
					{/if}
				{/each}
			{/if}
			{#if score.sections.length > 1 || (study === 'audience' && round === 2)}
				{#each score.sections as { section, timely, offered, sample }}
					<button class="game-key" disabled={!sample} title="Follow a request for these sections" onclick={() => inspectCall(sample)}>
						{sectionName[section]} · {timely}/{offered}
					</button>
				{/each}
			{:else if focusOperation && score.focused}
				<span title="Correct replies within the customer's promise">{verbs[focusOperation]} · {score.focused.timely}/{score.focused.offered}</span>
			{/if}
			{#each score.services as [name, service]}
				<button class="game-key" title="Follow a customer through these machines" onclick={() => follow(name)}>
					{name} · {service.timely}/{service.offered}
				</button>
			{:else}
				{#if study === 'refit'}
					<span>Rae saves four refits together at 8.5 s. Confirm each in {refitPromises.saveMs} ms and return her newest four plans in {refitPromises.readMs} ms.</span>
				{:else if study === 'flight-record'}
					<span>Rae signs off Moth at 5.5 s and keeps Vane editable at 6.5 s. At 12.5 s she changes engine 17 from Green to Purple. Moth must show the engine she flew. Vane must show the revised engine. Each reply has 240 ms.</span>
				{:else if study === 'audience'}
					<span>{round === 2
						? 'Same followers, same roofs. Return three schematic posts in 240 ms. Some readers also want the launch headline in 360 ms.'
						: 'Kit posts to 256 followers. Each workshop has 16. The live newsletter shows each reader’s newest three schematic posts within 240 ms.'}</span>
				{:else if study === 'rollout'}
					<button class="game-key" onclick={() => find(rolloutPilot)}>Feed pilot · {rolloutPilot}</button>
					<span>Jo needs the latest rocket schematics. Can a short read deadline help one roof and hurt the fleet?</span>
				{:else if study === 'receipts'}
					{#each receiptHosts as host}<button class="game-key" onclick={() => { find(host); selectHandler('publish'); }}>{host} · Publishing</button>{/each}
					<span>Crews need a confirmed copy of the launch headline and a quick link to share it.</span>
				{:else}
					<span>{study === 'deadline' ? 'The briefing shares a busy posts replica. Test a read deadline on app-4’s first Call.'
						: study === 'batch' ? 'Rae’s plans share engines. Compare one SQL query per plan with Batch keys on the Query Builder.'
						: study === 'keys' ? 'Follow the engine ID returned by Plans. Cone-only readers need one query.'
						: parallel ? 'Return both records within 240 ms. Follow the split briefing on app-4.'
						: outage ? hybrid ? 'Keep crews watching the launch during the WAN cut. Compare the same requests after editing the floor.'
							: 'Keep the launch feed current when one gateway goes down. Compare the same requests after editing the floor.'
						: study ? 'Deliver the headline and the latest feed together. Compare app, app-2 and app-4, or route the briefing to your own roof.'
						: hybrid ? 'Cloud video and feed traffic share one WAN. Can the previews make it back in ' + cityPromiseMs + ' ms?'
						: 'Keep posts, chat, search and videos online. Select a Node.js server to change which requests it handles.'}</span>
				{/if}
			{/each}
			{#if olderPage}
				<button class="game-key" onclick={() => inspectCall(olderPage)}>Older feed page</button>
			{/if}
		</div>
		<nav>
			<button class="game-key primary" onclick={toggle}>{running ? 'Pause' : finished ? 'Replay' : 'Run'}</button>
			{#if openRoof}
				<button class="game-key" disabled={finished || !machine?.online} onclick={nextModule}
					title="Advance up to one second to the next operation on this handler">Next module</button>
			{/if}
			<button class="game-key" disabled={finished} onclick={() => jump(Math.min(end,world.now + 1000))}>+1 s</button>
			<button class="game-key" disabled={finished} onclick={() => jump(end)}>Finish</button>
			<button class="game-key" aria-pressed={realTime}
				title={realTime ? 'Switch to 1× to follow roof work' : 'Switch to real time for the whole shift'}
				onclick={() => realTime = !realTime}>{realTime ? 'Real time' : '1×'}</button>
			<button class="game-key" aria-label="High traffic" aria-pressed={highTraffic}
			title={highTraffic ? 'Restart with standard traffic' : readStress
					? 'Replay the same saves with ' + stressTrafficRate + '× as many page reads' : 'Restart with ' + stressTrafficRate + '× offered traffic'}
			onclick={changeTraffic}>{highTraffic ? (readStress ? 'Reads ' : 'Traffic ') + stressTrafficRate + '×' : 'Standard traffic'}</button>
			<span>{(cursor / 1000).toFixed(openRoof ? 3 : 1)} / {launchSeconds} s</span>
			<button class="game-key" onclick={() => { stop(); clear(); adding = true; }}>Build</button>
			<button class="game-key" disabled={!previous} onclick={() => previous && restore(previous)}>Undo</button>
			<button class="game-key" onclick={() => restore(starter())}>Starter</button>
			<CameraControls controls={map?.controls} />
			{#if lastScreening}
				<button class="game-key" onclick={() => showScreening(lastScreening!.id)}>Screening crew {lastScreening.id}</button>
			{/if}
			{#if watched}
				<button class="game-key" disabled={!watched.current} onclick={() => inspectCall(watched?.current)}>
					#{watched.before.id} · {watched.current?.quality ?? 'Pinned'}
				</button>
			{/if}
			{#if finished}
				<span>{score.missing} failed · {score.checkedFreshness - score.fresh + score.staleFeeds} stale · ${score.cost.toFixed(3)}</span>
			{:else}
				<span>{scene.activeCables} active links</span>
			{/if}
			{#if carriedHandler}
				<span>Carrying {verbs[carriedHandler.operation]} from {carriedHandler.source} · Select a Node.js roof</span>
				<button class="game-key" onclick={putAwayHandler} title="Put away handler (Escape)">Put away handler</button>
			{/if}
			<span role="status">{notice || map?.controls.toolHint || (contact ? '#' + contact.id + ' · Socket ' + (contact.index + 1)
				: contact === null ? 'No module ran on this handler during the step'
				: edited ? 'Replay to measure changes' : finished ? '' : 'Drag to pan · Scroll to zoom')}</span>
		</nav>
	</footer>
</div>

<style>
	.lab { position: fixed; inset: 0; --dock-clearance: 104px; font: var(--game-label); }
	main { position: absolute; inset: 0; }
	header,footer,aside { z-index: 5; position: absolute; margin: 6px; font: inherit; }
	header,nav,.services,.reading,.route { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
	header { top: 0; left: 0; right: 0; gap: 8px; }
	header b { margin-left: auto; }
	a { color: inherit; padding: 7px; }
	a[aria-current] { background: var(--desktop-title); color: white; }
	.lab footer { display: block; bottom: 0; left: 0; right: 0; }
	button { font: inherit; min-height: 32px; }
	.services { min-height: 35px; margin-bottom: 3px; }
	.services button { flex: 1; }
	aside { right: 0; top: calc(var(--toolbar-height) + 6px); width: min(342px,34vw); max-height: calc(100% - var(--toolbar-height) - var(--footer-height) - 24px); overflow: auto; padding: 8px; }
	.schematic-inspector { width: min(640px, 52vw); }
	aside strong { display: block; padding: 8px 0; }
	aside button { margin: 2px 0; }
	.inspector-title { gap: var(--ui-gap); margin-bottom: var(--ui-gap); }
	.inspector-title .window-close { flex: 0 0 var(--ui-tool-size); margin: 0; }
	.app-sections { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ui-gap); margin-bottom: 4px; }
	.app-sections button { display: flex; align-items: center; justify-content: center; gap: 4px; min-height: 28px; }
	@media (max-width: 700px) {
		.app-inspector, .schematic-inspector { width: min(520px, calc(100% - 28px)); max-height: 46%; top: auto; bottom: calc(var(--footer-height) + 5px); }
		.schematic-inspector { max-height: calc(100% - var(--toolbar-height) - var(--footer-height) - 28px); }
	}
	.reading { justify-content: space-between; padding: 5px 0; border-top: 1px solid var(--lunar-edge); }
	.reading b { overflow-wrap: anywhere; }
	nav span,.services span { padding-inline: 8px; }
</style>
