<script lang="ts">
	import GameNotice from '$lib/ui/GameNotice.svelte';
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import PracticeTraffic from '$lib/measure/PracticeTraffic.svelte';
	import { MonitorTransitions, type RunRecorder } from '$lib/measure/run';
	import { initial } from '$lib/factory/city/state';
	import type { Scorecard } from '$lib/factory/scorecard';
	import { finishRun } from '$lib/factory/finish-run';
	import { onMount, tick as renderTick } from 'svelte';
	import GameShell from '$lib/ui/GameShell.svelte';
	import type { LiveModel } from '$lib/ui/pace-loop';
	import { PaceClock } from '$lib/game/pace';
	import ScenarioScorecard from '$lib/factory/ScenarioScorecard.svelte';
	import { readScorecards } from '$lib/factory/scorecard';
	import MachineBadge from '$lib/factory/MachineBadge.svelte';
	import { factoryKey, validBoard } from '$lib/factory/workshops';
	import type { Board } from '$lib/factory/topology';
	import MapView from '$lib/factory/Map.svelte';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import { ScenarioDeck, fitScenarioDeck, type ScenarioRack } from '$lib/factory/city/scenario-deck';
	import RackInspector from '$lib/factory/city/RackInspector.svelte';
	import AccessInspector from '$lib/factory/city/AccessInspector.svelte';
	import CacheLifetime from '$lib/factory/CacheLifetime.svelte';
	import { cacheLookupLabel, cityCacheLifetimes } from '$lib/factory/cache-policy';
	import { cityAccessChoices, cityAccessJobs, cityActors, cityListings, type CityAccessJob, type CityActor, type CityListing } from '$lib/factory/city/access';
	import { cityMap, cityArt } from '$lib/factory/city/map-view';
	import type { CableRims, Connection } from '$lib/factory/topology';
	import { CityWorld } from '$lib/factory/city/world';
	import { equipment, siteAt, type Layout, type Position, type Role } from '$lib/factory/city/network';
	import { topics, verbs, type Operation } from '$lib/factory/city/operations';
	import '../factory.css';
	import { goto } from '$app/navigation';
	import { available, choices, command, find, flag, id, mountMoonTools, optional, page, position, string, whole } from '$lib/factory/webmcp/tools';
	import { clusterStartLabel } from '$lib/factory/floor/cluster-district';
	import type { CitySample } from '$lib/factory/city/state';
	const roles = (Object.keys(equipment) as Role[]).filter(role => role !== 'uplink');
	const booleanPolicies = ['edge', 'limit', 'cache', 'sync', 'readReplica', 'atomic', 'idempotent', 'push'] as const;
	const operations = (Object.keys(verbs) as Operation[]).filter(operation =>
		operation !== 'price-edit' && operation !== 'member-preview' && operation !== 'private-report');
	const storageKey = 'moon-connected-city-v1';
	const initialDeck = new ScenarioDeck();
	let deck = $state.raw(initialDeck);
	let world = $state.raw(fitScenarioDeck(new CityWorld(), initialDeck)),
		baseline = $state.raw<CityWorld | null>(null),
		checkpoint = $state(0);
	let revision = $state(0),
		running = $state(true),
		speed = $state(1),
		map = $state<MapView>(),
		paletteOpen = $state(false);
	let practiceTarget=$state('');
	let drawer = $state<'inspect' | 'build' | 'coverage' | 'compare' | 'trace' | null>(null);
	let selected = $state(''),
		tool = $state<'select' | 'platform' | Role>('select'),
		notice = $state(''),
		tracePath = $state<string[]>([]),
		traceId = $state<number | null>(null),
		traceSummary = $state('');
	let relocate = $state(''),
		imported = $state.raw<Board | null>(null),
		importing = $state(false);
	let previous = $state.raw<Layout | null>(null),
		dragStart: Layout | null = null;
	function remember() {
		return structuredClone(world.s.layout);
	}
	function undo() {
		if (previous) {
			world.undoLayout(previous);
			previous = null;
			dismiss();
			update();
		}
	}
	const scene = $derived.by(() => {
		revision;
		return cityMap(world, deck);
	});
	const placing = $derived(
		tool !== 'select' && tool !== 'platform' ? equipment[tool][1] : null,
	);
	const view = $derived.by(() => {
		revision;
		const s = world.s,
			n = world.net.units.get(selected),
			c = world.net.cables.get(selected),
			site = s.layout.sites.find((site) => site.id === selected);
		const topic = topics.find((t) => t.role === n?.role);
		const [rackId, rackNode] = selected.split('/');
		const rack = rackNode ? deck.byId.get(rackId) : undefined;
		const trace = traceId === null
			? s.lastManual ?? s.samples.at(-1)
			: s.accessSamples.find(sample => sample.id === traceId) ?? s.samples.find(sample => sample.id === traceId);
		const accessRules = {
			price: world.accessRule(selected, 'price'),
			preview: world.accessRule(selected, 'preview'),
			report: world.accessRule(selected, 'report'),
		};
		return {
			rack,
			rackNode,
			n,
			c,
			site,
			topic,
			trace,
			lastAccess: s.lastManual?.access ? s.lastManual : s.accessSamples.at(-1),
			accessSamples: s.accessSamples.slice(-8).reverse(),
			accessRules,
			cacheBeforeAccess: world.cacheBeforeAccess(selected),
			writers: n?.role === 'app' ? world.net.targets(n.id, 'writer').map(writer => writer.id) : [],
			monitor: world.monitorSnapshot(),
			time: s.time,
			rows: world.inspect(selected),
			metrics: world.metrics(),
			lease: world.hourly,
			canRetry: !!s.lastToken,
			snapshots: s.snapshots[selected] ? [...s.snapshots[selected]] : [],
			fleet: s.fleets[selected] ? { ...s.fleets[selected] } : undefined,
			policy: { ...s.policy },
			wires: s.layout.cables.filter((c) => c.from === selected || c.to === selected),
			score: drawer === 'compare' && baseline ? world.scorecard() : undefined,
			baseline: drawer === 'compare' ? baseline?.scorecard() : undefined,
			drill: s.drillWindow ? {...s.drillWindow} : null,
			baselineDrill: baseline?.s.drillWindow && baseline.s.drillWindow.target === s.drillWindow?.target &&
				baseline.s.drillWindow.start === s.drillWindow.start ? {...baseline.s.drillWindow} : null,
			targets: drawer==='compare' ? [...s.layout.sites.map(n=>({id:n.id,label:n.name})),
				...s.layout.units.map(n=>({id:n.id,label:equipment[n.role][0]+' · '+n.id})),
				...s.layout.cables.map(c=>({id:c.id,label:c.from+' → '+c.to}))] : [],
			title: rack
				? rack.spec.title
				: n
					? equipment[n.role][0]
					: (site?.name ?? (c?.trunk ? 'Inter-site uplink' : 'Service cable')),
		};
	});
	function persist() {
		try {
			localStorage.setItem(
				storageKey,
				JSON.stringify({
					city: world.snapshot(),
					baseline: baseline?.snapshot(),
					racks: deck.save(),
					checkpoint,
					running,
					speed,
				}),
			);
		} catch {
			/* Storage is optional. */
		}
	}
	function update() {
		world.trackScoreDesign();
		baseline?.trackScoreDesign();
		revision++;
		persist();
	}
	// The floor plays on the shell's loop, one simulated second a second at 1×. The comparison city keeps step.
	const pace = new PaceClock();
	const live: LiveModel = {
		active: () => running,
		pace: () => 1,
		traffic: () => world.packets,
		busy: () => true,
		now: () => world.now,
		advance(target) {
			advance(target);
			return world.now;
		},
		changed() {},
	};
	/** Plays both cities and the racks up to `target` ms. Each second that ends is reported on and saved. */
	function advance(target: number) {
		while (world.now < target) {
			const second = world.s.time, until = Math.min(target, (second + 1) * 1000);
			world.advanceTo(until);
			baseline?.advanceTo(until);
			deck.follow(world);
			if (world.s.time === second) continue;
			deck.second(world, baseline);
			trackRackHealth();
			revision++;
			persist();
		}
	}
	/** Plays to the end of the second under way. */
	function tick() {
		advance((world.s.time + 1) * 1000);
		pace.reset(world.now);
	}
	function trackRackHealth() {
		world.trackRackHealth(deck.racks.map(rack => ({
			lastReport: rack.lastReport,
			target: rack.spec.id + '/' + rack.trial.board.nodes[0].id,
		})));
	}
	onMount(() => {
		try {
			const raw = localStorage.getItem(storageKey);
			if (raw) {
				const saved = JSON.parse(raw);
				world = CityWorld.load(JSON.stringify(saved.city));
				deck = new ScenarioDeck(saved.racks);
				deck.attach(world.now);
				fitScenarioDeck(world, deck);
				baseline = saved.baseline ? CityWorld.load(JSON.stringify(saved.baseline)) : null;
				if (baseline) fitScenarioDeck(baseline, deck);
				checkpoint = saved.checkpoint ?? 0;
				running = saved.running !== false;
				speed = [1, 2, 4].includes(saved.speed) ? saved.speed : 1;
			}
		} catch {
			/* Open the reference city. */
		}
		try {
			const saved = JSON.parse(localStorage.getItem(factoryKey) ?? localStorage.getItem('moon-factory-v2') ?? 'null');
			if (validBoard(saved?.board)) imported = saved.board;
		} catch {
			/* Other workshops have independent saves. */
		}
		pace.reset(world.now);
		if (running && world.s.time === 0) tick();
		else trackRackHealth();
		window.addEventListener('pagehide', persist);
		const unmountTools = registerGameplayTools();
		return () => {
			unmountTools();
			window.removeEventListener('pagehide', persist);
		};
	});
	$effect(() => {
		if (!notice) return;
		const timer = setTimeout(() => { notice = ''; }, 3500);
		return () => clearTimeout(timer);
	});

	function dismiss() {
		if (!drawer && !paletteOpen && tool === 'select' && !notice) return map?.dismissTool() ?? false;
		paletteOpen = false;
		drawer = null;
		selected = '';
		tool = 'select';
		relocate = '';
		importing = false;
		notice = '';
		tracePath = [];
		traceId = null;
		traceSummary = '';
		map?.resetTool();
		return true;
	}
	function show(which: typeof drawer) {
		if (drawer === which) {
			dismiss();
			return;
		}
		dismiss();
		drawer = which;
	}
	function choose(id: string) {
		paletteOpen = false;
		tool = 'select';
		relocate = '';
		selected = id;
		drawer = id ? 'inspect' : null;
		notice = '';
	}
	function focusInspector() {
		void renderTick().then(() => document.querySelector<HTMLElement>('.city [data-teach=city-drawer-title]')?.focus());
	}
	function setTool(next: typeof tool) {
		dismiss();
		map?.resetTool();
		tool = next;
		notice =
			next === 'platform' ? 'Select open space for the upper corner of the new platform.'
				: 'Choose a free tile on a platform.';
		if (next in equipment) void renderTick().then(() => map?.focusPlacement());
	}
	function connect(from: string, to: string, replace?: Connection, rims?: CableRims) {
		const before = remember();
		if (replace?.[0] === from && replace[1] === to) {
			const c = world.net.cables.get(replace[2] ?? '');
			if (c) {
				previous = before;
				c.rims = rims;
				update();
			}
			return c;
		}
		const issue = world.connect(from, to);
		notice = issue;
		if (!issue) {
			previous = before;
			const cable = world.s.layout.cables.at(-1)!;
			cable.rims = rims;
			if (replace?.[2]) world.removeCable(replace[2]);
			update();
			return cable;
		}
	}
	function move(id: string, x: number, y: number) {
		const s = siteAt(world.s.layout, { x, y });
		if (!s || !world.move(id, s.id, { x: x - s.x, y: y - s.y })) return false;
		revision++;
		return true;
	}
	function unwind(id: string) {
		previous = remember();
		world.removeCable(id);
		update();
	}
	function disconnect(a: string, b: string) {
		const c = world.s.layout.cables.find((c) => c.from === a && c.to === b);
		if (c) unwind(c.id);
	}
	function cancelTool() {
		tool = 'select';
		relocate = '';
		importing = false;
		paletteOpen = false;
		if (drawer === 'build') drawer = null;
		notice = '';
	}
	function openBuild() {
		if (drawer === 'build') {
			dismiss();
			return;
		}
		dismiss();
		drawer = 'build';
		paletteOpen = true;
	}
	function buildPlatform(p: Position, source?: Board) {
		const before = remember();
		const site = source ? world.importPlatform(source, p) : world.buildSite(p);
		if (!site) {
			notice = 'Platforms need two empty tiles between their edges.';
			return;
		}
		choose(site.id);
		if (source) notice = 'Platform imported. Configure DNS, transit and cache origins for this floor.';
		previous = before;
		update();
		return site;
	}
	function installUnit(role: Role, p: Position) {
		const site = siteAt(world.s.layout, p);
		if (!site) {
			notice = 'Choose a tile on a platform.';
			return;
		}
		const local = { x: p.x - site.x, y: p.y - site.y };
		if (site.bayStart !== undefined && local.y >= site.bayStart) {
			notice = 'This bay manages its own equipment. Build on the service floor beside the public fiber or on an added platform.';
			return;
		}
		const before = remember();
		const node = world.build(site.id, role, local);
		if (!node) {
			notice = 'Choose a free interior tile.';
			return;
		}
		choose(node.id);
		previous = before;
		update();
		return node;
	}
	function relocateUnit(id: string, p: Position) {
		const before = remember();
		if (!move(id, p.x, p.y)) {
			notice = 'Choose a free interior tile.';
			return false;
		}
		choose(id);
		previous = before;
		update();
		return true;
	}
	function place(p: Position) {
		if (tool === 'platform') buildPlatform(p, importing ? imported ?? undefined : undefined);
		else if (relocate) relocateUnit(relocate, p);
		else if (tool !== 'select') installUnit(tool, p);
	}
	function tripTarget(id:string) {
		if (!world.tripTarget(id)) { notice='Choose an online target with no active drill.'; return false; }
		const paired=baseline?.tripTarget(id);
		notice=paired===false?'Target unavailable on the checkpoint design.':'Outage started. Advance time to compare replies.';
		update();
		return true;
	}
	function experiment(run: (w: CityWorld) => void) {
		run(world);
		if (baseline) run(baseline);
		update();
	}
	function request(op: Operation, retry = false) {
		experiment((w) => w.act(op, { retry }));
		notice = verbs[op] + ' queued. Step or run the clock to see the result.';
	}
	function accessRequest(job: CityAccessJob, actor: CityActor, listing?: CityListing) {
		experiment((w) => w.runAccess(job, actor, { listing }));
		notice = cityAccessJobs[job].label + ' queued. Step or run the clock for the result.';
	}
	function surge(op: Operation) {
		experiment((w) => {
			w.s.surge = op;
			w.s.surgeUntil = w.s.time + 10;
		});
		notice = '';
	}
	let measuredCity = $state.raw<Scorecard>();
	let measurementResultOpen = $state(false);
	function* measure(_opener: HTMLButtonElement, run: RunRecorder) {
		const start = initial(structuredClone(world.s.layout));
		start.policy = { ...world.s.policy }; start.access = structuredClone(world.s.access);
		const test = new CityWorld(start);
		for (const [id, fleet] of Object.entries(world.s.fleets)) if (test.s.fleets[id]) {
			Object.assign(test.s.fleets[id], {min:fleet.min, max:fleet.max, auto:fleet.auto, reserved:fleet.reserved});
		}
		const racks = new ScenarioDeck(deck.save());
		const monitor = new MonitorTransitions();
		const rush = 5 + run.log.seed % 7;
		const op = (['read','checkout','redirect'] as const)[run.log.seed % 3];
		test.startScorecard();
		while (test.s.time < 30) {
			const now = test.s.time;
			if (now === rush) { test.s.surge = op; test.s.surgeUntil = now + 10; }
			test.tick(); racks.tick(test);
			const events = monitor.read(test.monitorSnapshot());
			if (now === rush || now === rush + 10) events.push({ at: now, kind:'traffic', label: verbs[op] + (now === rush ? ' · surge begins' : ' · surge ends') });
			yield { stage:'City traffic', elapsed:test.s.time, total:30, events, goals:[] };
		}
		const card = { ...test.scorecard(), stage:'Measured city', log:run.log };
		measuredCity = finishRun(card) ?? card; measurementResultOpen = true;
	}
	function checkpointNow() {
		finishComparison();
		world.startScorecard();
		baseline = CityWorld.load(world.save());
		checkpoint = world.s.time;
		update();
	}
	function finishComparison() {
		const result = baseline && world.s.time > world.s.score.start
			? { ...world.scorecard(), baseline: baseline.scorecard() } : null;
		if (result) finishRun(result);
		baseline = null;
		return result;
	}
	function endComparison() {
		const result = finishComparison();
		update();
		return result;
	}
	function locate(role: Role) {
		const n = world.s.layout.units.find((n) => n.role === role);
		if (n) {
			choose(n.id);
			map?.focusNode(n.id, true);
			tracePath = world.journey(role);
			focusInspector();
		}
	}
	function visitRack(id: string) {
		const rack = deck.byId.get(id);
		if (!rack) return;
		const anchor = id + '/' + rack.trial.board.nodes[0].id;
		choose(anchor);
		map?.focusBay(id);
	}
	function follow() {
		if (view.trace) {
			tracePath = view.trace.units;
			const id = tracePath.at(-1);
			if (id) map?.focusNode(id);
		}
	}
	function openPinnedTrace(id: number, summary = '') {
		dismiss();
		drawer = 'trace';
		traceId = id;
		traceSummary = summary;
		focusInspector();
	}
	function inspectMonitor(target: string) {
		const request = /^(?:access|trace)\/(\d+)$/.exec(target);
		if (request) {
			const incident = view.monitor.history.find(item => item.target === target);
			openPinnedTrace(Number(request[1]), incident ? [incident.message, incident.detail].filter(Boolean).join(' · ') : '');
			return;
		}
		if (target === 'trace' || !scene.board.nodes.some(n => n.id === target)) {
			if (drawer !== 'trace') show('trace');
			focusInspector();
			return;
		}
		const rack = target.split('/')[0];
		if (deck.byId.has(rack)) visitRack(rack);
		else {
			choose(target);
			map?.focusNode(target, true);
		}
		focusInspector();
	}
	function findEquipment(id: string, current = world) {
		return current.net.units.get(id) ?? current.net.cables.get(id) ?? current.s.layout.sites.find(site => site.id === id);
	}
	function setOnline(id: string, online: boolean) {
		experiment(current => {
			const target = findEquipment(id, current);
			if (target && target.online !== online) current.toggle(id);
		});
	}
	function fault(id: string) {
		const item = findEquipment(id);
		if (item) setOnline(id, !item.online);
	}
	function setPolicy<K extends keyof typeof world.s.policy>(key: K, value: typeof world.s.policy[K]) {
		world.s.policy[key] = value;
		if (key === 'readReplica') for (const unit of world.s.layout.units) delete unit.replicaShare;
		update();
	}
	function setFleet<K extends 'auto' | 'min' | 'max' | 'reserved'>(id: string, key: K, value: typeof world.s.fleets[string][K]) {
		world.s.fleets[id][key] = value;
		update();
	}
	function setAccessRule(id: string, job: CityAccessJob, rule: string) {
		world.setAccessRule(id, job, rule);
		update();
	}
	function setCacheOrder(id: string, first: boolean) {
		world.setCacheBeforeAccess(id, first);
		update();
	}
	function setBandwidth(id: string, bandwidth: number) {
		const cable = world.net.cables.get(id);
		if (!cable?.trunk) return;
		cable.bandwidth = bandwidth;
		update();
	}
	function replayEvents(id: string) {
		world.replayEvents(id);
		update();
	}
	function promote(id: string) {
		const promoted = world.promote(id);
		notice = promoted ? '' : 'Promotion needs an isolated source writer and a reachable replica.';
		if (promoted) update();
		return promoted;
	}
	function restoreBackup(id: string, at?: number) {
		const restored = world.captureBackup(id, at);
		notice = restored ? '' : 'Connect a reachable writer from the selected snapshot’s dataset.';
		if (restored) update();
		return restored;
	}
	function prepareRack(rack: ScenarioRack) {
		running = false;
		rack.restart();
		update();
	}
	function step(seconds: number) {
		running = false;
		for (let i = 0; i < seconds; i++) tick();
		persist();
	}
	function race(target = selected) {
		experiment((w) => {
			const db = w.s.dbs[target] ?? Object.values(w.s.dbs)[0];
			if (db) db.slots = 1;
			w.act('checkout');
			w.act('checkout');
		});
		notice = 'Two customers requested the last seat.';
	}
	function toolClock() {
		return { seconds: world.s.time, running, speed };
	}
	function currentComparison() {
		return baseline ? { checkpoint, current: world.scorecard(), baseline: baseline.scorecard() } : null;
	}
	function serializeRack(rack: ScenarioRack, node = '') {
		if (node) find(rack.trial.board.nodes.find(machine => machine.id === node), 'rack machine', node);
		const { settings, ...view } = rack.view(node);
		return {
			id: rack.spec.id, title: rack.spec.title, node: node || null, time: rack.trial.time, done: rack.trial.done,
			lastReport: rack.lastReport, ...view,
			settings: settings.map(setting => setting.kind === 'choice'
				? { kind: setting.kind, label: setting.label, value: setting.value, choices: setting.choices, disabled: !!setting.disabled, detail: setting.detail }
				: { kind: setting.kind, label: setting.label, disabled: !!setting.disabled, detail: setting.detail }),
		};
	}
	function traces() {
		const recorded = new Map<number, CitySample>();
		for (const trace of [...world.s.samples, ...world.s.accessSamples, world.s.lastManual]) {
			if (trace) recorded.set(trace.id, trace);
		}
		return [...recorded.values()].sort((a, b) => b.id - a.id);
	}
	function registerGameplayTools() {
		const rackAt = (id: string) => find(deck.byId.get(id), 'scenario rack', id);
		const cableAt = (id: string) => find(world.net.cables.get(id), 'cable', id);
		const unitAt = (id: string) => find(world.net.units.get(id), 'machine', id);
		const rolesForJob = (job: CityAccessJob) => job === 'report' ? 'analytics' : 'app';

		const build = {
			build_platform: command('Build a new platform at the given world coordinates for its upper corner.', position, p => {
				const site = buildPlatform(p);
				available(site, notice);
				return site;
			}),
			import_platform: command('Copy the saved Factory design onto a new platform at these world coordinates.', position, p => {
				available(imported, 'Save a design in Factory before importing.');
				const site = buildPlatform(p, imported);
				available(site, notice);
				return site;
			}),
			place: command('Install equipment at a free tile on a platform using world coordinates.', {
				role: choices(roles), ...position,
			}, ({ role, ...point }) => {
				const unit = installUnit(role, point);
				available(unit, notice);
				return unit;
			}),
			move: command('Move installed equipment to a free tile on any platform.', { id, ...position }, ({ id, ...point }) => {
				const unit = unitAt(id);
				available(relocateUnit(id, point), notice);
				return unit;
			}),
			wire: command('Connect two installed machines, or two uplinks on different platforms.', { from: id, to: id }, ({ from, to }) => {
				const installed = connect(from, to);
				available(installed, notice);
				return installed;
			}),
			reroute: command('Replace an installed cable with a connection between two endpoints.', { id, from: id, to: id }, ({ id, from, to }) => {
				const original = cableAt(id);
				if (original.from === from && original.to === to) return original;
				const installed = connect(from, to, [original.from, original.to, id]);
				available(installed, notice);
				return installed;
			}),
			unwire: command('Remove a cable.', { id }, ({ id }) => {
				cableAt(id);
				unwind(id);
				return { id };
			}),
			undo: command('Restore the previous layout for the last construction edit.', {}, () => {
				available(previous, 'No construction edit is available to undo.');
				undo();
			}),
		};
		const configure = {
			clock: command('Pause, resume, or set playback speed.', { running: optional(flag), speed: optional(choices([1, 2, 4])) },
				({ running: next, speed: rate }) => {
					if (next !== undefined) running = next;
					if (rate !== undefined) speed = rate;
					persist();
					return toolClock();
				}),
			service_policy: command('Set a service design option. Inspect policies to read available options.', {
				option: choices(booleanPolicies), enabled: flag,
			}, ({ option, enabled }) => {
				setPolicy(option, enabled);
				return { option, enabled };
			}),
			cache_lifetime: command('Set the cache lifetime in seconds for new entries.', { seconds: choices(cityCacheLifetimes) }, ({ seconds }) => {
				setPolicy('ttl', seconds);
				return { seconds };
			}),
			writer_shards: command('Set the number of short-link writer shards.', { count: choices([1, 2]) }, ({ count }) => {
				setPolicy('shards', count);
				return { count };
			}),
			video_policy: command('Set render queue scheduling.', { policy: choices(['Arrival order', 'Previews first'] as const) }, ({ policy }) => {
				setPolicy('schedule', policy);
				return { policy };
			}),
			transit_bandwidth: command('Change the leased bandwidth of an inter-site cable.', { id, bandwidth: choices([100, 200]) },
				({ id, bandwidth }) => {
					available(cableAt(id).trunk, 'Select an inter-site uplink cable.');
					setBandwidth(id, bandwidth);
					return { id, bandwidth };
				}),
			access_rule: command('Set an access rule allowed for a price, preview, or report operation.', {
				id, job: choices(Object.keys(cityAccessJobs) as CityAccessJob[]),
				rule: choices([...new Set(Object.values(cityAccessChoices).flat())]),
			}, ({ id, job, rule }) => {
				available(unitAt(id).role === rolesForJob(job) && cityAccessChoices[job].includes(rule),
					'Choose a rule listed for this job on the corresponding app or analytics consumer.');
				setAccessRule(id, job, rule);
				return { id, job, rule: world.accessRule(id, job) };
			}),
			cache_access_order: command('Set whether preview requests check the cache before access policy.', { id, cacheFirst: flag },
				({ id, cacheFirst }) => {
					available(unitAt(id).role === 'app', 'Select an application pool.');
					setCacheOrder(id, cacheFirst);
					return { id, cacheFirst };
				}),
			fleet: command('Set autoscaling or capacity limits on a fleet. The minimum cannot exceed the maximum.', {
				id, auto: optional(flag), min: optional(whole(1, 4)), max: optional(whole(1, 4)), reserved: optional(whole(0, 4)),
			}, ({ id, auto, min, max, reserved }) => {
				unitAt(id);
				const fleet = find(world.s.fleets[id], 'fleet', id);
				available((min ?? fleet.min) <= (max ?? fleet.max), 'Minimum copies cannot exceed maximum copies.');
				fleet.auto = auto ?? fleet.auto;
				fleet.min = min ?? fleet.min;
				fleet.max = max ?? fleet.max;
				fleet.reserved = reserved ?? fleet.reserved;
				update();
				return { id, auto: fleet.auto, min: fleet.min, max: fleet.max, reserved: fleet.reserved };
			}),
		};
		const play = {
			request: command('Queue a customer operation or retry the last checkout. Advance the clock to receive a reply.', {
				operation: choices(operations), retry: optional(flag),
			}, ({ operation, retry }) => {
				available(!retry || operation === 'checkout' && world.s.lastToken, 'Only an existing checkout can be retried.');
				request(operation, retry);
				return { queued: operation };
			}),
			access_request: command('Queue a request as a selected guest, member, merchant, or worker.', {
				job: choices(Object.keys(cityAccessJobs) as CityAccessJob[]), actor: choices(Object.keys(cityActors) as CityActor[]),
				listing: optional(choices(Object.keys(cityListings) as CityListing[])),
			}, ({ job, actor, listing }) => {
				available(!listing || job === 'price', 'Listing is only used by price edits.');
				accessRequest(job, actor, listing);
				return { queued: job, actor };
			}),
			surge: command('Start ten simulated seconds of additional demand.', { operation: choices(operations) }, ({ operation }) => {
				surge(operation);
				return { operation, endsAt: world.s.surgeUntil };
			}),
			online: command('Take a simulated machine, cable, or platform offline, or bring it back online.', { id, online: flag },
				({ id, online }) => {
					find(findEquipment(id), 'machine, cable, or platform', id);
					setOnline(id, online);
					return { id, online };
				}),
			deploy: command('Roll out a healthy or failing revision in the selected fleet.', { id, healthy: flag }, ({ id, healthy }) => {
				unitAt(id);
				const fleet = find(world.s.fleets[id], 'fleet', id);
				available(!fleet.copies.some(copy => copy.phase === 'starting' && copy.revision === fleet.revision), 'A deployment is already starting.');
				world.deploy(id, healthy);
				update();
				return { id, revision: fleet.revision, healthy };
			}),
			expire_key: command('Expire the hot key on a cache.', { id }, ({ id }) => {
				available(unitAt(id).role === 'cache', 'Select a cache machine.');
				experiment(current => { delete current.s.caches[id]; });
				return { id };
			}),
			delete_headline: command('Delete the stored headline on the connected live writer.', { id }, ({ id }) => {
				available(unitAt(id).role === 'writer' && world.net.up(id), 'Select an online writer.');
				experiment(current => current.deleteHeadline(id));
				return { id };
			}),
			race_for_last_seat: command('Queue two checkouts for the last seat in the current design.', {}, () => {
				race('');
				return { queued: 2 };
			}),
			lose_payment_reply: command('Drop the next checkout acknowledgement in the simulation.', {}, () => {
				experiment(current => { current.s.dropAck = true; });
			}),
			promote_replica: command('Promote a reader after its former writer has gone offline.', { id }, ({ id }) => {
				unitAt(id);
				available(promote(id), notice);
				return { id };
			}),
			restore_backup: command('Restore a saved backup to its connected writer.', { id }, ({ id }) => {
				unitAt(id);
				available(restoreBackup(id), notice);
				return { id };
			}),
			replay_events: command('Restart a consumer at the beginning of retained events.', { id }, ({ id }) => {
				unitAt(id);
				find(world.s.consumers[id], 'consumer', id);
				replayEvents(id);
				return { id };
			}),
			trip_target: command('Trip a machine, cable or site on the live and checkpoint designs for twelve seconds.', { id }, ({ id }) => {
				available(tripTarget(id),notice);
				return world.s.drillWindow;
			}),
			start_comparison: command('Start or replace the paired scorecard checkpoint.', {}, () => {
				checkpointNow();
				return { checkpoint };
			}),
			end_comparison: command('Save and end an active paired comparison.', {}, () => {
				available(baseline && world.s.time > world.s.score.start, 'Start a comparison and advance time before saving it.');
				return endComparison();
			}),
			rack_control: command('Run a rack action or set one of its choices. Inspect the rack for exact labels and values.', {
				id, node: optional(id), label: string(120), value: optional(string(120)),
			}, ({ id, node = '', label, value }) => {
				const rack = rackAt(id);
				if (node) find(rack.trial.board.nodes.find(machine => machine.id === node), 'rack machine', node);
				const setting = find(rack.view(node).settings.find(item => item.label === label), 'rack control', label);
				available(setting.kind === 'action' ? value === undefined : setting.choices.some(choice => choice.value === value),
					'Use a listed value for a choice and omit value for an action.');
				available(rack.apply({ node, label, value }), 'This rack action is disabled or the rack edit limit was reached.');
				if (label === clusterStartLabel) running = true;
				update();
				return serializeRack(rack);
			}),
			reset_rack: command('Pause and replace this scenario rack run.', { id, confirm: flag }, ({ id, confirm }) => {
				const rack = rackAt(id);
				available(confirm, 'Set confirm to true to replace this rack run.');
				prepareRack(rack);
				return serializeRack(rack);
			}),
		};
		return mountMoonTools('everything', goto, {
			state: () => ({
				clock: toolClock(), objective: 'Operate the shared service network and scenario racks.',
				metrics: world.metrics(), leasePerHour: world.hourly, publicHealth: world.s.publicHealth,
				checkpoint: baseline ? checkpoint : null, rackCount: deck.racks.length,
				activeSurge: world.s.surgeUntil > world.s.time ? { operation: world.s.surge, endsAt: world.s.surgeUntil } : null,
				availableActions: { importPlatform: !!imported, undo: !!previous, retryCheckout: !!world.s.lastToken },
			}),
			inspect: {
				topology: ({ offset, limit }) => {
					const { sites, units, cables } = world.s.layout;
					return {
						platforms: page(sites, offset, limit), cables: page(cables, offset, limit),
						machines: page(units, offset, limit),
						coordinates: 'Machine positions are relative to their platform. Add the platform origin to get world coordinates for construction.',
					};
				},
				machine: ({ id: target }) => {
					const unit = unitAt(target ?? '');
					const access = unit.role === 'app' ? { price: world.accessRule(unit.id, 'price'), preview: world.accessRule(unit.id, 'preview'),
						cacheFirst: world.cacheBeforeAccess(unit.id) } : unit.role === 'analytics' ? { report: world.accessRule(unit.id, 'report') } : undefined;
					return { ...unit, label: equipment[unit.role][0], stats: world.inspect(unit.id), access,
						fleet: world.s.fleets[unit.id], operations: topics.find(topic => topic.role === unit.role)?.operations };
				},
				platform: ({ id: target }) => {
					const site = find(world.s.layout.sites.find(site => site.id === target), 'platform', target ?? '');
					return { ...site, stats: world.inspect(site.id) };
				},
				cable: ({ id: target }) => {
					const cable = cableAt(target ?? '');
					return { ...cable, stats: world.inspect(cable.id) };
				},
				policies: () => ({ ...world.s.policy, accessChoices: cityAccessChoices, actors: cityActors, listings: cityListings }),
				racks: ({ id: target, offset, limit }) => {
					if (!target) return page(deck.racks.map(rack => ({
						id: rack.spec.id, title: rack.spec.title, lastReport: rack.lastReport, done: rack.trial.done,
					})), offset, limit);
					const [id, node] = target.split('/');
					const rack = rackAt(id);
					return { ...serializeRack(rack, node), machines: page(rack.trial.board.nodes.map(({ id, label }) =>
						({ id, label, inspectionId: rack.spec.id + '/' + id })), offset, limit) };
				},
				traces: ({ id: target, offset, limit }) => target === undefined ? page(traces(), offset, limit) :
					find(traces().find(trace => String(trace.id) === target), 'request trace', target),
				bulletins: ({ offset, limit }) => {
					const { history, metrics, bulletin } = world.monitorSnapshot();
					return { metrics, bulletin, history: page(history, offset, limit) };
				},
				scorecards: ({ offset, limit }) => ({ live: currentComparison(), history: page(readScorecards('everything', 'checkpoint'), offset, limit) }),
			},
			build, configure, play,
			advance: seconds => {
				const before = world.s.time;
				step(seconds);
				return { elapsed: world.s.time - before, clock: toolClock(), metrics: world.metrics(),
					comparisonActive: !!baseline };
			},
		});
	}

