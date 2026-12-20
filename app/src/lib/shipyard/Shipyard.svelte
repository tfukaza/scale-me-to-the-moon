<script lang="ts">
	import { dragWindow } from '$lib/ui/kit/drag-window';
	import { fabricBranches } from '../pallet/works/cable-key';
	import { itinerary } from './cable-run';
	import PodTemplate from './PodTemplate.svelte';
	import { bounds as craneBounds, dock as receiver } from './orbital';
	import {
		templateSeat,
		nextAge,
		memoryLabel,
		sourceName,
		sameFittings,
		visibleRead,
		type Draft,
		title as serviceName,
	} from './template';
	import FinIcon from './FinIcon.svelte';
	import TripTicket from './TripTicket.svelte';
	import {
		findTrip,
		lineTrip,
		findRead,
		unavailableRead,
		type LineTrip,
	} from '../game/infrastructure/line-trip';
	import { onMount, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { alignedSpan, pixelDensity } from '$lib/factory/pixel-density';
	import { AnimationFrames } from '$lib/ui/animation-frames';
	import { localTransitMs } from '$lib/game/infrastructure/regions';
	import { webTiming } from '$lib/game/pace';
	import { lineAt, lineTotals, nextReady, type runLine } from '$lib/game/infrastructure/service-line';
	import { type Contract, result } from '$lib/shipyard/contracts';
	import { aim, draw, centres, loadArt, platform, traffic } from '$lib/shipyard/floor';
	import {
		cable, panel, terminal,
		database,
		replica,
		replicaCode,
		maxAge,
		deploy,
		readProgram,
		type Service,
		setAge,
		emptyDeck,
		fitFoundations,
		centerTile,
		cell,
		capacity,
		paint,
		rental,
		role,
		source,
		wire,
		zone,
		type Layout,
		type Tool,
	} from '$lib/shipyard/layout';
	import { kit, nextBank, rentals } from '$lib/shipyard/yard-input';
	import './shipyard.css';

	let {
		contract: job,
		initial,
		goal,
		total,
		chapter,
		onchange,
		onscore,
		onnext,
		onprevious,
		onscenarios,
	}: {
		contract: Contract;
		initial: Layout;
		goal: number;
		total: number;
		chapter: string;
		onchange: (layout: Layout) => void;
		onscore: (won: boolean) => void;
		onnext?: () => void;
		onprevious?: () => void;
		onscenarios: () => void;
	} = $props();
	let root: HTMLElement;
	let canvas: HTMLCanvasElement;
	let rail = $state(0);
	let brief = $state(false);
	// × on the mission window hides it behind a one-line key that restores it.
	let missionHidden = $state(false);
	let pocket = $state(false);
	let footerHeight = $state(0);
	let art = $state.raw<Awaited<ReturnType<typeof loadArt>>>();
	let plan = $state.raw<Layout>([]);
	let history = $state.raw<Layout[]>([]);

	const desktopTools = new MediaQuery('(min-width: 960px) and (pointer: fine)');
	let patchStart = $state(-1);
	let tool = $state<Tool>('look');
	let hire = $state(0);
	let measured = $state.raw<ReturnType<typeof runLine>>();
	let now = $state(0);
	let playing = $state(false);
	let slow = $state(false);
	let trip = $state.raw<LineTrip>();
	let lastRequest = $state<number>();
	let returnTime = 0;
	const clockText = $derived(trip || slow ? Math.round(now) + ' ms' : (now / 1000).toFixed(1) + ' s');
	const duration = $derived(job.demand.duration * 1000);
	// A receipt and its optional standby publication finish independently.
	// Preserve the caller's elapsed time while the second trip plays out.
	const end = $derived(trip ? Math.max(trip.end, trip.copy?.end ?? 0) : duration);
	const jump = $derived(trip && now < trip.end ? trip.end : end);
	let returnView: { selection: number; x: number; y: number; zoom: number; w: number; h: number } | undefined;
	const closeTrip = () => {
		trip = undefined;
		selected = returnView?.selection ?? -1;
		hover = -1;
		if (returnView && root.clientWidth === returnView.w && root.clientHeight === returnView.h) {
			zoom = returnView.zoom;
			resize();
			position.x = returnView.x;
			position.y = returnView.y;
		} else home();
		returnView = undefined;
		seek(returnTime);
	};
	function trace(mode: 'refusal' | 'miss' | 'stale' | 'same' | 'near' | 'first' | 'hit' | 'shared' | number = 'near') {
		if (!measured || trip) return;
		const subject = selected >= 0 && plan[selected] > cable ? String(selected) : undefined;
		const follow =
			typeof mode === 'number'
				? lineTrip(measured, -1 - mode)
				: (mode === 'first' || mode === 'hit' || mode === 'shared') && subject
					? findRead(measured, subject, now, mode)
					: mode === 'same' && lastRequest
						? lineTrip(measured, lastRequest)
						: findTrip(
								measured,
								now,
								mode === 'near' || mode === 'refusal'
									? { forward: true, host: subject, refusedHere: mode === 'refusal' }
									: { result: 'missed', stale: mode === 'stale' },
							);
		if (!follow) {
			message =
				mode === 'shared'
					? 'No shared read sampled on this Pod'
					: mode === 'hit'
						? 'No recorded RAM hit on this Pod'
						: mode === 'first'
							? 'No recorded read on this Pod'
							: 'No sampled request here · Try another host or time';
			return;
		}
		returnTime = now;
		returnView = {
			selection: selected,
			x: position.x,
			y: position.y,
			zoom,
			w: root.clientWidth,
			h: root.clientHeight,
		};
		playTrip(follow);
	}
	function playTrip(follow: LineTrip) {
		brief = false;
		choose('look');
		trip = follow;
		home();
		if (follow.ordinal > 0) lastRequest = follow.ordinal;
		seek(follow.at);
		playing = !reduced && follow.at < follow.end && follow.stages.some((stage) => stage.kind === 'flight');
	}
	function standby() {
		if (!plan[replica] && network.hosts.length + network.detached >= capacity) {
			message = 'No space · Remove a host first';
			return;
		}
		change(plan.with(replica, plan[replica] ? 0 : replicaCode));
		message = plan[replica]
			? 'B copies saves · Check both Pod templates for a read route'
			: 'Standby removed';
	}
	let reduced = $state(false);
	let status = $state('');
	let message = $state('');
	let selected = $state(-1);
	let hover = $state(-1);
	let suggestion = $state<'A' | 'B'>();
	const feeds = ['A', 'B'] as const;
	let position = $state({ x: 0, y: 0, unit: 1 });
	let size = $state({ w: 0, h: 0 });
	let zoom = $state(0);
	let drag = $state<{
		pointer: number;
		x: number;
		y: number;
		ox: number;
		oy: number;
		from: number;
		pan: boolean;
		moved: boolean;
	}>();
	let worker: Worker | undefined;
	const network = $derived(wire(plan));
	let editing = $state.raw<Draft>();
	let beforeEdit: { x: number; y: number; zoom: number; w: number; h: number; selected: number } | undefined;
	const service = $derived<Service>(
		selected >= 0 && plan[selected] > cable && role(plan[selected]) === 'render' ? 'render' : 'api',
	);
	const seat = $derived(templateSeat(size.h > size.w));
	// At minimum zoom a wide installation can reach both corners.
	// Leave the crane's full sweep clear when both instruments fit to its left.
	const besideMission = $derived.by(() => {
		const unit = position.unit;
		const x = Math.round(size.w / 2) + position.x;
		const top = (Math.round(size.h / 2) + position.y + craneBounds.top) * unit;
		const room = (x + craneBounds.left) * unit;
		const margin = (size.w - x - craneBounds.right) * unit;
		return !rail && size.w * unit > 880 && top < 116 && margin < 410 && room > 810;
	});
	const owner = $derived(
		trip?.lookup?.leader && measured ? lineTrip(measured, trip.lookup.leader) : undefined,
	);
	const contact = $derived(trip && itinerary(network, trip, owner));
	const read = $derived(visibleRead(trip, now));
	// The inspected packet belongs to the measured program. Remove the
	// sample while previewing a different fit, including a RAM change.
	const inspection = $derived(
		editing &&
			read &&
			read.role === editing.service &&
			sameFittings(readProgram(plan)[read.role], editing.routes[read.role])
			? read
			: undefined,
	);
	function availability(id: number) {
		if (!measured || !plan[id] || (id !== database && id !== replica)) return '';
		const index = network.index[id];
		if (index < 0) return 'Offline';
		const status = lineAt(measured, index, now).phase;
		if (status === 'starting') return 'Booting';
		if (status === 'warming') return 'Starting';
		return status === 'offline' || status === 'unavailable' || status === 'idle' ? 'Offline' : '';
	}
	const platformArt = $derived(art && platform(network, art));
	const loads = $derived(measured && traffic(network, measured, job.drawings));

	const frame = $derived(measured && lineTotals(measured, now));
	const plate = $derived.by(() => {
		const marks: { id: number; name: string; left: boolean; dx: number; dy: number }[] = [];
		if (
			editing ||
			!plan.length ||
			network.hosts.length > 9 ||
			position.unit < 0.6 ||
			size.h * position.unit < 490
		)
			return marks;
		marks.push(
			{
				id: source,
				name: 'Fiber in',
				left: false,
				dx: receiver.x - centres[source].x + 33,
				dy: receiver.y - centres[source].y + 10,
			},
			{ id: database, name: 'PostgreSQL', left: true, dx: -68, dy: -50 },
		);
		if (plan[replica]) marks.push({ id: replica, name: 'Standby B', left: false, dx: 66, dy: -28 });
		// While tracing, the journey panel identifies the current host.
		// A floating Pod name can otherwise cover the standby receiver.
		if (trip) return marks;
		for (const type of ['api', 'render']) {
			const id = plan.findLastIndex((n) => n > cable && role(n) === type);
			if (id < 0) continue;
			const parent = centres[network.parent[id]];
			const left = parent ? parent.x > centres[id].x : type === 'render';
			marks.push({
				id,
				name: type === 'render' ? 'Renderer' : 'Node.js',
				left,
				dx: left ? -52 : 52,
				dy: type === 'render' ? 13 : 3,
			});
		}
		return marks;
	});
	const finished = $derived(now >= duration && !!frame);
	const score = $derived(frame && result(frame, job));
	// A modest queue can coexist with an outage. Point at the same
	// completed request that Trace miss will play, only after close.
	const darkRead = $derived.by(() => {
		if (!finished || !measured || !frame?.missed || frame.stale || score?.won) return;
		const miss = findTrip(measured, now, { result: 'missed' });
		return miss && unavailableRead(miss, now);
	});
	$effect(() => {
		if (finished && score) {
			const won = score.won;
			untrack(() => onscore(won));
		}
	});
	const statusTip = $derived.by(() => {
		if (finished && score) {
			if (!score.saved) return 'No save receipt · Check the fiber link to the API';
			if (frame?.stale)
				return frame.stale === 1
					? 'One crew received a different revision'
					: frame.stale + ' crews received a different revision';
			if (frame?.missed && !network.renders && job.demand.requests?.some((r) => r.via === 'render'))
				return 'No renderer connected · Connect a renderer to a panel with Fiber';
			if (darkRead)
				return (
					'Check the ' + serviceName[darkRead.role] + ' read route · ' + sourceName(darkRead) + ' unavailable'
				);
			if (!score.met && frame?.missed && job.demand.faults?.some((f) => f.kind === 'zone'))
				return 'Trace a miss · Which feed still has the drawing?';
			if (frame?.missed && !score.met) return 'Trace a miss to see where the request stopped';
			if (!score.affordable) return 'Over budget · Try a leaner bank or a different lease';
			if (score.won && frame && plan[replica] && (loads?.program.api.balance || loads?.program.render.balance)) {
				const a = frame.hosts[network.index[database]]?.tableReads ?? 0;
				const b = frame.hosts[network.index[replica]]?.tableReads ?? 0;
				return 'Table reads · A ' + a + ' · B ' + b + (frame.shared ? ' · ' + frame.shared + ' shared' : '');
			}
			if (score.won && frame?.shared)
				return (
					frame.reads.toLocaleString('en-US') +
					' table reads · ' +
					frame.shared.toLocaleString('en-US') +
					' crews joined a read'
				);
			if (score.won)
				return goal < total
					? 'Contract met · Your layout carries forward'
					: 'Final contract met · Keep building to beat the bill';
			return 'Inspect the queues or rerun with a different build';
		}
		const fault = job.demand.faults?.find((f) => f.at * 1000 <= now && now < f.until * 1000);
		if (fault?.kind === 'zone')
			return 'Feed ' + fault.target.split('/').at(-1) + ' lost power · Reboot at ' + fault.until + ' s';
		if (fault?.kind === 'shortage') return 'Cloud sold out · Elastic rentals reopen at ' + fault.until + ' s';
		return '';
	});
	const lease = $derived(rentals[hire]);
	const banks = $derived({
		A: nextBank(plan, network.parent, lease.lease, 'A'),
		B: nextBank(plan, network.parent, lease.lease, 'B'),
	});
	const suggestionStroke = $derived(suggestion && banks[suggestion]);
	const preview = $derived.by(() => {
		if (suggestion && suggestionStroke) return paint(plan, suggestionStroke);
		if (tool === 'look' || drag?.pan || hover < 0) return;
		if (tool === 'fiber') {
			const start = patchStart >= 0 ? patchStart : drag?.from;
			if (start === undefined || start === hover) return;
			return paint(plan, { tool, lease: lease.lease, from: cell(start), to: cell(hover) });
		}
		return paint(plan, { tool, lease: lease.lease, from: cell(drag?.from ?? hover), to: cell(hover) });
	});
	const ghost = $derived(preview && { ...preview, wiring: wire(preview.plan) });
	const traceHost = $derived(selected >= 0 && plan[selected] > cable);
	const examining = $derived(
		traceHost && (role(plan[selected]) === 'render' || role(plan[selected]) === 'api'),
	);
	const current = $derived(
		traceHost && measured && network.index[selected] >= 0
			? lineAt(measured, network.index[selected], now)
			: undefined,
	);
	const readyAt = $derived(
		examining && measured ? nextReady(measured, network.index[selected], now) : undefined,
	);
	const local = $derived(examining && !!readProgram(plan)[service].maxAgeMs);
	const clipped = $derived(examining && !!readProgram(plan)[service].coalesce);
	const live = $derived(
		!trip &&
			editing &&
			current &&
			editing.service === service &&
			sameFittings(readProgram(plan)[service], editing.routes[service]) &&
			(current.memory || clipped || current.fetching) &&
			(current.phase === 'ready' || current.phase === 'busy' || current.phase === 'overload')
			? current
			: undefined,
	);
	const focus = $derived(
		examining && !trip ? selected : tool === 'look' && hover >= 0 && plan[hover] && !drag ? hover : selected,
	);
	const details = $derived.by(() => {
		if ((focus === replica || focus === database) && plan[focus]) {
			const name = focus === database ? 'PostgreSQL' : 'Read-only standby · Feed B';
			const index = network.index[focus];
			if (index < 0) return name + ' · Needs fabric';
			const disk = focus === selected ? current : measured && lineAt(measured, index, now);
			const row = disk?.storedRevision !== undefined ? 'Sky v' + disk.storedRevision :
				focus === database ? 'Empty table' : 'No copy yet';
			const status = availability(focus);
			const prefix = name + ' · ' + row;
			if (status) return prefix + ' · ' + status;
			if (disk?.queue || disk?.refused)
				return prefix + ' · ' + disk.queue + ' waiting' +
					(disk.refused ? ' · ' + disk.refused + ' refused this second' : '');
			if (!frame || !disk) return prefix;
			const reads = disk.tableReads ?? 0;
			return prefix + ' · ' + reads + (reads === 1 ? ' read' : ' reads') +
				(focus === replica ? '' : ' · ' + frame.writes + (frame.writes === 1 ? ' receipt' : ' receipts'));
		}
		if (focus === source) return 'Public panel · ' + network.used[source] + ' building fibers · Replies return here';
		const n = plan[focus];
		if (!n) return '';
		const { x, y } = cell(focus);
		const name = 'Zone ' + zone(x) + ' · ' + (x + 1) + ',' + (y + 1);
		if (n === panel) return name + ' · Panel · ' + network.used[focus] + '/' + fabricBranches + ' fibers' +
			(network.parent[focus] < 0 ? ' · Trunk disconnected' : '');
		if (n === cable)
			return (
				name +
				(network.parent[focus] < 0
					? ' · Fabric disconnected'
					: ' · Fabric · ' + network.hosts.length + ' connected · ' + localTransitMs + ' ms per hop')
			);
		const index = network.index[focus];
		const host = (role(n) === 'api' ? 'API' : 'Render') + ' ' + name;
		if (index < 0) return host + (terminal(n) < 0 ? ' · Use Fiber to reach a panel' : ' · Trunk disconnected');
		const h = focus === selected ? current : measured && lineAt(measured, index, now);
		if (!h) return host;
		// A warm lease still goes dark. Never carry the utilization
		// needle across a power cut as a live service status.
		if (h.phase === 'offline') return host + ' · Power off';
		if (h.phase === 'unavailable') return host + ' · No rental available';
		if (h.phase === 'idle') return host + ' · No Pod';
		if (h.phase === 'starting') return host + ' · Host booting';
		if (h.phase === 'warming') return host + ' · Pod starting';
		const queue = h.queue ? ' · ' + h.queue + ' waiting' : '';
		const refused = h.refused ? ' · ' + h.refused + ' refused this second' : '';
		const copy = h.memory ? ' · RAM ' + memoryLabel(h, now, true) : '';
		const sharing = h.waiting ? ' · ' + h.waiting + ' sharing' : '';
		const lease = rental(n) === 'warm' ? '' : ' ' + rental(n);
		return (
			(h.pod ? 'Pod ' + h.pod + ' · ' + zone(x) + lease : host) +
			copy +
			sharing +
			' · ' +
			Math.round(h.utilization * 100) +
			'% CPU' +
			queue +
			refused
		);
	});
	const sketch = $derived.by(() => {
		if (!ghost || !ghost.change.size) return '';
		const n = ghost.change.size;
		if (!suggestion && tool === 'fiber') return terminal(ghost.plan[[...ghost.change][0]]) < 0 ? 'Unplug fiber' : 'Connect fiber';
		if (!suggestion && tool === 'panel') return 'Place Fabric panel';
		if (!suggestion && tool === 'remove') return 'Clear ' + n + ' tiles';
		if (!suggestion && tool === 'cable') return 'Join ' + n + ' fabric tiles';
		let hosts = 0;
		for (const id of ghost.change) if (ghost.plan[id] > cable) hosts++;
		const text =
			suggestion || tool === 'bank'
				? hosts + ' hosts'
				: n + ' ' + (tool === 'api' ? 'API' : 'render') + ' hosts';
		const feed = suggestion ?? zone(cell(hover).x);
		return text + ' · Feed ' + feed + ' · ' + lease.name + ' · ' + ghost.count + '/' + capacity;
	});
	const cacheAge = $derived(maxAge(plan) ?? 0);
	const toolTip = $derived(
		tool === 'look'
			? 'Tap a host · Drag to pan · + A or B adds a bank'
			: kit.find((k) => k.tool === tool)!.tip,
	);

	function measure(autoPlay = false, replay?: number) {
		worker?.terminate();
		measured = undefined;
		playing = false;
		status = 'Measuring…';
		const jobWorker = new Worker(new URL('../../lib/shipyard/measure.worker.ts', import.meta.url), {
			type: 'module',
		});
		worker = jobWorker;
		jobWorker.onmessage = ({ data }) => {
			if (jobWorker !== worker) return;
			measured = data;
			status = '';
			playing = autoPlay && !reduced;
			jobWorker.terminate();
			if (replay !== undefined) {
				const same = lineTrip(data, replay);
				if (same) playTrip(same);
				else message = 'No sample for this request after deployment';
			}
		};
		jobWorker.onerror = () => {
			if (worker === jobWorker) status = 'Could not measure. Retry';
			jobWorker.terminate();
		};
		jobWorker.postMessage({
			hosts: network.hosts,
			demand: job.demand,
			seed: 7143,
			program: readProgram(plan),
		});
	}
	function change(next: Layout, remember = true, replay?: number) {
		trip = undefined;
		if (remember) history = [...history.slice(-39), plan];
		plan = next;
		selected = hover = patchStart = -1;
		message = '';
		if (now >= duration) now = 0;
		onchange(next);
		measure(false, replay);
	}
	function commit(stroke: ReturnType<typeof paint>) {
		if (stroke.count > capacity) {
			message = 'Room for ' + (capacity - network.hosts.length - network.detached) + ' more hosts';
			return;
		}
		if (stroke.change.size) change(stroke.plan);
		else message = stroke.issue || 'Space occupied · remove first';
	}
	function stamp(feed: 'A' | 'B') {
		const stroke = banks[feed];
		if (!stroke) return;
		suggestion = undefined;
		commit(paint(plan, stroke));
		home();
		message = 'Bank built on feed ' + feed + ' · ' + lease.name;
	}
	function undo() {
		if (!history.length) return;
		const prior = history.at(-1)!;
		history = history.slice(0, -1);
		change(prior, false);
	}
	function choose(t: Tool) {
		tool = t;
		patchStart = -1;
		hover = selected = -1;
		drag = undefined;
		message = '';
	}
	function seek(time: number) {
		message = '';
		playing = false;
		now = Math.min(duration, Math.max(0, time));
	}
	// Native range inputs stringify fractional milliseconds. Preserve exact
	// event boundaries (including a last apply a few ulps above the string).
	function scrub(value: number) {
		if (trip)
			for (const stop of trip.times) {
				if (Math.abs(stop - value) < 1e-7) {
					seek(stop);
					return;
				}
			}
		seek(value);
	}
	function toggle() {
		if (!measured) return;
		message = '';
		if (now >= end) now = trip?.at ?? 0;
		playing = !playing;
	}
	function center(id = centerTile) {
		const point = id === source ? receiver : centres[id];
		position.x = -point.x + (rail ? Math.round((48 - rail) / 2 / position.unit) : 0);
		position.y = -point.y + (id === database || id === replica ? 36 : 0);
	}
	function inspect(id: number) {
		choose('look');
		selected = id;
		zoom = Math.max(zoom, Math.min(6, Math.ceil(1.35 * devicePixelRatio)));
		resize();
		center(id);
	}
	function worst() {
		const top = frame?.top;
		if (!top) return;
		seek(top.at);
		inspect(Number(top.host));
	}
	function resize() {
		const dpr = window.devicePixelRatio;
		const unit = zoom / dpr;
		const w = alignedSpan(Math.ceil(root.clientWidth / unit), unit);
		const h = alignedSpan(Math.ceil(root.clientHeight / unit), unit);
		root.style.setProperty('--art-unit', unit + 'px');
		size = { w, h };
		position.unit = unit;
	}
	function magnify(direction: number, x?: number, y?: number) {
		// Keep the inspected machine in the unobstructed part of the deck
		// on button zoom. Pointer-wheel zoom stays anchored at its cursor.
		if (x === undefined && traceHost && !trip) {
			zoom = Math.max(1, Math.min(6, zoom + direction));
			resize();
			center(selected);
			return;
		}
		x ??= root.clientWidth / 2 + (rail ? (48 - rail) / 2 : 0);
		y ??= root.clientHeight / 2;
		const old = position.unit;
		zoom = Math.max(1, Math.min(6, zoom + direction));
		resize();
		position.x += Math.round((x - root.clientWidth / 2) * (1 / position.unit - 1 / old));
		position.y += Math.round((y - root.clientHeight / 2) * (1 / position.unit - 1 / old));
	}
	function cache() {
		const next = nextAge(cacheAge);
		change(setAge(plan, next));
		message = next ? 'Each renderer keeps a copy for ' + next / 1000 + ' s' : 'Print RAM removed';
	}
	function openTemplate() {
		if (!measured || (trip && !read) || editing || !art) return;
		playing = false;
		beforeEdit = { x: position.x, y: position.y, zoom, w: root.clientWidth, h: root.clientHeight, selected };
		const routes = readProgram(plan);
		const program = read?.role ?? service;
		const route = routes[program];
		// Opening from a trace should add a reader just like the bench.
		// Replacing the only route requires selecting its occupied socket.
		const table = read?.source ?? current?.fetchSource;
		const bay = !route.fallback || !table || table === route.fallback ? 'fallback' : 'first';
		editing = { service: program, bay, routes };
		choose('look');
		selected = beforeEdit.selected;
		home();
	}
	function closeTemplate(apply = false) {
		if (!editing || !beforeEdit) return;
		const draft = editing;
		editing = undefined;
		const next = deploy(plan, draft.routes);
		if (apply && next[database] !== plan[database]) {
			// Keep the original exit time and camera. The fresh measurement
			// resolves this dispatch again, even if another Pod answers.
			const replay = trip?.ordinal;
			change(next, true, replay);
			if (replay === undefined) message = 'Deployed · Existing and new Pods share the template';
		}
		if (beforeEdit.w === root.clientWidth && beforeEdit.h === root.clientHeight) {
			zoom = beforeEdit.zoom;
			resize();
			position.x = beforeEdit.x;
			position.y = beforeEdit.y;
		} else home();
		selected = beforeEdit.selected;
		beforeEdit = undefined;
	}
	function home() {
		const w = root.clientWidth,
			h = root.clientHeight,
			dpr = devicePixelRatio;
		if (editing) {
			const vertical = h > w;
			const short = h <= 510;
			// Frame the actual table, fiber, first host row and the four-tile
			// blueprint together. Keep a clear lane for the binding labels.
			const width = vertical ? 480 : 624,
				height = vertical ? 505 : 352;
			const top = short ? 50 : 75,
				bottom = short ? 54 : 91;
			zoom = Math.max(
				1,
				Math.min(6, Math.floor(Math.min((w - 12) / width, (h - top - bottom) / height, 2.5) * dpr)),
			);
			resize();
			position.x = vertical ? -257 : -413;
			position.y = (vertical ? 248 : 194) + Math.round(((top - bottom) * 0.5) / position.unit);
			// One physical pixel is the minimum. Keep both read sockets
			// reachable if the rest of the berth has to leave the frame.
			if (vertical) {
				position.x = Math.max(position.x, Math.ceil((105 - w / 2) / position.unit - seat.x));
				position.y = Math.max(position.y, Math.ceil((123 - h / 2) / position.unit + 84 - seat.y));
			} else {
				position.x = Math.min(position.x, Math.floor((w / 2 - 103) / position.unit - seat.x));
				position.y = Math.min(position.y, Math.floor((h / 2 - 78) / position.unit - seat.y));
			}
			return;
		}
		rail = h <= 520 && w >= 460 ? Math.min(350, Math.max(310, Math.round(w * 0.4))) : 0;
		pocket = !rail && w <= 650 && h <= 700;
		if (!rail && !pocket) brief = false;
		let left = Infinity,
			right = -Infinity,
			top = Infinity,
			bottom = -Infinity;
		for (let id = 0; id < plan.length; id++) {
			if (!plan[id] || (contact && contact[id] === Infinity && id !== database && id !== replica)) continue;
			const { x, y } = centres[id];
			const vault = id === database || id === replica;
			left = Math.min(left, x - (vault ? 76 : 54));
			right = Math.max(right, id === source ? craneBounds.right : x + (vault ? 74 : 54));
			top = Math.min(top, id === source ? craneBounds.top : y - (vault ? 113 : 66));
			bottom = Math.max(bottom, y + (vault ? 42 : 33));
		}
		const compact = network.hosts.length < 10 && left >= -10 && bottom < 48;
		if (compact && !rail && !trip) {
			zoom = Math.max(
				1,
				Math.min(5, Math.floor(Math.min(2, w / 480, (h - (w <= 650 ? 364 : 125)) / 384) * dpr)),
			);
			resize();
			position.x = -261;
			position.y = w <= 650 && h > 610 ? 190 : 157;
			return;
		}
		// A horizontal phone can use the full height of the display. Group
		// playback on one side and leave the middle free for the whole route.
		if (rail) {
			const scale = Math.min(2.5, (w - rail - 86) / (right - left), (h - 26) / (bottom - top));
			zoom = Math.max(1, Math.min(6, Math.floor(scale * dpr)));
			resize();
			position.x = Math.round((60 - rail - 12) / 2 / position.unit - (left + right) / 2);
			position.y = -Math.round((top + bottom) / 2);
			return;
		}
		// A wide view leaves a clear lane between the upper instruments.
		// Fit the route there without shrinking the host on a RAM hit.
		const skyline = w <= 650 ? (trip ? 170 : 228) : trip ? (w >= 1180 ? 14 : 110) : 48;
		const dock = trip ? (w <= 650 ? 220 : 180) : w <= 850 ? 232 : 187;
		const scale = Math.min(
			trip ? 2.5 : 2,
			(w - (trip && w > 650 ? 155 : 40)) / (right - left),
			(h - dock - skyline) / (bottom - top),
		);
		zoom = Math.max(1, Math.min(6, Math.floor(scale * dpr)));
		resize();
		position.x = -Math.round((left + right) / 2);
		position.y = Math.round((skyline - dock) / 2 / position.unit - (top + bottom) / 2);
		if (w > 880 && zoom === 1)
			position.y = Math.max(position.y, Math.ceil(10 / position.unit - size.h / 2 - top));
	}
	function clear() {
		const next = emptyDeck();
		change(next);
		home();
		choose('cable');
	}
	function pan(x: number, y: number) {
		position.x = Math.round(Math.max(-3900, Math.min(3900, x)));
		position.y = Math.round(Math.max(-2700, Math.min(2700, y)));
	}
	function point(e: PointerEvent) {
		return aim(
			e.clientX / position.unit - Math.round(size.w / 2) - position.x,
			e.clientY / position.unit - Math.round(size.h / 2) - position.y,
			network,
			tool === 'look' || tool === 'remove' || tool === 'fiber',
		);
	}
	function press(e: PointerEvent) {
		if (editing || drag || !e.isPrimary) return;
		canvas.setPointerCapture(e.pointerId);
		message = '';
		hover = point(e);
		const move = tool === 'look' || e.button !== 0 || hover < 0;
		if (!move) playing = false;
		drag = {
			pointer: e.pointerId,
			x: e.clientX,
			y: e.clientY,
			ox: position.x,
			oy: position.y,
			from: hover,
			pan: move,
			moved: false,
		};
	}
	function move(e: PointerEvent) {
		if (editing) return;
		if (!drag) {
			hover = point(e);
			if (patchStart < 0 && message && e.pointerType === 'mouse' && plan[hover]) message = '';
			return;
		}
		if (drag.pointer !== e.pointerId) return;
		const dx = e.clientX - drag.x,
			dy = e.clientY - drag.y;
		if (Math.hypot(dx, dy) > 4) drag.moved = true;
		if (drag.pan) pan(drag.ox + dx / position.unit, drag.oy + dy / position.unit);
		else hover = point(e);
	}
	function release(e: PointerEvent) {
		if (!drag || drag.pointer !== e.pointerId) return;
		move(e);
		if (drag.pan) {
			if (!drag.moved) {
				if (read && drag.from === Number(read.host)) openTemplate();
				else {
					selected = selected === drag.from ? -1 : drag.from;
					message = '';
				}
			}
		} else if (tool === 'fiber' && !ghost) {
			if (hover === patchStart) {
				patchStart = selected = -1;
				message = '';
			} else if (plan[hover] === panel || (plan[hover] > cable && hover !== database && hover !== replica)) {
				patchStart = selected = hover;
				message = plan[hover] === panel ? 'Select a server' : 'Select a Fabric panel';
			} else message = 'Fiber runs between a server and a panel';
		} else if (ghost) commit(ghost);
		drag = undefined;
		hover = -1;
	}
	function keyboard(e: KeyboardEvent) {
		if (e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement) return;
		const k = e.key.toLowerCase();
		if (editing) {
			if (k === 'escape') closeTemplate();
			return;
		}
		if (k === 'p' && (!trip || read)) {
			openTemplate();
			return;
		}
		if (k === ' ' && !(e.target instanceof HTMLButtonElement)) {
			e.preventDefault();
			toggle();
		}
		if (k === 'escape' && brief) {
			brief = false;
			return;
		}
		if (k === 'escape' && trip) {
			closeTrip();
			return;
		}
		if (trip && !['f', '+', '=', '-', 'w', 'a', 's', 'd'].includes(k)) return;
		if (k === 'escape') choose('look');
		if (k === 'z') undo();
		if (k === 'f') home();
		if (k === '+' || k === '=') magnify(1);
		if (k === '-') magnify(-1);
		if (k === 'w' || k === 's') pan(position.x, position.y + (k === 'w' ? 48 : -48));
		if (k === 'a' || k === 'd') pan(position.x + (k === 'a' ? 48 : -48), position.y);
		if (kit[Number(k) - 1]) choose(kit[Number(k) - 1].tool);
	}
	onMount(() => {
		const prefs = matchMedia('(prefers-reduced-motion: reduce)');
		function motion() {
			reduced = prefs.matches;
			if (reduced) playing = false;
		}
		motion();
		prefs.addEventListener('change', motion);
		// Migrate old automatic read routes once, before any standby edits.
		const fitted = fitFoundations(initial);
		plan = deploy(fitted, readProgram(fitted));
		if (fitted !== initial) message = 'Upgraded wiring · Inspect panels and fibers';
		home();
		now = 0;
		measure();
		loadArt()
			.then((value) => (art = value))
			.catch(() => (message = 'Artwork unavailable. Reload to retry.'));
		let w = root.clientWidth,
			h = root.clientHeight;
		const observer = new ResizeObserver(() => {
			if (w !== root.clientWidth || h !== root.clientHeight) {
				w = root.clientWidth;
				h = root.clientHeight;
				home();
			} else resize();
		});
		observer.observe(root);
		const clock = new AnimationFrames();
		let handle = 0;
		function animate(at: number) {
			if (clock.sample(at) !== undefined && playing && !drag) {
				now = Math.min(
					end,
					now + Math.min(100, clock.elapsedMs) * (trip ? webTiming.pace / 2 : slow ? webTiming.pace : 1),
				);
				if (now >= end) playing = false;
			}
			handle = requestAnimationFrame(animate);
		}
		handle = requestAnimationFrame(animate);
		return () => {
			cancelAnimationFrame(handle);
			worker?.terminate();
			observer.disconnect();
			prefs.removeEventListener('change', motion);
		};
	});
	$effect(() => {
		const ctx = canvas.getContext('2d');
		if (!ctx || !art || !platformArt || !size.w) return;
		draw(ctx, {
			network,
			art,
			base: platformArt,
			loads,
			position,
			cursor: focus,
			selected,
			editor: editing && { draft: editing, seat, read: inspection, live, host: selected },
			time: now,
			reduced,
			ghost,
			contact: editing ? undefined : contact,
			trip: editing ? undefined : trip,
			owner: editing ? undefined : owner,
			slow: slow || !!trip,
		});
	});
</script>

<svelte:head><title>{chapter} · {job.name} · Scale Me to the Moon</title></svelte:head>
<svelte:window onkeydown={keyboard} />
<main
	class="shipyard"
	class:tracking={!!trip}
	class:side={!!rail}
	class:pocket
	style:--rail-width={rail + 'px'}
	class:briefing={brief && !trip}
	bind:this={root}
	use:pixelDensity
>
	<canvas
		bind:this={canvas}
		width={size.w}
		height={size.h}
		style:width={size.w * position.unit + 'px'}
		style:height={size.h * position.unit + 'px'}
		class:build={tool !== 'look'}
		aria-label={chapter + ' · fiber, Node.js servers, render workers and PostgreSQL'}
		onpointerdown={press}
		onpointermove={move}
		onpointerup={release}
		onpointerleave={() => {
			if (!drag) hover = -1;
		}}
		onpointercancel={() => {
			drag = undefined;
			hover = -1;
		}}
		oncontextmenu={(e) => e.preventDefault()}
		onwheel={(e) => {
			e.preventDefault();
			if (!editing) magnify(e.deltaY > 0 ? -1 : 1, e.clientX, e.clientY);
		}}
	></canvas>
	{#each plate as mark}
		{@const x = (Math.round(size.w / 2) + position.x + centres[mark.id].x + mark.dx) * position.unit}
		{@const y = (Math.round(size.h / 2) + position.y + centres[mark.id].y + mark.dy) * position.unit}
		{@const revision =
			mark.id === replica ? frame?.replicaRevision : mark.id === database ? frame?.revision : undefined}
		{#if x > (mark.left ? 85 : 0) && x < size.w * position.unit - (mark.left ? 0 : 74)}
			{@const state = availability(mark.id)}
			<div class="plate" class:left={mark.left} style:left={x + 'px'} style:top={y + 'px'}>
				{state ? (mark.id === database ? 'A' : 'B') : mark.name}{#if state}<strong class="bad">
						· {state}</strong
					>{:else if revision}<strong> v{revision}</strong>{/if}
			</div>
		{/if}
	{/each}
	{#if editing && measured}
		<PodTemplate
			bind:draft={editing}
			read={inspection}
			{live}
			ordinal={trip?.ordinal}
			{availability}
			{seat}
			{position}
			{size}
			{network}
			{now}
			line={measured}
			close={closeTemplate}
		/>
	{:else}
		<header class="desktop-panel" class:besideMission>
			{#if missionHidden}
				<button class="mission-reopen desktop-panel" title="Show the mission" onclick={() => (missionHidden = false)}
					><PixelIcon name="Crosshair" />{goal}/{total} · {job.name}</button
				>
			{:else}
			<div class="mission window desktop-frame" {@attach dragWindow({ key: 'shipyard-mission' })}>
				<div class="row title-bar game-titlebar">
					<button aria-label="Previous goal" disabled={!onprevious} onclick={onprevious}
						><PixelIcon name="ChevronLeft" /></button
					>
					<button aria-label="Scenarios" title="Scenarios" onclick={onscenarios}
						><PixelIcon name="Scenarios" /></button
					>
					<h1 class="title-bar-text">
						{#if (rail || pocket) && !trip}
							<button aria-expanded={brief} title="Mission brief and saves" onclick={() => (brief = !brief)}
								>{goal}/{total} · {job.name} {brief ? '−' : '+'}</button
							>
						{:else}{goal}/{total} · {job.name}{/if}
					</h1>
					<button aria-label="Next goal" disabled={!onnext} onclick={onnext}
						><PixelIcon name="ChevronRight" /></button
					>
					<button class="window-close" aria-label="Hide mission" title="Hide mission" onclick={() => { brief = false; missionHidden = true; }}
						><PixelIcon name="X" size={14} /></button
					>
				</div>
				{#if trip}
					{@const want = trip.wanted !== undefined ? job.drawings[trip.wanted] : undefined}
					{@const got =
						now >= trip.end && trip.revision !== undefined ? job.drawings[trip.revision] : undefined}
					<div class="manifest row">
						{#if want}<span><FinIcon load={want} />{trip.mode === 'save' ? 'Save' : 'Wants'} {want} fins</span
							>{/if}
						{#if got}
							<span class:bad={got !== want}
								>{#if trip.mode === 'save'}<FinIcon load="receipt" />Receipt{:else}<FinIcon load={got} />Got {got}
									fins{/if}</span
							>
						{:else}<span>{now >= trip.end ? 'No reply' : 'Waiting…'}</span>{/if}
					</div>
				{:else}
					<p>{job.description}</p>
					<div class="manifest row">
						{#each job.demand.records ?? [] as order, i}
							{@const fins = order.version !== undefined ? job.drawings[order.version] : undefined}
							{@const saved = measured?.saves[i]}
							{#if fins}
								<button
									aria-label={'Trace ' + fins + ' fins save'}
									title={'Follow the save at ' + order.at + ' s'}
									disabled={!measured}
									onclick={() => trace(i)}
								>
									<FinIcon load={fins} />{fins} fins
									{#if saved?.ok && now >= saved.end}<strong>✓</strong
										>{:else if saved && now >= saved.end}<span class="bad">×</span>{:else}<PixelIcon
											name="Play"
										/>{/if}
								</button>
							{/if}
						{/each}
					</div>
				{/if}
			</div>
			{/if}
			<div class="readings console window desktop-frame">
				<b
					>{#if finished}<small class="peak">Peak</small>{/if}{(finished
						? frame?.peak
						: frame?.rate
					)?.toLocaleString('en-US') ?? '—'}/s</b
				>
				<span class:bad={finished && !score?.met}>{score?.score ?? '—'} <small>/ {job.target}%</small></span>
				<span class:bad={frame && frame.bill > job.budget}
					>{frame?.bill.toFixed(2) ?? '—'} <small>/ {job.budget} cr</small></span
				>
				{#if status}<button class="game-key primary default" disabled={status === 'Measuring…'} onclick={() => measure()}>{status}</button>
				{:else if frame}
					<div class="row outcome">
						{#if trip}
							<span>{trip.mode === 'save' ? trip.key + ' · Save' : 'Following #' + trip.ordinal}</span>
							{#if trip.mode === 'save' && plan[replica]}
								{@const copy =
									frame.replicaRevision !== undefined ? job.drawings[frame.replicaRevision] : undefined}
								<span class="standby-part"
									>Standby B {#if copy}<FinIcon load={copy} />{copy}{:else}empty{/if}</span
								>
							{:else}
								<span>{frame.served.toLocaleString('en-US')} returned</span>
							{/if}
						{:else if finished && score?.won}
							{#if frame.stale}
								<button onclick={() => trace('stale')}>{frame.stale} wrong · Trace</button>
							{:else}
								<strong>✓ {frame.served.toLocaleString('en-US')} delivered</strong>
							{/if}
							{#if goal < total}
								<button class="advance game-key primary default" onclick={onnext}>Next goal <PixelIcon name="ArrowRight" /></button>
							{:else}
								<small>{frame.missed} missed</small>
							{/if}
						{:else}
							<span class:bad={frame.missed > 0}
								>{finished ? '× ' : ''}{frame.missed.toLocaleString('en-US')} missed</span
							>
							{#if !playing && traceHost && current?.hasRefusalSample}
								<button onclick={() => trace('refusal')} title="Find the nearest recorded request refused by this Pod"
									>Trace refusal</button>
							{:else if frame.stale}
								<button onclick={() => trace('stale')}>{frame.stale} wrong · Trace</button>
							{:else if darkRead}
								<button onclick={() => trace('miss')}
									>{serviceName[darkRead.role]} → {sourceName(darkRead)} · Trace</button
								>
							{:else if frame.top && frame.top.queue > 1}
								<button onclick={worst} title="Find the deepest queue"
									><PixelIcon name="Crosshair" />{role(plan[Number(frame.top.host)]) === 'api'
										? 'API'
										: role(plan[Number(frame.top.host)]) === 'render'
											? 'Render'
											: 'SQL'} queue peak {frame.top.queue}</button
								>
							{:else if frame.missed}
								<button onclick={() => trace('miss')}
									>{frame.served.toLocaleString('en-US')} returned · Trace miss</button
								>
							{:else if frame.limit}<span
									>{frame.limit === 'api' ? 'API' : frame.limit === 'db' ? 'Postgres' : 'Render'} stalled</span
								>
							{:else}<small>{frame.served.toLocaleString('en-US')} returned</small>{/if}
						{/if}
					</div>
				{/if}
			</div>
		</header>
		<aside class="desktop-panel window desktop-frame" style:--tools={footerHeight + 'px'}>
			<button
				title="Clear deck · undo to restore"
				aria-label="Clear deck"
				disabled={!!trip || !plan.some((n, i) => n && i !== source && i !== database)}
				onclick={clear}><PixelIcon name="RotateCcw" /></button
			>
			<button aria-label="Undo" title="Undo last edit (Z)" disabled={!!trip || !history.length}
				onclick={undo}><PixelIcon name="Undo" /></button>
			<button aria-label="Zoom in" onclick={() => magnify(1)} disabled={zoom >= 6}
				><PixelIcon name="Plus" /></button
			>
			<button aria-label="Center deck" onclick={home}><PixelIcon name="Scan" /></button>
			<button aria-label="Zoom out" onclick={() => magnify(-1)} disabled={zoom <= 1}
				><PixelIcon name="Minus" /></button
			>
		</aside>
		<footer class="desktop-panel" data-tool-group bind:offsetHeight={footerHeight} class:tracing={!!trip}>
			{#if trip && measured}
				<TripTicket
					{trip}
					ram={!!read && !!readProgram(plan)[read.role].maxAgeMs}
					line={measured}
					{now}
					onseek={seek}
					onexit={closeTrip}
					onprogram={openTemplate}
				/>
			{:else}
				<div class="note" class:reading={local || clipped} class:clipped class:both={clipped && local}>
					{#if local || clipped}
						<button
							class="inspect-read"
							aria-label="First sample"
							title="Follow this Pod’s first sampled lookup"
							disabled={!current?.hasReadSample}
							onclick={() => trace('first')}>{clipped ? 'First' : 'First sample'}</button
						>
					{:else}
						<button
							aria-pressed={!!plan[replica]}
							onclick={standby}
							title="Replicate committed drawings to a read-only table on feed B"
							>Standby {plan[replica] ? 'B' : '+'}</button
						>
					{/if}
					<button
						class="templateButton"
						aria-label={examining ? serviceName[service] + ' template' : 'Pod template'}
						title="Edit the shared Node.js read program (P)"
						disabled={!measured || !art}
						onclick={openTemplate}
					>
						{examining && rail && (clipped || local)
							? 'Template'
							: examining
								? serviceName[service] + ' template'
								: 'Pod template'}
					</button>
					{#if clipped}
						<button
							class="inspect-read"
							aria-label="Shared read"
							title="Follow a crew that joined an in-flight read on this Pod"
							disabled={!current?.hasSharedSample}
							onclick={() => trace('shared')}>Shared</button
						>
					{/if}
					{#if local}
						<button
							class="inspect-read"
							title="Follow the first recorded local hit on this Pod"
							disabled={!current?.hasHitSample}
							onclick={() => trace('hit')}>RAM hit</button
						>
					{:else if !clipped}
						<button class="cache" onclick={cache} title="How long each renderer keeps its own copy"
							>Print RAM {cacheAge ? cacheAge / 1000 + ' s' : 'off'}</button
						>
					{/if}
					{#if network.detached}<button class="bad" onclick={() => inspect(network.firstDetached)}
							>{network.detached} offline · find</button
						>{/if}
					<span>{sketch || message || (tool !== 'look' ? toolTip : details || statusTip || toolTip)}</span>
				</div>
				<div class="row toolbox window desktop-frame">
					{#each kit as item, i}
						{@const back = item.tool === 'look' && traceHost}
						{@const name = back ? 'Back to tools' : item.name}
						{@const hint = (back ? name : item.tip) + ' (' + (i + 1) + ')'}
						{#snippet key(id?: string)}
							<button
								aria-pressed={tool === item.tool}
								aria-label={name}
								aria-describedby={id}
								title={id ? undefined : hint}
								onclick={() => choose(item.tool)}
							>
								<PixelIcon name={back && desktopTools.current ? 'ArrowLeft' : item.icon} />
								{#if !desktopTools.current || back || item.tool === 'bank' || item.tool === 'api' || item.tool === 'render' || item.tool === 'fiber' || item.tool === 'panel' || item.tool === 'cable'}
									{back ? 'Back' : item.name}
								{/if}
							</button>
						{/snippet}
						{#if desktopTools.current}
							<HelpTip text={back ? hint : name + ' · ' + hint} target={key} />
						{:else}
							{@render key()}
						{/if}
					{/each}

				</div>
				<div class="row install window desktop-frame">
					<span><b>{network.apis}</b> API · <b>{network.renders}</b> render</span>
					<button
						onclick={() => {
							hire = (hire + 1) % rentals.length;
							message = rentals[hire].tip;
						}}
						title={lease.tip}>{lease.name} ↻</button
					>
					{#each feeds as feed}
						<button
							class="stamp"
							title={'Add a bank to power feed ' + feed}
							aria-label={'Add bank ' + feed}
							onpointerenter={() => (suggestion = feed)}
							onpointerleave={() => (suggestion = undefined)}
							disabled={!banks[feed]}
							onclick={() => stamp(feed)}>+ {feed}</button
						>
					{/each}
				</div>
			{/if}
			<div class="row transport window desktop-frame">
				<button
					disabled={!measured}
					aria-label={playing ? 'Pause' : now >= end ? 'Replay' : 'Play'}
					onclick={toggle}><PixelIcon name={playing ? 'Pause' : now >= end ? 'Replay' : 'Play'} /></button
				>
				{#if !trip}
					<button
						disabled={!measured || (examining && readyAt === undefined && current?.pod === undefined)}
						aria-label={readyAt !== undefined
							? 'Next Pod'
							: traceHost
								? 'Trace host'
								: frame?.missed
									? 'Trace missed request'
									: 'Trace'}
						onclick={() =>
							readyAt !== undefined ? seek(readyAt) : trace(!traceHost && frame?.missed ? 'miss' : 'near')}
						title={readyAt !== undefined
							? 'Jump to the next ready Pod on this host'
							: traceHost
								? 'Follow a crew through the selected host'
								: 'Follow one crew request'}
						>{readyAt !== undefined
							? 'Next Pod'
							: traceHost
								? 'Trace host'
								: frame?.missed
									? 'Trace miss'
									: 'Trace'}</button
					>
					<button
						disabled={!measured}
						class="pace"
						title="Slow down to follow individual requests"
						aria-pressed={slow}
						onclick={() => {
							slow = !slow;
							if (slow && (!now || finished)) seek((job.demand.requests?.[0].at ?? 0) * 1000 + 50);
						}}>{slow ? '1/64×' : '1×'}</button
					>
				{/if}
				<input
					type="range"
					aria-label="Replay time"
					min={trip?.at ?? 0}
					max={end}
					step={trip ? 'any' : '1'}
					value={now}
					oninput={(e) => scrub(e.currentTarget.valueAsNumber)}
				/>

				{#if lastRequest && !trip}
					<button
						class="again"
						disabled={!measured}
						onclick={() => trace('same')}
						aria-label={'#' + lastRequest}
						title="Follow the same crew after an edit"
					>
						<time>{clockText}</time><span>#{lastRequest}</span>
					</button>
				{:else}<time>{clockText}</time>{/if}
				<button
					disabled={!measured}
					class="finish"
					aria-label={trip ? (jump > trip.end ? 'End copy' : 'End request') : 'Finish'}
					title={trip ? (jump > trip.end ? 'Follow the copy' : 'Jump to the customer outcome') : 'Finish'}
					onclick={() => seek(jump)}><PixelIcon name="StepForward" /></button
				>
			</div>
		</footer>
	{/if}
</main>
