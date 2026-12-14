<script lang="ts">
	import MachineSize from './MachineSize.svelte';
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import PracticeTraffic from '$lib/measure/PracticeTraffic.svelte';
	import { MonitorTransitions, type RunRecorder } from '$lib/measure/run';
	import { playCue } from '$lib/audio/cues';
	import { finishRun } from '$lib/factory/finish-run';
	import ReplyTrace from '$lib/factory/ReplyTrace.svelte';
	import ReplyControls from '$lib/factory/ReplyControls.svelte';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import { publishingArt, stackLabel } from '$lib/factory/stack-art';
	import MachineBadge from '$lib/factory/MachineBadge.svelte';
	import GameShell from '$lib/ui/GameShell.svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import { onMount, tick } from 'svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { Sandbox, waveSeconds } from '$lib/factory/sandbox';
	import Plot from '$lib/factory/Plot.svelte';
	import Operations from '$lib/factory/Operations.svelte';
	import RoutingInspector from '$lib/factory/RoutingInspector.svelte';
	import MapView from '$lib/factory/Map.svelte';
	import {
		setReplyBlock,
		copyBoard,
		wireExplanation, fiberInstruction,
		machines, serviceCapacity,
		deckBounds, moveMachine,
		resizeMachine,
		type Kind,
		type CableRims, type Connection,
	} from '$lib/factory/topology';
	import { advanceSeconds } from '$lib/factory/clock';
	import { PaceClock, sandboxSpeed, sandboxTiming } from '$lib/game/pace';
	import type { LiveModel } from '$lib/ui/pace-loop';
	import { linkVisitor, advertiser } from '$lib/factory/reporting';
	import { faultNames, worldDrills } from '$lib/factory/world-events';
	import { services, audienceGoal, qualificationWaves } from '$lib/factory/app-growth';
	import { newSeed } from '$lib/factory/incidents';
	import type { Policy } from '$lib/factory/video';
	import '../../routes/factory.css';
	import AudienceTable from '$lib/factory/AudienceTable.svelte';
	import { changeService, serviceSnapshot } from '$lib/factory/service';
	import { sandboxKey as saveKey, rememberWorkshop } from '$lib/factory/workshops';
	import type { Trace } from '$lib/factory/workload';
	import type { SandboxWaveRecord } from '$lib/factory/sandbox-state';
	import ScenarioScorecard from '$lib/factory/ScenarioScorecard.svelte';
	import { countMetric, histogramMetrics, readScorecards, type Scorecard } from '$lib/factory/scorecard';
	import { goto } from '$app/navigation';
	import { available, choices, command, find, flag, id, mountMoonTools, optional, page, string, whole } from '$lib/factory/webmcp/tools';
	import { cable, deckActions, deckView, machine, replyCable, validRouteEdit, wireDetails } from '$lib/factory/webmcp/deck';
	import { compareCampaign } from '$lib/factory/link-experiment';
	import type { Machine } from '$lib/factory/topology';
	const equipment = ['router', 'app', 'balance', 'cache', 'replica', 'primary'] as const;
	const demands = [0.5, 1, 1.5, 2] as const;
	const policies = ['Arrival order', 'Previews first', 'HD first'] as const;
	const buffers = [40, 80, 160, 240] as const;
	let panel = $state('Factory');

	let bench = $state<Operations>();
	const apps = [
		{ key: 'feed', icon: 'Newspaper' as const },
		{ key: 'shop', icon: 'ShoppingBag' as const },
		{ key: 'video', icon: 'Video' as const },
		{ key: 'links', icon: 'Link2' as const },
	] as const;
	let map = $state<MapView>();
	const buildKinds = ['router', 'app', 'balance', 'cache', 'replica', 'primary'] as const;
	let paletteOpen = $state(false);
	let monitoredTrace = $state.raw<Trace>();
	async function inspectMonitor(target: string) {
		if (settings) close();
		monitoredTrace = undefined;
		selected = '';
		paletteOpen = false;
		if (target.startsWith('wire:') && data.board.links.some(link => link[2] === target.slice(5))) {
			await inspectBench('wire', target.slice(5));
			return;
		}
		if (target.startsWith('node:') && data.board.nodes.some(node => node.id === target.slice(5))) {
			panel = 'Factory';
			selected = target.slice(5);
			await focusInspector();
			return;
		}
		if (target === 'services') {
			panel = 'Services';
			return;
		}
		panel = 'Operations';
		monitoredTrace = target === 'trace:stale' ? sim.state.network.lastStaleRead
			: target === 'trace:request' ? sim.state.network.lastFailedRead : undefined;
		if (monitoredTrace) {
			await tick();
			document.querySelector<HTMLElement>('.monitored-trace h2')?.focus();
		}
	}
	async function inspectBench(kind: 'wire' | 'pool', id: string) {
		selected = '';
		panel = 'Operations';
		await tick();
		bench?.inspect(kind, id);
	}
	async function focusInspector() {
		await tick();
		document.querySelector<HTMLButtonElement>('dialog.inspection[open] .window-close')?.focus({ preventScroll: true });
	}
	function closeInspector() {
		const id = selected;
		selected = '';
		tick().then(() => map?.focusNode(id));
	}
	function dismiss() {
		if (settings) close();
		else if (selected && panel === 'Factory') closeInspector();
		else if (panel === 'Factory' && map?.dismissTool()) return true;
		else if (paletteOpen) paletteOpen = false;
		else if (panel !== 'Factory') panel = 'Factory';
		else return false;
		return true;
	}
	let sim = $state.raw(Sandbox.workshop(7143)),
		revision = $state(0),
		running = $state(true),
		speed = $state(sandboxSpeed),
		ready = $state(false);
	// The floor plays on the shell's loop. The playhead follows the Sandbox's own clock, so a request crosses a
	// cable at the moment the model sends it.
	const pace = new PaceClock();
	let stale = false;
	const live: LiveModel = {
		active: () => ready && running,
		pace: () => sandboxTiming.pace,
		traffic: () => sim.traffic,
		// Waves are timed in real seconds, so a quiet floor is not skipped over.
		busy: () => true,
		now: () => sim.now,
		advance(target) {
			const { time, service, lastWave } = sim.state, prepared = service.preparation;
			sim.advanceTo(target);
			if (sim.state.time !== time || service.preparation !== prepared) secondClosed(lastWave?.wave);
			return sim.now;
		},
		changed() {
			if (!stale) return;
			stale = false;
			revision++;
		},
	};
	/** A simulated second ended: a finished wave is scored, the panels refresh and the floor is saved. */
	function secondClosed(wave: number | undefined) {
		if (sim.state.lastWave && sim.state.lastWave.wave !== wave) finishRun(waveCard(sim.state.lastWave));
		stale = true;
		save();
	}
	let placing = $state<Kind | null>(null),
		selected = $state(''),
		settings = $state(false),
		resetConfirm = $state(false),
		msg = $state(''),
		saveFailed = $state(false);
	let practiceTarget=$state('');
	let timer: ReturnType<typeof setTimeout>;
	const data = $derived.by(() => {
		revision;
		const s = sim.state;
		return {
			...s,
			service: serviceSnapshot(s.service),
			audience: sim.audienceRows,
			product: { ...s.product, live: { ...s.product.live } },
			launched: Object.values(s.product.live).filter(Boolean).length,
			board: copyBoard(s.board),
			total: { ...s.total },
			since: { ...s.since },
			pipeline: { ...s.pipeline },
			result: [...s.trend],
			recent: [...s.recent],
			log: [...s.log],
			backlog: sim.pendingClicks,
			pending: s.jobs.length,
			capacity: sim.allocation,
			lease: sim.rent,
			phase: sim.phase,
			wave: sim.wave + 1,
			current: sim.current,
			next: sim.next,
			reportingPath: sim.reportingPath,
			event: sim.event,
			failedWire: sim.failedWire,
			routing: selected ? sim.inspectRouting(selected) : null,
			monitor: sim.monitorSnapshot(),
			qualification: sim.qualification,
			previousQualification: s.previousQualification,
		};
	});
	const node = $derived(data.board.nodes.find((n) => n.id === selected));
	const fiber = $derived(data.board.nodes.find((node) => node.kind === 'client'));
	const clock = (t: number) =>
		String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
	const ratio = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1) + '%' : '—');
	// A paused construction edit can be undone until the next independent world change.
	// Use the in-memory checkpoint even when browser storage is unavailable.
	let checkpoint = $state<string | null>(null);
	function rememberLayout() {
		checkpoint = running ? null : JSON.stringify(sim.save());
	}
	function undoLayout() {
		const previous = Sandbox.restore(checkpoint);
		if (!previous) return;
		sim = previous;
		pace.reset(sim.now);
		say('Previous layout restored.');
		selected = '';
		placing = null;
		commit();
	}
	/** The player changed something: it takes effect on the second under way, the panels refresh and it is saved. */
	function commit(layoutEdit = false) {
		if (!layoutEdit) checkpoint = null;
		sim.rewire();
		revision++;
		save();
	}
	function save() {
		try {
			localStorage.setItem(saveKey, JSON.stringify(sim.save()));
			saveFailed = false;
		} catch {
			saveFailed = true;
		}
	}
	function say(text: string) {
		msg = text;
		clearTimeout(timer);
		timer = setTimeout(() => (msg = ''), 2800);
	}
	/** Skips ahead by whole seconds, for a manual step or a tool. The first step ends the second under way. */
	function advance(n: number) {
		const wave = sim.state.lastWave?.wave;
		advanceSeconds(sim, n);
		pace.reset(sim.now);
		if (sim.state.lastWave && sim.state.lastWave.wave !== wave) finishRun(waveCard(sim.state.lastWave));
		commit();
	}
	let measurementResultOpen = $state(false);
	let measuredWave = $state.raw<Scorecard>();
	function* measure(_opener: HTMLButtonElement, run: RunRecorder) {
		const test = sim.bench(run.log.seed);
		const monitor = new MonitorTransitions();
		for (let time = 0; time < waveSeconds; time++) {
			test.tick();
			const events = monitor.read(test.monitorSnapshot());
			if ([0,10,24,40,54].includes(time)) events.push({at: time, kind: 'traffic',
				label: (time === 24 || time === 54) ? 'Author edits the featured post' : time === 0 ? 'Public traffic begins' : 'Creators submit uploads'});
			yield { stage: test.state.lastWave?.workload ?? test.current.name, elapsed: time + 1, total: waveSeconds, goals: [], events };
		}
		if (test.state.lastWave) {
			const card = { ...waveCard(test.state.lastWave), stage: 'Measured wave', log: run.log };
			measuredWave = finishRun(card) ?? card; measurementResultOpen = true;
		}
	}
	function waveCard(record: SandboxWaveRecord): Scorecard {
		const { outcomes: o } = record;
		const uptime = record.uptime;
		return { scenario: 'Sandbox', stage: 'Completed waves', version: record.modelVersion ?? 1,
			workload: 'Wave ' + record.wave + ' · ' + record.workload + ' · Seed ' + record.seed
				+ ' · Model ' + (record.modelVersion ?? 1) + ' · Closed at ' + record.demand + '× demand · Random incidents ' + (record.incidents ? 'on' : 'off'),
			design: record.design,
			rows: [
				countMetric('feed', 'Feed reads served', o.served - o.shopServed, o.web - o.shopReads),
				countMetric('shop', 'Marketplace reads served', o.shopServed, o.shopReads),
				countMetric('authors', 'Fresh author rereads', o.fresh, o.authors),
				countMetric('previews', 'Timely previews', o.timelyPreviews, o.uploads),
				countMetric('redirects', 'Redirect receipts', o.accepted, o.clicks),
				countMetric('reports', 'Click reports settled on time', o.timelyClicks, o.clicks),
				countMetric('uptime-feed', 'Feed observed uptime', uptime?.feed.replySeconds ?? 0, uptime?.feed.demandSeconds ?? 0),
				countMetric('uptime-shop', 'Marketplace observed uptime', uptime?.shop.replySeconds ?? 0, uptime?.shop.demandSeconds ?? 0),
				countMetric('uptime-links', 'Link redirect observed uptime', uptime?.links.replySeconds ?? 0, uptime?.links.demandSeconds ?? 0),
				countMetric('uptime-video', 'Upload acknowledgement observed uptime', uptime?.video.replySeconds ?? 0, uptime?.video.demandSeconds ?? 0),
				{ id: 'qualified-wave', label: 'Standard scoring wave', value: record.standard ? 'Eligible' : 'Practice' },
				{ id: 'qualification', label: 'Standard service qualification', value: record.qualified ? 'Qualified' : 'In progress' },
				{ id: 'peak-lease', label: 'Peak lease', value: record.peakLease, unit: '$/hr' },
				{ id: 'accrued-lease', label: 'Lease accrued this wave', value: +(record.rentSeconds / 3600).toFixed(3), unit: '$' },
				...histogramMetrics(record.timing, 'Successful public response'),
			],
		};
	}
	function nextWave() {
		advance(waveSeconds - sim.phase);
	}
	function reset() {
		sim = Sandbox.workshop(newSeed());
		pace.reset();
		running = true;
		placing = null;
		selected = '';
		resetConfirm = false;
		settings = false;
		commit();
	}
	function workerCount(which: 'count' | 'video') {
		return which === 'video' ? sim.state.videoSlots : sim.state.pipeline.workers;
	}
	function setWorkers(which: 'count' | 'video', count: number) {
		if (which === 'video') sim.state.videoSlots = count;
		else sim.state.pipeline.workers = count;
		commit();
	}
	function workers(which: 'count' | 'video', change: number) {
		setWorkers(which, Math.max(0, Math.min(32, workerCount(which) + change)));
	}
	function serviceAction() {
		const before = sim.state.service.phase;
		changeService(sim.state.service);
		if (before !== sim.state.service.phase && sim.state.service.phase === 'online') playCue('online');
		running = true;
		commit();
	}
	function launch(key: keyof typeof services) {
		sim.launch(key);
		commit();
	}
	function startDrill(key: ReturnType<typeof worldDrills>[number]['key']) {
		if (!sim.startFault(key)) return false;
		settings = false;
		commit();
		return true;
	}
	function setDemand(value: number) {
		sim.setDemand(value);
		commit();
	}
	function setIncidents(enabled: boolean) {
		sim.setIncidents(enabled);
		commit();
	}
	function setAuthority(enabled: boolean) {
		const ingress = sim.state.board.nodes.find(node => node.kind === 'client');
		if (!ingress) return;
		ingress.externalAuthority = enabled;
		commit();
	}
	function nameApp(name: string) {
		sim.state.product.name = name.trim() || 'Moonbase';
		commit();
	}
	function setPipeline<K extends 'mode' | 'buffer'>(key: K, value: typeof sim.state.pipeline[K]) {
		sim.state.pipeline[key] = value;
		commit();
	}
	function setMirror(enabled: boolean) {
		sim.setMirror(enabled);
		if (enabled) say('Wire the click workers to the reporting mirror.');
		commit();
	}
	function setVideoPolicy(policy: Policy) {
		sim.state.policy = policy;
		commit();
	}
	function setMachineOption(target: Machine, key: 'healthChecks' | 'independentTransit' | 'splitRouting', value: boolean) {
		rememberLayout();
		target[key] = value;
		commit(true);
	}
	function blockReplies(id: string, blocked: boolean) {
		rememberLayout();
		setReplyBlock(sim.state.board, id, blocked);
		commit(true);
	}
	function changeRouting(target: Machine, field: 'writerId' | 'sourceId' | 'replicationPaused', value: string | boolean) {
		rememberLayout();
		if (field === 'replicationPaused') target.replicationPaused = value === true;
		else target[field] = String(value);
		commit(true);
	}
	function promote(id: string) {
		if (!sim.promote(id)) return false;
		commit(true);
		say('Reader promoted at its applied version.');
		return true;
	}
	function authorRouting(enabled: boolean) {
		rememberLayout();
		sim.state.board.authorPrimary = enabled;
		commit(true);
	}
	function replicaShare(percent: number) {
		rememberLayout();
		sim.state.board.replicaShare = percent;
		commit(true);
	}
	function build(k: Kind) {
		paletteOpen = false;
		placing = placing === k ? null : k;
		selected = '';
		if (placing) void tick().then(() => map?.focusPlacement());
	}
	function put(x: number, y: number) {
		if (!placing) return;
		rememberLayout();
		const n = sim.install(placing, x, y);
		placing = null;
		if (n) {
			playCue('install');
		}
		commit(true);
		return n;
	}
	function move(id: string, x: number, y: number) {
		const n = sim.state.board.nodes.find((n) => n.id === id);
		if (n) {
			moveMachine(n, x, y, deckBounds(sim.state.board).y);
			revision++;
		}
	}
	function connect(a: string, b: string, replace?: Connection, rims?: CableRims) {
		const previous = checkpoint;
		rememberLayout();
		if (sim.connect(a, b, replace, rims)) {
			playCue('connect');
			commit(true);
			say(wireExplanation(sim.state.board, a, b));
			return true;
		} else {
			checkpoint = previous;
			say('Choose two different devices without an existing cable in this direction.');
		}
	}
	function disconnect(a: string, b: string) {
		rememberLayout();
		sim.disconnect(a, b);
		commit(true);
		say('Connection removed.');
	}
	function remove(id: string) {
		rememberLayout();
		sim.remove(id);
		selected = '';
		commit(true);
	}
	function resize(id: string, n: number) {
		const m = sim.state.board.nodes.find((n) => n.id === id);
		if (m) {
			rememberLayout();
			resizeMachine(m, n);
			commit(true);
		}
	}
	function toggleChecks(id: string) {
		const m = sim.state.board.nodes.find((n) => n.id === id);
		if (m) setMachineOption(m, 'healthChecks', m.healthChecks === false);
	}
	function close() {
		selected = '';
		settings = false;
		resetConfirm = false;
		placing = null;
	}
	function closeFloorTools() {
		close();
		paletteOpen = false;
		map?.dismissTool();
	}
	function toolClock() {
		return { seconds: sim.state.time, running, speed, service: serviceSnapshot(sim.state.service) };
	}
	function toolMetrics() {
		const s = sim.state;
		return { users: s.product.users, repliesPerSecond: s.lastServed, leasePerHour: sim.rent,
			pendingClicks: sim.pendingClicks, unfinishedRenders: s.jobs.length, totals: s.since };
	}
	function inspectLinks() {
		return sim.linkInspectors.map(wire => ({
			id: wire.id, label: wire.label, bandwidth: wire.bandwidth, buffer: wire.buffer,
			queued: wire.queued, lastSent: wire.lastSent, down: wire.down, reporting: wire.reporting,
			replies: 'replies' in wire ? wire.replies : undefined,
		}));
	}
	function inspectPools() {
		return sim.databasePools;
	}
	function registerGameplayTools() {
		const installed = (id: string) => machine(sim.state.board, id);
		const build = deckActions({
			board: () => sim.state.board, kinds: equipment,
			place: (kind, point) => {
				paletteOpen = false;
				selected = '';
				placing = kind;
				return put(point.x, point.y);
			},
			move: (node, point) => {
				rememberLayout();
				move(node.id, point.x, point.y);
				commit(true);
			},
			wire: connect, unwire: ([from, to]) => disconnect(from, to),
			resize: (node, level) => resize(node.id, level - node.level), remove: node => remove(node.id),
			undo: () => {
				available(!running && checkpoint, 'Pause the clock to undo the latest eligible construction edit.');
				undoLayout();
			},
		});
		const configure = {
			clock: command('Pause, resume, or set playback speed. 64 is real time.', { running: optional(flag), speed: optional(choices(sandboxTiming.speeds)) },
				({ running: next, speed: rate }) => {
					if (next !== undefined) running = next;
					if (rate !== undefined) speed = rate;
					return toolClock();
				}),
			app_name: command('Change the name of the Sandbox app.', { name: string(28) }, ({ name }) => {
				nameApp(name);
				return { name: sim.state.product.name };
			}),
			demand: command('Set the traffic demand multiplier.', { multiplier: choices(demands) }, ({ multiplier }) => {
				setDemand(multiplier);
				return { multiplier };
			}),
			random_incidents: command('Enable or disable random world incidents.', { enabled: flag }, ({ enabled }) => {
				setIncidents(enabled);
				return { enabled };
			}),
			dns_authority: command('Lease or release an independent DNS authority.', { enabled: flag }, ({ enabled }) => {
				setAuthority(enabled);
				return { enabled };
			}),
			workers: command('Set the requested render or click counting allocation.', {
				pool: choices(['count', 'video'] as const), count: whole(0, 32),
			}, ({ pool, count }) => {
				setWorkers(pool, count);
				return { pool, count, allocation: sim.allocation };
			}),
			video_policy: command('Set render queue scheduling.', { policy: choices(policies) }, ({ policy }) => {
				setVideoPolicy(policy);
				return { policy };
			}),
			click_acknowledgement: command('Choose whether the redirect waits for durable enqueue or counting.', {
				mode: choices(['buffered', 'inline'] as const),
			}, ({ mode }) => {
				setPipeline('mode', mode);
				return { mode };
			}),
			click_buffer: command('Set the durable click buffer capacity.', { events: choices(buffers) }, ({ events }) => {
				available(sim.state.pipeline.mode === 'buffered', 'Enable buffered acknowledgement before changing this queue.');
				setPipeline('buffer', events);
				return { events };
			}),
			reporting_mirror: command('Install or remove the reporting mirror.', { enabled: flag }, ({ enabled }) => {
				setMirror(enabled);
				return { enabled, reportingPath: sim.reportingPath };
			}),
			machine_option: command('Set the health-check, independent-transit, or split-routing control for a machine.', {
				id, option: choices(['healthChecks', 'independentTransit', 'splitRouting'] as const), enabled: flag,
			}, ({ id, option, enabled }) => {
				const node = installed(id);
				const kinds = { healthChecks: 'balance', independentTransit: 'router', splitRouting: 'counter' };
				available(node.kind === kinds[option], 'This option is unavailable on that machine type.');
				setMachineOption(node, option, enabled);
				return { id, option, enabled };
			}),
			storage_route: command('Set a writer or replication source by machine ID.', {
				id, route: choices(['writerId', 'sourceId'] as const), target: id,
			}, ({ id, route, target }) => {
				const node = installed(id);
				validRouteEdit(node, sim.inspectRouting(id), route, target);
				changeRouting(node, route, target);
				return { id, route, target };
			}),
			replication_paused: command('Pause or resume replication.', { id, paused: flag }, ({ id, paused }) => {
				const node = installed(id);
				available(node.kind === 'replica', 'Select a replica.');
				changeRouting(node, 'replicationPaused', paused);
				return { id, paused };
			}),
			author_primary: command('Set whether author reads use the primary.', { enabled: flag }, ({ enabled }) => {
				authorRouting(enabled);
				return { enabled };
			}),
			replica_share: command('Set the percentage of public reads sent to replicas.', {
				percent: choices(Array.from({ length: 21 }, (_, index) => index * 5)),
			}, ({ percent }) => {
				available(sim.state.board.nodes.some(node => node.kind === 'replica'), 'Install a replica first.');
				replicaShare(percent);
				return { percent };
			}),
			block_replies: command('Block or restore return traffic on a cable.', { id, blocked: flag }, ({ id, blocked }) => {
				replyCable(sim.state.board, id);
				blockReplies(id, blocked);
				return { id, blocked };
			}),
			link_bandwidth: command('Set a network link bandwidth in events per second.', {
				id, bandwidth: choices([1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024] as const),
			}, ({ id, bandwidth }) => {
				cable(sim.state.board, id);
				sim.tuneLink(id, 'bandwidth', bandwidth);
				commit();
				return { id, bandwidth };
			}),
			link_buffer: command('Set a network link send buffer in events.', {
				id, buffer: choices([0, 4, 8, 16, 32, 64, 128] as const),
			}, ({ id, buffer }) => {
				cable(sim.state.board, id);
				sim.tuneLink(id, 'buffer', buffer);
				commit();
				return { id, buffer };
			}),
			database_pool: command('Set the database connection limit. Use zero for automatic capacity.', {
				id, limit: choices([0, 1, 2, 4, 8, 16, 32, 64] as const),
			}, ({ id, limit }) => {
				const node = installed(id);
				available(node.kind === 'primary' || node.kind === 'replica', 'Select a database machine.');
				sim.tunePool(id, limit);
				commit();
				return { id, limit };
			}),
		};
		const play = {
			service: command('Set public service online or offline.', { online: flag }, ({ online }) => {
				const phase = sim.state.service.phase;
				if (phase === (online ? 'online' : 'offline')) return toolClock();
				available(phase !== 'preparing' || online, 'Open the service before taking it offline.');
				serviceAction();
				return toolClock();
			}),
			launch_service: command('Release a product service to all users.', {
				service: choices(apps.map(app => app.key)),
			}, ({ service }) => {
				launch(service);
				return { service, launched: sim.state.product.live[service] };
			}),
			trip_target: command('Trip an installed device or cable for twelve simulated seconds.', { id }, ({ id }) => {
				available(sim.tripTarget(id),'Select an installed target while the service is active and no incident is running.');
				commit();
				return sim.event;
			}),
			incident_drill: command('Launch an available simulated outage drill.', {
				drill: choices(worldDrills(sim.state.board).map(item => item.key)),
			}, ({ drill }) => {
				available(worldDrills(sim.state.board).find(item => item.key === drill)?.available && startDrill(drill),
					'This drill needs a live service, enabled incidents, a connected target, and no active incident.');
				return sim.event;
			}),
			next_wave: command('Finish this wave immediately and return its scorecard.', {}, () => {
				available(sim.state.service.phase !== 'preparing', 'Open the service before advancing to the next wave.');
				nextWave();
				return { clock: toolClock(), scorecard: sim.state.lastWave && waveCard(sim.state.lastWave) };
			}),
			promote_replica: command('Promote an initialized replica at its applied version.', { id }, ({ id }) => {
				installed(id);
				available(promote(id), 'This machine has no initialized replica to promote.');
				return { id };
			}),
			pin_click: command('Pin a sampled click, or omit id to capture the next click.', {
				id: optional(whole(1, Number.MAX_SAFE_INTEGER)),
			}, ({ id }) => {
				if (id === undefined) sim.pinNext();
				else {
					find(sim.state.journeys.samples.find(sample => sample.id === id), 'click', String(id));
					sim.pinClick(id);
				}
				commit();
				return { pinned: sim.state.journeys.pinned, waiting: sim.state.journeys.pinNext };
			}),
			campaign_comparison: command('Replay the campaign burst through the three Operations bench designs.', {}, compareCampaign),
			reset_world: command('Replace the active Sandbox world and saved progress.', { confirm: flag }, ({ confirm }) => {
				available(confirm, 'Set confirm to true to replace this Sandbox save.');
				reset();
				return { clock: toolClock(), metrics: toolMetrics() };
			}),
		};
		return mountMoonTools('sandbox', goto, {
			state: () => ({
				clock: toolClock(), objective: fiberInstruction(sim.state.board) || `Grow to ${audienceGoal} users and qualify four live services.`,
				metrics: toolMetrics(), wave: sim.wave + 1, waveSecondsElapsed: sim.phase, workload: sim.current.name,
				nextWorkload: sim.next.name, activeIncident: sim.event, services: sim.state.product.live,
				buildKinds: equipment, drills: worldDrills(sim.state.board), saveAvailable: !saveFailed,
				availableActions: { nextWave: sim.state.service.phase !== 'preparing', undo: !running && !!checkpoint },
			}),
			inspect: {
				topology: ({ offset, limit }) => deckView(sim.state.board, offset, limit),
				machine: ({ id: target }) => {
					const node = installed(target ?? '');
					return { ...node, condition: sim.condition(node.id), queued: sim.queue(node), routing: sim.inspectRouting(node.id) };
				},
				cables: ({ id: target, offset, limit }) => target === undefined ? page(inspectLinks(), offset, limit) :
					{ ...wireDetails(cable(sim.state.board, target)), ...find(inspectLinks().find(wire => wire.id === target), 'link metrics', target) },
				pools: ({ id: target, offset, limit }) => target === undefined ? page(inspectPools(), offset, limit) :
					find(inspectPools().find(pool => pool.id === target), 'database pool', target),
				traces: ({ id: target, offset, limit }) => {
					const { lastTrace, lastFailedRead, lastStaleRead } = sim.state.network;
					const traces = [...new Map([lastTrace, lastFailedRead, lastStaleRead].flatMap(trace => trace ? [[trace.id, trace] as const] : [])).values()];
					return target === undefined ? page(traces, offset, limit) : find(traces.find(trace => String(trace.id) === target), 'request trace', target);
				},
				clicks: ({ id: target, offset, limit }) => {
					const { samples, pinned, pinNext } = sim.state.journeys;
					return target === undefined ? { ...page(samples, offset, limit), pinned, pinNext } :
						find(samples.find(click => String(click.id) === target), 'click', target);
				},
				bulletins: ({ offset, limit }) => {
					const { history, metrics, bulletin } = sim.monitorSnapshot();
					return { metrics, bulletin, history: page(history, offset, limit) };
				},
				audience: () => ({ audience: sim.audienceRows, cohorts: sim.state.product.cohorts, qualification: sim.qualification }),
				services: () => ({ allocation: sim.allocation, workers: sim.state.pipeline.workers,
					videoSlots: sim.state.videoSlots, videoPolicy: sim.state.policy, pipeline: sim.state.pipeline,
					reportingPath: sim.reportingPath, live: sim.state.product.live, demand: sim.state.demand }),
				scorecards: ({ offset, limit }) => page(readScorecards('Sandbox', 'Completed waves'), offset, limit),
			},
			build, configure, play,
			advance: seconds => {
				const before = sim.state.time, wave = sim.state.lastWave?.wave;
				running = false;
				advance(seconds);
				const result = sim.state.lastWave;
				return { elapsed: sim.state.time - before, clock: toolClock(), metrics: toolMetrics(),
					incident: sim.event, ...(result && wave !== result.wave && { scorecard: waveCard(result) }) };
			},
		});
	}

	onMount(() => {
		try {
			sim = Sandbox.restore(localStorage.getItem(saveKey)) ?? Sandbox.workshop(newSeed());
		} catch {
			sim = Sandbox.workshop(newSeed());
		}
		pace.reset(sim.now);
		ready = true;
		rememberWorkshop('sandbox');
		commit();
		const unmountTools = registerGameplayTools();
		return () => {
			unmountTools();
			clearTimeout(timer);
		};
	});