</script>

<svelte:head><title>Everything Floor · Scale Me to the Moon</title></svelte:head>
<div use:pixelDensity class="game-session city">
	<GameShell factoryDock={{ map, build: openBuild, undo: previous ? undo : undefined, monitor: () => show('coverage'), result: measuredCity ? () => { measurementResultOpen = true; } : undefined }} bind:paletteOpen {measure} resumeAfterMeasure onMeasureStart={() => { dismiss(); measurementResultOpen = false; }} notification={drawer ? undefined : notice}
		title="Everything Floor"
		mode="Everything Floor"
		state={running ? 'Running' : 'Paused'}
		objective="Everything Floor"
		bind:running
		bind:speed
		{live} clock={pace}
		time={view.time + ' s'}
		{dismiss}
		monitor={view.monitor}
		monitorMode="everything"
		{inspectMonitor}
		controls="Drag open space or use arrow keys to pan. Select a bay name to zoom in, or select a machine to inspect it. Green packets are requests and blue packets are replies. Glowing pads show virtual instances."
		stats={[
			{ label: 'Machines', value: scene.board.nodes.filter((node) => node.cluster?.kind !== 'socket').length },
			{ label: 'Active cables', value: scene.activeCables },
			{ label: 'Core delivered', value: view.metrics[0].value },
			{ label: 'Core lease', value: '$' + view.lease.toFixed(0) + '/hr' },
		]}
	>
		{#snippet runSetup()}
			<PracticeTraffic roles={world.roles} send={(role,count) => world.testTraffic(role,count)} />
		{/snippet}
		{#snippet menuActions(closeMenu)}
			<button
				class="secondary"
				onclick={() => {
					closeMenu(false);
					step(1);
				}}>Step 1s</button
			>
			<button
				class="secondary"
				onclick={() => {
					closeMenu();
					show('trace');
				}}>Request trace</button
			>
			<button
				class="secondary"
				onclick={() => {
					closeMenu();
					show('compare');
				}}>Compare designs</button
			>
		{/snippet}
	</GameShell>
	<main>
		<MapView
			bind:this={map}
			resumeTraffic={() => { running = true; persist(); }}
			board={scene.board}
			sim={scene.sim}
			clock={pace}
			{revision}
			{selected}
			markedPath={tracePath}
			{placing}
			placingArt={tool in equipment ? cityArt[tool as Role] : undefined}
			placingLabel={tool in equipment ? equipment[tool as Role][0] : undefined}
			editable
			paused={!running}
			{speed}
			inspect={(n) => choose(n.id)}
			put={(x, y) => place({ x, y })}
			{connect}
			{disconnect}
			{move}
			beginMove={() => {
				dragStart = remember();
			}}
			endMove={() => {
				previous = dragStart;
				dragStart = null;
				persist();
			}}
			cancel={cancelTool}
			placePlatform={tool === 'platform' ? place : undefined}
		/>

		{#if drawer}
			{@const drawerTitle = drawer === 'inspect' ? view.title : drawer === 'build' ? 'Build on the network'
				: drawer === 'coverage' ? 'Interview coverage' : drawer === 'trace' ? 'Request trace' : 'Compare designs'}
			<GameWindow open inspection={drawer !== 'build'} compactHeader={drawer === 'build'}
				size={drawer === 'build' ? 'compact' : 'standard'} title={drawerTitle} titleTarget="city-drawer-title"
				titleHelp={drawer === 'inspect' ? view.topic?.detail : undefined} icon="Scan" closeLabel="Close inspector" dismiss={dismiss}>
<aside data-window-content class="inspector" aria-label={drawerTitle}>
				<GameNotice message={notice} />
				{#if drawer === 'build'}
					<button onclick={() => setTool('platform')}>Build platform</button>
					{#if imported}<button
							onclick={() => {
								setTool('platform');
								importing = true;
							}}>Place saved factory platform</button
						>{/if}
					<div class="catalog">
						{#each roles as r}<button onclick={() => setTool(r)}
								><MachineBadge kind={equipment[r][1]} art={cityArt[r]} />{equipment[r][0]}</button
							>{/each}
					</div>
				{:else if drawer === 'coverage'}
					<div>
						<button
							onclick={() => {
								step(1);
							}}>Step 1s</button
						><button onclick={() => show('trace')}>Request trace</button><button
							onclick={() => show('compare')}>Compare designs</button
						>
					</div>
					{#each topics as t}<HelpTip text={t.detail}>
						{#snippet target(helpId)}<button class="entry" aria-describedby={helpId}
							onclick={() => locate(t.role)}>{t.title}</button>{/snippet}
					</HelpTip>{/each}
					<button onclick={() => locate('app')}>Merchant and member access</button>
					<button onclick={() => locate('analytics')}>Reporting access</button>
					<h2>Scenario bays</h2>
					{#each deck.racks as rack}<button onclick={() => visitRack(rack.spec.id)}
							>{rack.spec.title}</button
						>{/each}
				{:else if drawer === 'compare'}
					{#if measuredCity}<ScenarioScorecard card={measuredCity} />{/if}
					<p>
						Save the shared service network as a baseline, change its design, then run the same customer
						traffic and faults in both.
					</p>
					<label>Failure target <select bind:value={practiceTarget}><option value="">Select machine, cable or site</option>
						{#each view.targets as t}<option value={t.id}>{t.label}</option>{/each}</select></label>
					<button disabled={!practiceTarget || !!(view.drill && view.time<view.drill.end)} onclick={()=>tripTarget(practiceTarget)}>Trip target for 12 s</button>
					{#if view.drill}<p>{view.drill.label} · {view.drill.arrivals} arrivals · {view.drill.replies} replies from that group · {view.drill.lateReplies ?? 0} replies after recovery</p>{/if}
					{#if view.baselineDrill}<p>Checkpoint · {view.baselineDrill.label} · {view.baselineDrill.arrivals} arrivals · {view.baselineDrill.replies} replies</p>{/if}
					<button onclick={checkpointNow}>{baseline ? 'Replace checkpoint' : 'Start comparison'}</button>
					{#if view.baseline}<p>Checkpoint at {checkpoint}s · both runs at {view.time}s</p>
						<button
							onclick={endComparison}>Save and end comparison</button
						>
						<ScenarioScorecard card={view.score} baseline={view.baseline} live />
					{:else}
						<ScenarioScorecard scenario="everything" stage="checkpoint" />
					{/if}
				{:else if drawer === 'trace'}
					{@render trace()}
					{#if view.accessSamples.length}
						<h2>Recent access requests</h2>
						{#each view.accessSamples as sample (sample.id)}
							<button onclick={() => openPinnedTrace(sample.id)}>
								#{sample.id} · {verbs[sample.operation]} · {sample.access ? cityActors[sample.access.actor].label : 'Customer'}
							</button>
						{/each}
					{/if}
				{:else if drawer === 'inspect' && view.rack}
					<RackInspector
						rack={view.rack}
						node={view.rackNode}
						now={view.time}
						{revision}
						{update}
						legacy={!!deck.legacyDeployment}
						select={(id) => choose(view.rack!.spec.id + '/' + id)}
						resume={() => { running = true; }}
						prepare={() => view.rack && prepareRack(view.rack)}
					/>
				{:else if drawer === 'inspect'}
					<dl>
						{#each view.rows as [label, value]}<div>
								<dt>{label}</dt>
								<dd>{value}</dd>
							</div>{/each}
					</dl>
					{#if view.n?.role === 'uplink'}<button onclick={() => choose(view.n!.site)}
							>Inspect platform</button
						>{/if}
					{#if view.n || view.c || view.site}
						<button onclick={() => fault(selected)}
							>{(view.n ?? view.c ?? view.site)?.online
								? view.c
									? 'Cut cable'
									: view.site
										? 'Take site offline'
										: 'Stop equipment'
								: view.c
									? 'Repair cable'
									: view.site
										? 'Restore site'
										: 'Restart equipment'}</button
						>
					{/if}
					{#if view.c}
						<p>{view.c.from} ↔ {view.c.to}</p>
						{#if view.c.trunk}<button
								onclick={() => {
									if (view.c) setBandwidth(view.c.id, view.c.bandwidth === 100 ? 200 : 100);
								}}>Lease {view.c.bandwidth === 100 ? 200 : 100} transfers/s</button
							>{/if}
						<button
							onclick={() => {
								unwind(selected);
								dismiss();
							}}>Unwire</button
						>
					{/if}
					{#if view.n}
						{@const n = view.n}
						{#if n.role === 'app' || n.role === 'analytics'}
							<h2>Access controls</h2>
							{#each (n.role === 'app' ? ['price', 'preview'] : ['report']) as job (n.id + job)}
								{@const kind = job as CityAccessJob}
								<AccessInspector
									job={kind}
									rule={view.accessRules[kind]}
									change={rule => setAccessRule(n.id, kind, rule)}
									run={(actor, listing) => accessRequest(kind, actor, listing)}
									cacheFirst={view.cacheBeforeAccess}
									changeCacheOrder={first => setCacheOrder(n.id, first)}
								/>
							{/each}
							{#if view.lastAccess}<button onclick={() => openPinnedTrace(view.lastAccess!.id)}>Inspect last access request</button>{/if}
						{/if}
						{#if n.role !== 'uplink'}<button
								onclick={() => {
									const { id, role } = n;
									setTool(role);
									relocate = id;
								}}>Move equipment</button
							>{/if}
						{#if view.topic}
							{#each view.topic.operations as op}<button onclick={() => request(op)}>{verbs[op]}</button
								>{/each}
							<button onclick={() => surge(view.topic!.operations[0])}>Surge traffic</button>
						{/if}
						{#if n.role === 'gateway'}
							<button
								onclick={() => {
									setPolicy('edge', !view.policy.edge);
								}}>Edge cache · {view.policy.edge ? 'on' : 'off'}</button
							>
							<button
								onclick={() => {
									setPolicy('limit', !view.policy.limit);
								}}>Admission limit · {view.policy.limit ? '14/s' : 'off'}</button
							>
							<button onclick={() => surge('redirect')}>Redirect burst</button>
						{/if}
						{#if n.role === 'cache'}
							<button
								onclick={() => {
									setPolicy('cache', !view.policy.cache);
								}}>Cache-aside · {view.policy.cache ? 'on' : 'off'}</button
							>
							<CacheLifetime value={view.policy.ttl} options={cityCacheLifetimes}
								change={seconds => {
									setPolicy('ttl', seconds);
								}} />
							<button
								onclick={() =>
									experiment((w) => {
										delete w.s.caches[selected];
									})}>Expire hot key</button
							><button onclick={() => surge('read')}>Reader surge</button>
						{/if}
						{#if n.role === 'writer'}
							<button
								onclick={() => {
									setPolicy('sync', !view.policy.sync);
								}}
								>Remote commit acknowledgement · {view.policy.sync ? 'required' : 'asynchronous'}</button
							>
							<button
								onclick={() => {
									setPolicy('shards', view.policy.shards === 1 ? 2 : 1);
								}}>Short-link writer shards · {view.policy.shards}</button
							>
							<button onclick={() => experiment((w) => w.deleteHeadline(selected))}
								>Delete headline</button
							>
						{/if}
						{#if n.role === 'app'}
							{#if view.writers.length}
								<label>Writer route <select value={n.writerId ?? ''} onchange={(event) => {
									const unit = world.net.units.get(selected);
									if (unit) unit.writerId = event.currentTarget.value || undefined;
									update();
								}}>
									<option value="">Automatic shard selection</option>
									{#each view.writers as writer}<option value={writer}>{writer}</option>{/each}
								</select></label>
							{/if}
							<button
								onclick={() => {
									setPolicy('readReplica', !view.policy.readReplica);
								}}>Public read route · {n.replicaShare === undefined ? view.policy.readReplica ? 'replica' : 'writer' : n.replicaShare + '% replica target'}</button
							>
							<button onclick={() => race()}>Race for last seat</button>
							<button
								onclick={() => {
									setPolicy('atomic', !view.policy.atomic);
								}}>Atomic reservation · {view.policy.atomic ? 'on' : 'off'}</button
							>
							<button
								onclick={() =>
									experiment((w) => {
										w.s.dropAck = true;
									})}>Lose next payment reply</button
							>
							<button disabled={!view.canRetry} onclick={() => request('checkout', true)}
								>Retry last order</button
							>
							<button
								onclick={() => {
									setPolicy('idempotent', !view.policy.idempotent);
								}}>Idempotent payments · {view.policy.idempotent ? 'on' : 'off'}</button
							>
						{/if}
						{#if view.fleet}
							{@const f = view.fleet}
							<p>
								{n.role === 'app' ? 'Each container on the host represents one Web app Pod.' : 'Each light on the pad represents a copy.'} Ready copies serve traffic while a deployment
								starts or drains instances. Committed slots cost less per hour. On-demand slots are
								billed while provisioned.
							</p>
							<button
								onclick={() => {
									setFleet(selected, 'auto', !f.auto);
								}}>Horizontal autoscaling · {f.auto ? 'on' : 'off'}</button
							>
							<button
								onclick={() => {
									setFleet(selected, 'min', (f.min % f.max) + 1);
								}}>Minimum · {f.min}</button
							>
							<button
								onclick={() => {
									setFleet(selected, 'max', f.max === 4 ? Math.max(f.min, 1) : f.max + 1);
								}}>Maximum · {f.max}</button
							>
							<button
								onclick={() => {
									setFleet(selected, 'reserved', (f.reserved + 1) % 5);
								}}>Reserved slots · {f.reserved}</button
							>
							<button onclick={() => { world.deploy(selected, false); update(); }}
								>Deploy failing revision</button
							>
							<button onclick={() => { world.deploy(selected, true); update(); }}
								>Deploy healthy revision</button
							>
						{/if}
						{#if n.role === 'reader'}<button
								onclick={() => {
									promote(selected);
								}}>Promote replica</button
							>{/if}
						{#if n.role === 'backup'}
							{#each view.snapshots as snapshot (snapshot.source + '/' + snapshot.at)}
								<button onclick={() => restoreBackup(selected, snapshot.at)}>
									Restore {snapshot.source} · {snapshot.at} s · v{snapshot.data.version}{snapshot.data.deleted ? ' · Deleted' : ''}
								</button>
							{/each}
						{/if}
						{#if n.role === 'chat'}<button
								onclick={() => {
									setPolicy('push', !view.policy.push);
								}}>Fan-out on {view.policy.push ? 'write' : 'read'}</button
							>{/if}
						{#if n.role === 'worker' || n.role === 'object'}<button
								onclick={() => {
									setPolicy('schedule', view.policy.schedule === 'Previews first' ? 'Arrival order' : 'Previews first');
								}}>Scheduling · {view.policy.schedule}</button
							>{/if}
						{#if world.s.consumers[selected]}<button
								onclick={() => {
									replayEvents(selected);
								}}>Replay retained events</button
							>{/if}
						{#if view.wires.length}<h2>Connected cables</h2>
							{#each view.wires as cable}<button onclick={() => choose(cable.id)}
									>{cable.from === n.id ? '→ ' + cable.to : '← ' + cable.from}</button
								>{/each}{/if}
					{/if}
					{#if view.trace?.operation}<details>
							<summary>Last customer request</summary>{@render trace()}
						</details>{/if}
				{/if}
			</aside>
</GameWindow>
		{/if}
	</main>
</div>
{#snippet trace()}
	{#if view.trace}<p>
			<strong>{verbs[view.trace.operation]}</strong> · {view.trace.access?.outcome === 'correct-refusal'
				? 'Correctly refused'
				: view.trace.access?.outcome === 'wrong-refusal'
					? 'Incorrectly refused'
					: view.trace.access?.outcome === 'violation'
						? (view.trace.access.impact === 'price-change' ? 'Unauthorized price committed' : 'Protected data exposed')
						: view.trace.ok ? 'Delivered' : 'Failed'} · {view
				.trace.ms} ms
		</p>
		{#if view.trace.access?.outcome === 'violation' && view.trace.access.replied === false}
			<p>The access violation took effect before the reply failed.</p>
		{:else if view.trace.access?.replied === null}
			<p>The access violation took effect. The reply is still in transit.</p>
		{/if}
		{#if view.trace.cacheLookup}<p>{cacheLookupLabel(view.trace.cacheLookup)}</p>{/if}
		{#if view.trace.headline}
			<p>{view.trace.headline.stale ? 'Stale reply · ' : ''}Returned v{view.trace.headline.returned} · Writer at request start v{view.trace.headline.expected}</p>
		{/if}
		<ol>
			{#each view.trace.steps as step}<li>{step}</li>{/each}
		</ol>
		<button onclick={follow}>Highlight request path</button>
	{:else if traceId !== null}
		{#if traceSummary}<p>{traceSummary}</p>{/if}
		<p>Request #{traceId} is outside the recent trace window.</p>
	{:else}<p>Run or step the clock to trace a customer request.</p>{/if}
{/snippet}

<GameWindow open={measurementResultOpen} title="Result" subtitle="Everything Floor" icon="Activity" result
	dismiss={() => { measurementResultOpen = false; }}>
	{#if measuredCity}<ScenarioScorecard card={measuredCity} resultOnly />{/if}
</GameWindow>

<style>
	aside {
		position: absolute;
		z-index: 3;
		color: var(--lunar-light);
	}

	button {
		font: 600 12px var(--body, system-ui);
		color: var(--lunar-light);
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-rim);
		padding: 6px 9px;
		cursor: pointer;
	}
	button:hover {
		background: var(--lunar-edge);
	}
	button:disabled {
		opacity: 0.5;
	}
	aside {
		left: auto;
		bottom: auto;
		right: var(--hud-gap);
		top: var(--hud-gap);
		width: min(340px, calc(100% - 20px));
		max-height: calc(100% - var(--dock-clearance, 100px) - 32px);
		box-sizing: border-box;
		overflow: auto;
		font: 13px/1.45 var(--body, system-ui);
	}
	aside button {
		margin: 2px;
	}
	dl div {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	h2,
	summary {
		font-size: 13px;
		margin: 12px 0 4px;
	}
	dl {
		margin: 8px 0;
	}
	dl div {
		border-bottom: 1px solid var(--lunar-edge);
		padding: 4px 0;
	}
	dt {
		color: var(--lunar-muted);
	}
	dd {
		margin: 0;
		text-align: right;
	}
	.catalog {
		display: grid;
		grid-template-columns: 1fr 1fr;
	}
	.catalog button {
		display: flex;
		align-items: center;
		gap: 5px;
		text-align: left;
	}
	.entry {
		display: block;
		text-align: left;
		width: 100%;
	}
	ol {
		padding-left: 20px;
	}
	@media (max-width: 850px) {
		aside {
			top: var(--hud-gap);
			max-height: calc(100% - var(--dock-clearance, 100px) - 24px);
		}
	}
	@media (max-width: 700px) {
		.inspector {
			top: auto;
			bottom: calc(var(--dock-clearance, 100px) + 5px);
			max-height: 37vh;
			left: var(--hud-gap);
			right: var(--hud-gap);
			width: auto;
		}
	}
	@media (max-width:480px) {
		.city :global(.instrument:nth-child(n + 3)) {display:none;}
	}
</style>