</script>

<svelte:head>
	<title>Sandbox · Scale Me to the Moon</title><meta
		name="description"
		content="Operate all six workloads in one persistent system design sandbox."
	/>
</svelte:head>
<div use:pixelDensity class="game-session">
	<GameShell factoryDock={{ map, result: measuredWave ? () => { measurementResultOpen = true; } : undefined, undo: checkpoint && !running ? undoLayout : undefined, build: panel === 'Factory' ? () => { map?.dismissTool(); selected = ''; paletteOpen = !paletteOpen; } : undefined }} bind:paletteOpen {measure} resumeAfterMeasure notification={msg}
		mode="Sandbox"
		title={data.product.name}
		state={data.service.phase === 'preparing' ? (running ? 'Preparing' : 'Paused') : data.service.phase === 'online' ? 'Live' : 'Offline'}
		service={data.service} {serviceAction}
		monitor={data.monitor}
		monitorMode="sandbox"
		{inspectMonitor}
		bind:speed
		speeds={sandboxTiming.speeds}
		{live} clock={pace}
		views={['Factory', 'Services', 'Operations']}
		time={clock(data.service.phase === 'preparing' ? data.service.preparation : data.service.elapsed)}
		locked={!ready}
		stats={[
			{ label: 'Audience', value: data.product.users.toLocaleString() },
			{ label: 'Throughput', value: data.lastServed, unit: '/s' },
			{ label: 'Uptime', title: 'Share of live seconds that served a public read', value: data.service.uptime?.toFixed(1) ?? '—', unit: '%' },
		]}
		bind:active={panel}
		objective={(panel === 'Factory' && fiberInstruction(data.board)) ||
			data.product.users.toLocaleString() +
				' / 10,000 users · ' +
				data.launched +
				'/4 services live'}
		bind:running
		{dismiss}
		onMenuOpen={closeFloorTools}
		onMeasureStart={() => { closeFloorTools(); panel = 'Factory'; }}
		floorHelp
		controls="Open Services to launch products and allocate compute. Operations shows links, pools and history."
	>
		{#snippet runSetup()}
			<PracticeTraffic roles={['Reader','Shopper','Author','Creator','Link visitor']} send={(role,count) => sim.testTraffic(role,count)}/>
		{/snippet}
		{#snippet menuActions(closeMenu)}
			<button
				class="secondary"
				onclick={() => {
					closeMenu();
					settings = true;
					resetConfirm = false;
				}}><PixelIcon name="Workflow" size={15} /> World settings</button
			>
		{/snippet}
		{#snippet floorOverlays()}
			{#if data.event}<section class="fault-banner" data-dock-overlay role="status">
					<PixelIcon name="Radio" size={17} />
					<div>
						<strong>{faultNames[data.event.kind]}</strong><span>
							{data.event.kind === 'storage-restart' || data.event.kind === 'shard-scaleout'
								? sim.condition(data.event.target)
								: data.event.label} · {data.event.end - data.time}s until recovery
							{#if data.event.link}
								· {data.capacity.ingressSlots} public slots · {data.capacity.count} click workers{/if}
						</span>
					</div>
					<button
						class="secondary"
						onclick={() => {
							advance(1);
						}}
					>
						Step 1s
					</button>{#if data.failedWire}<button
							class="secondary"
							onclick={() => {
								const pair = data.event?.link;
								if (pair)
									selected =
										data.board.nodes.find((n) => pair.includes(n.id) && n.kind === 'router')?.id ??
										pair[0];
							}}
						>
							Inspect link
						</button>{/if}
				</section>{/if}
		{/snippet}
	</GameShell>
	<main class="mode-workspace sandbox">
		<div class="mode-content" class:playing={panel === 'Factory'}>
			{@render sandboxView('Factory')}
			{#if panel !== 'Factory'}
				<GameWindow open title={panel} icon="Workflow" size="wide" dismiss={() => { panel = 'Factory'; }}>
					{@render sandboxView(panel)}
				</GameWindow>
			{/if}
			{#snippet sandboxView(view: string)}

			{#if view === 'Services'}
				<section class="product panel" aria-label="App launch dashboard">
					<div class="product-head">
						<div>
							<div class="micro">YOUR APP · {data.launched}/4 SERVICES LIVE</div>
							<h2>{data.product.name}</h2>
						</div>
						<div class="audience">
							<PixelIcon name="Users" size={16} /><strong>{data.product.users.toLocaleString()}</strong><span>
								active users
							</span>
						</div>
					</div>
					<div class="launch-grid">
						{#each apps as module}<div class="module">
								<PixelIcon name={module.icon} size={19} />
								<div>
									<strong>{services[module.key]}</strong><small>
										{data.product.live[module.key] ? 'Public release' : 'Beta traffic'}
									</small>
								</div>
								{#if data.product.live[module.key]}<span class="live-chip">
										<i class="led"></i> Live
									</span>{:else}<button
										class="secondary"
										disabled={!ready}
										aria-label={'Launch ' + services[module.key]}
										onclick={() => launch(module.key)}
									>
										Launch
									</button>{/if}
							</div>{/each}
					</div>
					<div class="growth">
						<progress
							aria-label="Audience goal"
							value={Math.min(data.product.users, audienceGoal)}
							max={audienceGoal}
						></progress><span>
							{data.product.achieved
								? '10,000-user population milestone reached'
								: (data.product.change >= 0 ? '+' : '') +
									data.product.change.toLocaleString() +
									' users last wave · Goal 10,000'}
						</span>
					</div>
				<details class="qualification" open={!data.qualification.achieved}>
					<summary>Standard service qualification · {data.qualification.achieved ? 'Qualified' : data.qualification.waves + '/' + qualificationWaves + ' standard waves'}</summary>
					<p>Reach 10,000 users and meet every customer promise over six consecutive fully launched waves with Standard demand and random incidents on.</p>
					{#each data.qualification.rows as row}
						<div class="line"><span>{row.label}</span><b class:qualified={row.passed}>
							{row.percent === null ? '—' : row.percent.toFixed(1) + '%'} / {row.goal}%
							{#if row.offered < row.min} · {row.offered}/{row.min} sampled{/if}
						</b></div>
					{/each}
				</details>
				</section>
			{/if}
			{#if view === 'Operations'}
				{#if monitoredTrace}
					{@const t = monitoredTrace}
					<section class="panel monitored-trace">
						<div class="panel-title"><h2 tabindex="-1">{t.stale ? 'Stale public read' : 'Failed public read'} #{t.id}</h2>
							<button class="secondary" onclick={() => (monitoredTrace = undefined)}>Close trace</button></div>
						<p>Key {t.key}{t.dataset ? ' · dataset ' + t.dataset : ''}</p>
						<ol>{#each t.steps as step}<li>{step.name} · {step.rejected ? 'Turned away' : step.operation + (step.wait ? ' · ' + step.wait + ' ms waiting' : '')}</li>{/each}</ol>
						<ReplyTrace trace={t} />
						<p>{t.ok ? 'Returned v' + t.version : t.failure} · {t.ms} ms</p>
						{#if t.stale}<p>Latest acknowledged at request start was v{t.expected}{t.expectedDataset ? ' in ' + t.expectedDataset : ''}.</p>{/if}
					</section>
				{/if}
				<section class="wave panel">
					<span class="waveicon"><PixelIcon name="Infinity" size={25} /></span>
					<div class="wave-name">
						<div class="micro">WAVE {String(data.wave).padStart(2, '0')} · FEATURED WORKLOAD</div>
						<h2>{data.current.name}</h2>
						<p>{data.current.detail}</p>
					</div>
					<div class="wave-clock">
						<div>
							<span><PixelIcon name="Clock3" size={12} />{clock(data.phase)} / 01:00</span><span>
								{running ? 'Running' : 'Paused'}
							</span>
						</div>
						<progress max="60" value={data.phase}></progress><small
							>Up next · {data.next.name}</small
						>
					</div>
					<div class="wave-buttons">
						{#if !running && !data.event}<button
								class="secondary"
								disabled={!ready}
								onclick={() => advance(1)}
							>
								Step 1s
							</button>{/if}
						<button class="secondary" disabled={!ready || data.service.phase === 'preparing'} onclick={nextWave}>
							<PixelIcon name="FastForward" size={14} />Next wave
						</button>
					</div>
				</section>
			{/if}
			{#if view === 'Factory'}<div class="yard">
					<section class="panel map-panel">
						<GameWindow open={paletteOpen} size="compact" compactHeader title="Build menu" icon="Boxes"
							dismiss={() => { paletteOpen = false; }}>
							<div class="build-list">
								{#each buildKinds as k}<HelpTip text={machines[k].desc}>
									{#snippet target(helpId)}<button class="build-item" aria-describedby={helpId}
										class:armed={placing === k}
										onclick={() => build(k)}
									>
										<MachineBadge kind={k} art={publishingArt[k]} />
										<span><strong>{stackLabel(machines[k].name, publishingArt[k])}</strong><small>${machines[k].price}/hr</small></span>
									</button>{/snippet}</HelpTip>{/each}
							</div>
							</GameWindow>
						<MapView publishingStack
							bind:this={map}
							{selected}
							board={data.board}
							downLink={data.failedWire ? data.failedWire[0] + '>' + data.failedWire[1] : null}
							{sim}
							clock={pace}
							{revision}
							paused={!running}
							{speed}
							{placing}
							editable={true}
							inspect={async (n) => {
								selected = n.id;
								placing = null;
								paletteOpen = false;
								await focusInspector();
							}}
							{put}
							{connect}
							cablePolicy={{ allowMismatch: true, reject: say }}
							{disconnect}
							{move}
							beginMove={rememberLayout}
							endMove={() => commit(true)}
							cancel={() => (placing = null)}
						/>
						{#if node}<GameWindow open inspection title={stackLabel(node.label, node.art ?? publishingArt[node.kind])} icon="Scan"
							closeLabel="Close inspector" dismiss={closeInspector}>
<aside data-window-content class="inspector">
								<div class="inspect-body sandbox-inspect-body">
									<ReplyControls board={data.board} {selected} {sim} {revision} change={blockReplies} />
									{#if data.routing}
										<RoutingInspector view={data.routing} promote={() => promote(selected)} change={(field,value) => {
											const target = sim.state.board.nodes.find(n => n.id === selected);
											if (target) changeRouting(target, field, value);
										}}/>
									{/if}
									{#if node.kind === 'client'}
										<AudienceTable rows={data.audience} />
										{#if data.network.lastTrace}
											{@const t = data.network.lastTrace}
											<details><summary>Inspect request #{t.id} · {t.kind}</summary>
												<p>Key {t.key}{t.dataset ? ' · dataset ' + t.dataset : ''}</p>
												<ol>{#each t.steps as step}<li>{step.name} · {step.rejected ? 'Turned away' : step.operation + (step.wait ? ' · ' + step.wait + ' ms waiting' : '')}</li>{/each}</ol>
												<ReplyTrace trace={t} />
												<p>{t.ok ? 'Returned v' + t.version : t.failure} · {t.ms} ms</p>
											</details>
										{/if}
									{:else}
									{#if node.kind === 'primary' || node.kind === 'replica'}<button
											class="secondary"
											onclick={() => node && inspectBench('pool', node.id)}
										>
											Inspect pool
										</button>{/if}

									<section data-section>
										<h3>Capacity &amp; cost</h3>
										<MachineSize level={node.level} lease={machines[node.kind].price * node.level}
											capacity={node.kind === 'counter' || node.kind === 'report' ? undefined : serviceCapacity(node)}
											options={['counter', 'report'].includes(node.kind) ? undefined : [1, 2, 3, 4]}
											change={level => node && resize(node.id, level - node.level)} />
									</section>
									{#each [{ kind: 'router', key: 'independentTransit' as const, label: 'Independent transit · $7/hr' }, { kind: 'counter', key: 'splitRouting' as const, label: 'Split shard routing into two cells · $6/hr' }] as option}
										{#if node.kind === option.kind}<label class="checkrow">
												<input
													type="checkbox"
													checked={!!node[option.key]}
													onchange={(e) => {
														const target = sim.state.board.nodes.find((n) => n.id === selected);
														if (target) setMachineOption(target, option.key, e.currentTarget.checked);
													}}
												/>{option.label}
											</label>{/if}
									{/each}{#if node.kind === 'balance'}<label class="checkrow">
											<input
												type="checkbox"
												checked={node.healthChecks !== false}
												onchange={() => node && toggleChecks(node.id)}
											/>Route around offline servers
										</label>{/if}
									{#if ['cache', 'replica', 'app'].includes(node.kind)}<label class="checkrow">
											<input
												type="checkbox"
												checked={data.board.authorPrimary}
												onchange={(e) => authorRouting(e.currentTarget.checked)}
											/>Author reads use primary
										</label>{/if}
									{#if node.kind === 'replica'}<label class="range">
											Public replica share · {data.board.replicaShare}%<input
												type="range"
												min="0"
												max="100"
												step="5"
												value={data.board.replicaShare}
												oninput={(e) => replicaShare(+e.currentTarget.value)}
											/>
										</label>{/if}
									<details data-section class="machine-details"><summary>Connections</summary>
									{#each data.board.links.filter( (pair) => pair.includes(selected) ) as [a, b, wireId]}<div
											class="wire-row"
										>
											<span>
												{a === selected ? '→' : '←'}
												{data.board.nodes.find((n) => n.id === (a === selected ? b : a))?.label}
								{#if wireExplanation(data.board, a, b)}<small>{wireExplanation(data.board, a, b)}</small>{/if}
												{#if data.failedWire?.[0] === a && data.failedWire?.[1] === b}<b
														class="down-label"
													>
														DOWN
													</b>{/if}
											</span>{#if wireId}<button
													class="secondary"
													onclick={() => inspectBench('wire', wireId!)}
												>
													Inspect link
												</button>{/if}<button
												aria-label="Disconnect"
												onclick={() => disconnect(a, b)}
											>
												<PixelIcon name="X" size={12} />
											</button>
										</div>{:else}<p>No connections</p>{/each}</details>
									{#if !['counter', 'report'].includes(node.kind)}<button
											class="remove"
											onclick={() => node && remove(node.id)}
										>
											<PixelIcon name="Trash2" size={12} />Remove machine
										</button>{/if}
									{/if}
								</div>
							</aside>
</GameWindow>{/if}
					</section>
				</div>{:else if view === 'Services'}<div>
					<section class="panel dispatch">
						<div class="panel-title">
							<PixelIcon name="Server" size={16} />
							<h2>Compute allocation</h2>
						</div>
						<div class="dispatch-body">
							<div class="capacity">
								<strong>{data.capacity.total}</strong><span>online worker slots</span>
							</div>
							<div class="capacity-bar">
								{#each [{ n: data.capacity.web, c: '#9dc9a8' }, { n: data.capacity.video, c: '#e6a772' }, { n: data.capacity.count, c: '#9bbbe1' }] as part}{#if part.n}<i
											style:flex-grow={part.n}
											style:background={part.c}
										></i>{/if}{/each}
							</div>
							<div class="alloc">
								<b><i class="dot green"></i>Web requests</b><span
									>{data.capacity.web} available</span
								>
							</div>
							{#each [...data.capacity.webByApp] as [id, slots] (id)}
								<div class="alloc"><span>{data.board.nodes.find(node => node.id === id)?.label ?? id}</span><span>{slots} web slots</span></div>
							{/each}
							{#each [{ key: 'video' as const, label: 'Video renders', value: data.videoSlots, actual: data.capacity.video }, { key: 'count' as const, label: 'Click counting', value: data.pipeline.workers, actual: data.capacity.count }] as group}
								<div class="alloc">
									<b><i class={'dot ' + group.key}></i>{group.label}</b>
									<div class="stepper">
										<button
											aria-label={'Fewer ' + group.label}
											disabled={group.value === 0}
											onclick={() => workers(group.key, -1)}
										>
											−
										</button><span>{group.value}</span><button
											aria-label={'More ' + group.label}
											disabled={group.value === 32}
											onclick={() => workers(group.key, 1)}
										>
											+
										</button>
									</div>
								</div>
								{#if group.actual < group.value}<small class="limited">
										Only {group.actual} slots available
									</small>{/if}{/each}
							<p>
								Each connected app size adds one slot. Counters reserve first, renders second. Web
								requests use the rest.
							</p>
							<div class="lease">
								<span>Factory lease</span><strong>${data.lease}<small> / hr</small></strong>
							</div>
						</div>
					</section>
				</div>
				<div class="services">
					<section class="panel">
						<div class="panel-title">
							<PixelIcon name="Activity" size={16} />
							<h2>Publishing &amp; catalog</h2>
						</div>
						<div class="service-body">
							<div class="reading">
								<strong>{ratio(data.lastServed, data.lastWeb)}</strong><span
									>served this second</span
								>
							</div>
							<div class="webplot">
								<Plot unitLabel="/s" values={data.trend} high={Math.max(40, ...data.trend)} large />
							</div>
							<div class="line">
								<span>Served this wave</span><b>{data.since.served} / {data.since.web}</b>
							</div>
							<div class="line">
								<span>Marketplace reads</span><b>{data.since.shopServed} / {data.since.shopReads}</b
								>
							</div>
							<div class="line">
								<span>Fresh author rereads</span><b>{data.since.fresh} / {data.since.authors}</b>
							</div>
							<p>
								Every eight served reads generate an ad click. Saturated machines miss the read
								deadline.
							</p>
						</div>
					</section>
					<section class="panel">
						<div class="panel-title">
							<PixelIcon name="Film" size={16} />
							<h2>Render queue</h2>
						</div>
						<div class="service-body">
							<div class="reading"><strong>{data.pending}</strong><span>unfinished jobs</span></div>
							<div class="line">
								<span>Current uploads playable</span><b>
									{data.since.timelyPreviews} / {data.since.uploads}
								</b>
							</div>
							<div class="line">
								<span>Delivered this wave</span><b
									>{data.since.previews} previews · {data.since.hd} HD</b
								>
							</div>
							<label>
								Scheduling<select
									value={data.policy}
									onchange={(e) => setVideoPolicy(e.currentTarget.value as Policy)}
								>
									{#each policies as p}<option>{p}</option
										>{/each}
								</select>
							</label>{#if data.openingChecked}<p>
									At opening · {data.openingPreviews}/8 previews and {data.openingHd}/8 HD.
								</p>{/if}{#if data.total.refused}<p>
									{data.total.refused} uploads could not enter the render queue.
								</p>{/if}
						</div>
					</section>
					<section class="panel">
						<div class="panel-title">
							<PixelIcon name="GitBranch" size={16} />
							<h2>Click accounting</h2>
						</div>
						<div class="service-body">
							<div class="reading">
								<strong>{data.backlog}</strong><span>accepted clicks awaiting count</span>
							</div>
							<div class="line">
								<span>{linkVisitor.name} · redirects on arrival</span><b>
									{ratio(data.since.accepted, data.since.clicks)}
								</b>
							</div>
							<div class="line">
								<span>{advertiser.name} · current wave settled</span><b>
									{data.since.timelyClicks} / {data.since.clicks}
								</b>
							</div>
							<div class="line"><span>Worker destination</span><b>{data.reportingPath}</b></div>
							<div class="line">
								<span>Total delivered this wave</span><b>{data.since.counted} clicks</b>
							</div>
							<label>
								Acknowledge<select
									value={data.pipeline.mode}
									onchange={(e) => setPipeline('mode', e.currentTarget.value as 'buffered' | 'inline')}
								>
									<option value="buffered">After durable enqueue</option><option value="inline">
										After counting
									</option>
								</select>
							</label>
							{#if data.pipeline.mode === 'buffered'}<label>
									Buffer<select
										value={data.pipeline.buffer}
										onchange={(e) => setPipeline('buffer', +e.currentTarget.value)}
									>
										{#each buffers as n}<option value={n}>{n} events</option>{/each}
									</select>
								</label>{/if}<label class="mirror">
								<input
									type="checkbox"
									checked={data.pipeline.mirror}
									onchange={(e) => setMirror(e.currentTarget.checked)}
								/>Install reporting mirror
							</label>
						</div>
					</section>
				</div>
			{:else}<Operations
					bind:this={bench}
					{sim}
					{revision}
					{commit}
					step={() => {
						advance(1);
					}}
				/>
				{#if measuredWave}<ScenarioScorecard card={measuredWave} />{/if}
				<ScenarioScorecard card={data.lastWave ? waveCard(data.lastWave) : undefined} scenario="Sandbox" stage="Completed waves" />
				<div class="ledger">
					<section class="panel">
						<div class="panel-title">
							<PixelIcon name="Layers3" size={16} />
							<h2>Wave history</h2>
						</div>
						<div class="journal">
							{#each data.recent as r}<div class="entry">
									<time>W{r.wave}</time><span>{r.name}</span><small>
										{ratio(r.served, r.reads)} reads {r.lateReads ? '· ' + r.lateReads + ' after close' : ''} · {r.previews} previews · {r.counted} counted · {r.lateDelivered}
										delivered late for W{r.wave}
									</small>
								</div>{:else}<p>
									The first report arrives at 01:00. Unfinished work carries into the next wave.
								</p>{/each}
						</div>
					</section>
					<section class="panel">
						<div class="panel-title">
							<PixelIcon name="Radio" size={16} />
							<h2>Operations log</h2>
						</div>
						<div class="journal">
							{#each data.log as item}<div class="entry">
									<time>{clock(item.time)}</time><span>{item.text}</span>
								</div>{/each}
						</div>
					</section>
				</div>
			{/if}
		{/snippet}</div>

		{#if saveFailed}<p role="status">Browser storage unavailable</p>{/if}
	</main>
	<GameWindow open={settings} title={resetConfirm ? 'Replace this sandbox save?' : 'World settings'}
		icon={resetConfirm ? 'RotateCcw' : 'Workflow'} tone={resetConfirm ? 'warning' : 'neutral'}
		size="compact" dismiss={() => (resetConfirm ? (resetConfirm = false) : (settings = false))}>
		{#if resetConfirm}
			<p class="settings-copy">This clears the current world and starts a fresh sandbox.</p>
		{:else}
			<div class="settings-fields">
				<label>App name <input class="app-name" maxlength="28" value={data.product.name}
					onchange={(e) => nameApp(e.currentTarget.value)} /></label>
				<label>Traffic demand <select value={data.demand} onchange={(e) => setDemand(+e.currentTarget.value)}>
					<option value={0.5}>Half</option>
					<option value={1}>Standard</option>
					<option value={1.5}>Heavy</option>
					<option value={2}>Double</option>
				</select></label>
				<label class="check-setting"><input type="checkbox" checked={data.incidents}
					onchange={(e) => setIncidents(e.currentTarget.checked)} /> Random incidents</label>
				<label class="check-setting"><input type="checkbox" disabled={!data.incidents || data.qualification.achieved}
					checked={data.hardwareFaults || data.qualification.achieved} onchange={e=>{sim.state.hardwareFaults=e.currentTarget.checked;commit();}}/> Include full device and cable outages</label>
				{#if data.previousQualification && !data.qualification.achieved}
					<p>The previous model qualified. A new run of standard waves qualifies this model.</p>
				{/if}
				{#if fiber}<label class="check-setting"><input type="checkbox" checked={!!fiber.externalAuthority}
					onchange={(e) => setAuthority(e.currentTarget.checked)} /> Independent DNS authority <small>$5/hr</small></label>{/if}
			</div>
			<details class="settings-drills">
				<summary><PixelIcon name="Activity" size={15} /> Incident drills</summary>
				<label>Failure target <select bind:value={practiceTarget}><option value="">Select installed equipment</option>
					{#each data.board.nodes as n}<option value={n.id}>{n.label}</option>{/each}
					{#each data.board.links as cable}<option value={cable[2]}>{cable[0]} → {cable[1]}</option>{/each}
				</select></label>
				<button disabled={!practiceTarget || !!data.event || data.service.phase==='preparing'} onclick={()=>{if(sim.tripTarget(practiceTarget)){commit();}}}>Trip target for 12 s</button>
				{#if data.drillWindow}<p>{data.drillWindow.label} · {data.drillWindow.arrivals} arriving reads · {data.drillWindow.replies} replies from that group · {data.drillWindow.lateReplies ?? 0} after the drill</p>{/if}
				{#if data.service.phase === 'preparing' || !data.incidents || data.event}
					<p>{data.service.phase === 'preparing' ? 'Open the service to start a drill.' : !data.incidents ? 'Enable random incidents to use the preset incident drills.' : 'A drill is unavailable during an active incident.'}</p>
				{/if}
				<div>
					{#each worldDrills(data.board) as drill (drill.key)}
						<button class="secondary" disabled={!ready || data.service.phase === 'preparing' || !data.incidents || !!data.event || !drill.available}
							onclick={() => startDrill(drill.key)}>{drill.label}</button>
					{/each}
					<a class="secondary" href="/incidents">Incident lab <PixelIcon name="ArrowUpRight" size={14} /></a>
					<HelpTip label="Incident Lab" text="Sandbox uses a fresh lookup on each request. The Incident Lab includes cached resolver addresses." />
				</div>
			</details>
		{/if}
		{#snippet footer()}
			{#if resetConfirm}
				<button class="secondary" onclick={reset}>Start fresh</button>
				<button class="primary" onclick={() => (resetConfirm = false)}>Keep world</button>
			{:else}
				<button class="secondary reset-world" onclick={() => (resetConfirm = true)}><PixelIcon name="RotateCcw" size={14} /> New world</button>
				<button class="primary" onclick={() => (settings = false)}>Done</button>
			{/if}
		{/snippet}
	</GameWindow>
</div>

<GameWindow open={measurementResultOpen} title="Result" subtitle={data.product.name} icon="Activity" result
	dismiss={() => { measurementResultOpen = false; }}>
	{#if measuredWave}<ScenarioScorecard card={measuredWave} resultOnly />{/if}
</GameWindow>

<style>
	.sandbox-inspect-body { padding: 0; }
	.sandbox-inspect-body [data-section] { border-top: 1px solid var(--lunar-edge); padding-block: 6px; }
	.sandbox-inspect-body h3 { margin: 0 0 4px; font: var(--game-label); }
	.sandbox .playing,
	.sandbox .yard,
	.sandbox .yard .map-panel {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		padding: 0;
		margin: 0;
		display: block;
		max-height: none;
		min-height: 0;
		overflow: hidden;
		border: 0;
		border-radius: 0;
	}
	.sandbox .inspector {
		position: absolute;
		z-index: 4;
		background: var(--finish), var(--lunar-panel);
		border: 1px solid var(--lunar-rim);
		border-radius: 4px;
		overflow: auto;
	}
	.sandbox .inspector {
		inset: var(--hud-gap) var(--hud-gap) auto auto;
		width: 270px;
		max-height: calc(100% - 204px);
	}
	.sandbox .fault-banner {
		bottom: calc(var(--dock-clearance, 95px) + 48px);
		left: var(--hud-gap);
		max-width: min(440px, 94%);
		max-height: 22%;
	}
	@media (max-width: 700px) {
		.sandbox .inspector {
			inset: auto 8px calc(var(--dock-clearance, 95px) + 6px);
			width: auto;
			max-height: 36dvh;
		}
	}
	.product {
		padding: 14px 16px;
		margin-bottom: 12px;
	}
	.product-head,
	.audience,
	.module,
	.growth,
	.fault-banner {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.product-head {
		justify-content: space-between;
	}
	.product h2 {
		font-size: 20px;
		letter-spacing: -0.6px;
		margin-top: 4px;
	}
	.audience strong {
		font: 600 20px var(--mono);
	}
	.audience span,
	.growth span {
		font-size: 11px;
		color: var(--muted);
	}
	.audience {
		color: var(--lunar-muted);
	}
	.launch-grid {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 8px;
		margin-top: 11px;
	}
	.module {
		padding: 9px 10px;
		background: var(--lunar-panel);
		border: 1px solid var(--lunar-track);
		border-radius: 4px;
		color: var(--lunar-muted);
	}
	.module strong,
	.module small {
		display: block;
	}
	.module strong {
		color: var(--ink);
		font-size: 12px;
	}
	.module small,
	.live-chip {
		font: 9px var(--mono);
		color: var(--muted);
	}
	.module small {
		margin-top: 3px;
	}
	.module button,
	.live-chip {
		margin-left: auto;
	}
	.module button {
		height: 25px;
		padding: 0 8px;
		font-size: 10px;
	}
	.growth {
		margin-top: 9px;
	}
	.growth progress {
		accent-color: var(--lunar-muted);
		width: 100px;
		height: 6px;
	}
	.fault-banner {
		background: #382d29;
		border: 1px solid #805a4e;
		border-left: 3px solid #e59378;
		padding: 6px 8px;
		color: #edb0a0;
		flex-wrap: wrap;
		font: var(--game-label);
	}
	.fault-banner strong,
	.fault-banner span {
		display: block;
	}
	.fault-banner span {
		color: #dbcac2;
		font-size: 12px;
		margin-top: 3px;
	}
	.fault-banner > div { flex: 1 1 180px; }
	.fault-banner button { flex: none; }
	.down-label {
		color: #efae9e;
		font: 9px var(--mono);
	}
	.app-name {
		background: var(--base);
		color: var(--ink);
		border: 1px solid var(--edge);
		padding: 5px;
		width: 130px;
	}
	@media (max-width: 760px) {
		.launch-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.module {
			padding: 5px;
		}
		.product {
			padding: 10px;
		}
		.audience {
			flex-wrap: wrap;
			gap: 4px;
		}
		.growth span {
			font-size: 10px;
		}
	}

	.webplot {
		height: 35px;
	}
	.exit {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		color: var(--muted);
		font-size: 13px;
	}
	.exit:hover {
		color: var(--orange);
	}
	.wave,
	.wave-buttons,
	.capacity,
	.alloc,
	.lease,
	.reading,
	.line,
	.entry,
	.service-body label {
		display: flex;
		align-items: center;
	}
	.wave {
		padding: 14px 17px;
		gap: 15px;
		margin-bottom: 15px;
		border-left: 3px solid #d79c6f;
		background: var(--lunar-panel);
	}
	.waveicon {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border: 1px solid #655044;
		color: var(--orange);
		background: #3c342e;
		border-radius: 5px;
	}
	.wave-name {
		flex: 1;
	}
	.wave h2 {
		font-size: 19px;
		letter-spacing: -0.5px;
		margin: 3px 0;
	}
	.wave-name p,
	.dispatch-body p,
	.service-body p,
	.journal p {
		color: var(--muted);
		font-size: 12px;
		line-height: 1.5;
	}
	.wave-clock {
		width: clamp(135px, 21vw, 330px);
	}
	.wave-clock > div {
		display: flex;
		justify-content: space-between;
		font: 10px var(--mono);
		color: var(--lunar-muted);
	}
	.wave-clock span:first-child {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.wave-clock progress {
		width: 100%;
		height: 6px;
		accent-color: #e9ab76;
	}
	.wave-clock small {
		font-size: 11px;
		color: var(--muted);
	}
	.wave-buttons {
		gap: 6px;
	}
	.settings-fields { display:grid; gap:6px; }
	.settings-fields label { display:grid; grid-template-columns:1fr minmax(90px,48%); gap:8px; align-items:center; color:var(--lunar-text); }
	.settings-fields :is(input:not([type='checkbox']),select) {
		min-width:0; min-height:34px; padding:6px 8px; border:1px solid var(--lunar-edge);
		background:var(--lunar-inset); color:var(--lunar-light); font:inherit;
	}
	.settings-fields .check-setting { display:flex; min-height:30px; flex-wrap:wrap; }
	.settings-fields small { color:var(--lunar-sand); }
	.settings-fields [type='checkbox'] { accent-color:var(--lunar-cyan); }
	.settings-drills { margin-top:12px; padding-top:9px; border-top:1px solid var(--lunar-edge); }
	.settings-drills summary { padding-block:4px; cursor:pointer; }
	.settings-drills summary :global(svg) { color:var(--lunar-amber); vertical-align:middle; }
	.settings-drills p { margin-block:6px; color:var(--lunar-muted); }
	.settings-drills > div { display:flex; flex-wrap:wrap; gap:5px; margin-top:6px; }
	.reset-world { margin-right:auto; }
	.reset-world :global(svg) { color:var(--lunar-coral); }
	.settings-copy { color:var(--lunar-muted); }
	.yard {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 265px;
		gap: 14px;
	}
	.map-panel {
		height: clamp(385px, 49vh, 550px);
	}
	.inspector {
		top: 44px;
		z-index: 4;
	}
	.dispatch-body,
	.service-body {
		padding: 15px;
	}
	.capacity {
		gap: 8px;
		align-items: baseline;
	}
	.capacity strong,
	.reading strong {
		font: 600 27px var(--mono);
		letter-spacing: -1.5px;
	}
	.capacity span,
	.reading span {
		color: var(--muted);
		font-size: 12px;
	}
	.capacity-bar {
		display: flex;
		gap: 2px;
		height: 6px;
		border-radius: 2px;
		overflow: hidden;
		background: var(--lunar-track);
		margin: 8px 0 15px;
	}
	.alloc,
	.lease,
	.line {
		justify-content: space-between;
		gap: 6px;
	}
	.alloc,
	.line {
		min-height: 34px;
		border-bottom: 1px solid var(--edge);
	}
	.alloc b {
		font-weight: 500;
		display: flex;
		gap: 7px;
		align-items: center;
		font-size: 12px;
	}
	.alloc > span,
	.limited {
		font: 10px var(--mono);
		color: var(--muted);
	}
	.dot {
		width: 6px;
		height: 6px;
		border-radius: 2px;
	}
	.green {
		background: var(--lunar-muted);
	}
	.video {
		background: #e6a772;
	}
	.count {
		background: #9bbbe1;
	}
	.stepper {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.stepper button {
		background: var(--lunar-raised);
		color: var(--ink);
		border: 1px solid var(--lunar-edge);
		width: 23px;
		height: 23px;
		border-radius: 3px;
	}
	.stepper span {
		min-width: 15px;
		text-align: center;
		font: 12px var(--mono);
	}
	.limited {
		color: var(--orange);
	}
	.dispatch-body p,
	.service-body p {
		margin-top: 13px;
	}
	.lease {
		margin-top: 20px;
		border-top: 1px solid var(--edge);
		padding-top: 12px;
	}
	.lease span,
	.line span {
		font-size: 12px;
		color: var(--muted);
	}
	.lease strong {
		font: 17px var(--mono);
	}
	.lease small {
		font: 10px var(--mono);
		color: var(--muted);
	}
	.services,
	.ledger {
		display: grid;
		gap: 14px;
		margin-top: 14px;
	}
	.services {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}
	.ledger {
		grid-template-columns: 1.1fr 1fr;
	}
	.reading {
		gap: 8px;
		align-items: baseline;
		margin-bottom: calc(var(--dock-clearance, 95px) + 6px);
	}
	.line b {
		font: 11px var(--mono);
	}
	.service-body label {
		margin-top: 9px;
		justify-content: space-between;
		gap: 5px;
		font-size: 12px;
		color: var(--lunar-muted);
	}
	select {
		border: 1px solid var(--lunar-edge);
		color: var(--ink);
		background: var(--lunar-raised);
		padding: 5px 7px;
		border-radius: 4px;
		font-size: 11px;
	}
	.service-body .mirror {
		justify-content: start;
	}
	input {
		accent-color: var(--orange);
	}
	.journal {
		padding: 7px 14px;
		max-height: 155px;
		overflow: auto;
	}
	.journal p {
		margin: 6px 0;
	}
	.entry {
		gap: 8px;
		min-height: 28px;
		border-bottom: 1px solid var(--lunar-raised);
		font-size: 11px;
	}
	.entry:last-child {
		border: 0;
	}
	.entry time,
	.entry small {
		font: 9px var(--mono);
		color: var(--lunar-muted);
	}
	.entry small {
		margin-left: auto;
	}
	.entry time {
		color: #ddb38d;
	}
	@media (max-width: 900px) {
		.yard {
			grid-template-columns: minmax(0, 1fr) 210px;
		}
		.dispatch-body,
		.service-body {
			padding: 10px;
		}
		.wave {
			gap: 10px;
		}
		.wave-clock {
			width: 145px;
		}
		.reading {
			flex-wrap: wrap;
		}
	}
	@media (max-width: 700px) {
		.exit {
			margin-left: auto;
		}

		.wave {
			flex-wrap: wrap;
			padding: 10px;
		}
		.wave-name {
			min-width: 70%;
		}
		.wave-clock {
			flex: 1;
		}
		.wave-buttons .secondary {
			padding: 0 7px;
		}
		.yard,
		.services,
		.ledger {
			grid-template-columns: 1fr;
			gap: 9px;
		}
		.map-panel {
			height: auto;
		}
		.wave-name p {
			font-size: 11px;
		}
		.ledger,
		.services {
			margin-top: 9px;
		}
		.capacity-bar {
			margin: 5px 0;
		}
		.lease {
			margin-top: 10px;
		}
		.wave-icon {
			width: 30px;
		}
		.entry {
			flex-wrap: wrap;
		}
		.dispatch-body {
			padding: 12px 15px;
		}
	}
</style>
