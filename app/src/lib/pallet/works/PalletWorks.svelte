<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { PlacementPreview } from './platform-floor';
	import ModuleDeck from './ModuleDeck.svelte';
	import { isDispatch, routePin, platformsFor, platformMount, readFilter } from './platform';
	import FloorControls from './FloorControls.svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import { mountShellLoop } from '$lib/ui/GameShell.svelte';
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
		syllabus,
		urlFor,
		type Shift,
	} from '$lib/pallet/works/catalog';
	import {
		Playback,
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
	import type { Receipt } from '$lib/pallet/works/types';
	import { names } from '$lib/pallet/works/packages';
	import parts from '$lib/pallet/works/switchbank.json';
	import { record, resume } from './progress';

	let { campaign }: { campaign?: readonly Shift[] } = $props();
	const boards = $derived(
		campaign?.flatMap((s) => {
			const extra = extras.get(s);
			return extra ? [s, extra] : [s];
		}) ?? [],
	);
	let stored = $state(false);
	let memory = new Map<string, readonly number[]>();
	const clock = new PaceClock();
	let field = $state<HTMLDivElement>()!;
	let canvas: HTMLCanvasElement;
	let caseView = $state<HTMLCanvasElement>();
	let magnify = $state(false);
	let saved = $state(false);
	let sheet = $state(0);
	let inside = $state(false);
	let carry = $state('');
	let unit = $state(1);
	let split = $state(false);
	const width = $derived(alignedSpan(split ? 160 : 316, unit)),
		height = $derived(alignedSpan(split ? 208 : 104, unit));
	function camera() {
		if (!field) return;
		const dpr = devicePixelRatio || 1;
		split = magnify && field.clientWidth < 740;
		const span = split ? 160 : 316;
		const max = magnify
			? Math.min(3.6, (innerHeight * 0.61) / (split ? 208 : 104))
			: field.clientWidth < 740
				? 1.4
				: (field.clientWidth * 0.44) / 320;
		let pixels = Math.max(1, Math.floor(Math.min((field.clientWidth - 1) / span, max) * dpr));
		while (pixels > 1 && (alignedSpan(span, pixels / dpr) * pixels) / dpr > field.clientWidth) pixels--;
		unit = pixels / dpr;
	}
	function zoomPacket() {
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
	function receipts() {
		if (running) seek(clock.playhead);
		panel = 'receipts';
		if (campaign)
			void tick().then(() => document.querySelector('.entry.chosen')?.scrollIntoView({ block: 'center' }));
	}
	function dismiss() {
		panel = undefined;
	}
	let bench = $state<HTMLElement>();
	// The playback bar wraps on narrow phones and when a prior build is available.
	let transportHeight = $state(0);
	let platform = $state<HTMLDivElement>();
	let floor = $state(geometry(1024, 800, 1, 3));
	let art = $state.raw<Awaited<ReturnType<typeof worksArt>>>();
	let render = $state.raw<ReturnType<typeof printFloor>>();
	let play = $state.raw(new Playback(playable[0], playable[0].card.start));
	let shift = $derived(play.shift),
		card = $derived(shift.card),
		receipt = $derived(play.receipt);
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
	const readFloor = $derived(hosts.find((h) => h.bays[0].module.input === 'read-cpu'));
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
		void time;
		return play.modules;
	});
	const direct = $derived(!!campaign && !!card.controls && !details);
	const armed = $derived(card.sockets[linkSlot]);
	const ports = $derived(
		play.pinsByPad.map((indices) => {
			const primary = indices.filter((j) => card.sockets[j].jack !== undefined || card.sockets[j].faces);
			if (primary.length) return primary;
			const dials = indices.filter((j) => card.sockets[j].dial && !card.sockets[j].module);
			return dials.length === 1 ? dials : [];
		}),
	);

	let selected = $state(-1),
		slot = $state(-1),
		hover = $state(-1),
		hint = $state(''),
		reduced = $state(false);
	let search = $state(''),
		rank = $state('New Grad');
	let history: Playback[] = [];
	let undoCount = $state(0);
	let previous = $state.raw<Receipt>();
	let benchmark = $state.raw<Receipt>();
	let completed = $state<string[]>([]);
	let opened = $state(false);
	const base = $derived(shift.bonus ? shifts.find((s) => extras.get(s) === shift)! : shift);
	const extra = $derived(extras.get(base));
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
		next && next.rank !== shift.rank && campaign ? next.rank : next?.card.id === card.id ? 'goal' : 'chapter',
	);
	const nextExtra = $derived.by(() => {
		if (!shift.bonus || next?.card.id !== card.id) return;
		const linked = extras.get(next);
		if (linked?.card.sockets === card.sockets) return linked;
	});
	const end = $derived(time >= receipt.duration);
	const stamp = $derived(receipt.marks[at]);
	const socket = $derived(card.sockets[slot]);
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
	const showingResult = $derived(end && !stepped && play.resultBox >= 0);
	const selectedMark = $derived(showingResult ? play.resultBox : at);
	const pickedOrder = $derived(!running && stamp?.order && stamp.at === time);
	const pending = $derived(time < receipt.duration && !pickedOrder ? play.pendingOrder : undefined);
	const displayed = $derived.by(() => {
		if (pending) return;
		if (showingResult) return play.resultBox;
		if (pickedOrder) return at;
		return replies.findLast((i) => i <= at);
	});
	const delivery = $derived(displayed === undefined ? undefined : receipt.marks[displayed]);
	const showingOrder = $derived(!delivery || saved);
	const input = $derived(inside ? delivery?.input : undefined);
	const request = $derived(showingOrder ? (pending ?? delivery ?? play.preview)?.request : undefined);
	const order = $derived(input?.order ?? request?.order ?? (delivery ?? play.preview)?.order);
	const pageCount = $derived(Math.max(1, Math.ceil((order?.wells.length ?? 0) / 6)));
	const orderPage = $derived(Math.min(pageCount - 1, sheet));
	const lookupStamps = $derived(
		delivery?.stage === 'Incoming' &&
			delivery.request?.operation === 'Read' &&
			delivery.order === delivery.request.order &&
			!!delivery.order.actual.length,
	);
	const items = $derived(
		order?.wells
			.slice(orderPage * 6, orderPage * 6 + 6)
			.flatMap((w) => {
				const p = showingOrder ? w.wanted : w.actual;
				if ((pending ?? delivery ?? play.preview)?.contents === 'receipts') {
					if (!p) return w.wanted ? ['Empty'] : [];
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
						(p.revision === 1 && (input || request || lookupStamps) ? '' : ' v' + p.revision) +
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
	const editing = $derived(!!stamp?.models?.edit);
	const viewingRows = $derived(card.cargo === 'models' && (editing || saved || !delivery));
	const editSteps = $derived(receipt.marks.flatMap((m, i) => (m.models?.edit ? [i] : [])));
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
			: editing
				? stamp?.text
				: viewingRows
					? (delivery?.models ?? play.preview?.models)?.description
					: saved && delivery?.stored
						? delivery.stored.text
						: request
							? request.operation + ' · ' + request.object + ' ' + request.address
							: saved && delivery?.order
								? 'Requested parts'
								: lookupStamps && !input
									? 'Lookup stamps · ' + delivery?.text
									: (input?.text ?? delivery?.text),
	);
	const earlier = $derived(replies.findLast((i) => (pending ? i <= at : i < (displayed ?? -1))));
	const later = $derived(replies.find((i) => i > selectedMark));
	const incident = $derived(receipt.marks[play.problem]);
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
	const result = $derived(end || (benchmark === receipt && !!fault && at === play.problem));
	const faultPad = $derived.by(() => {
		if (!fault) return;
		if (fault.routeFault) return fault.routeFault.pad;
		const serving = play.moduleTrace?.worker(fault);
		return (
			play.moduleTrace?.rejectedAt(fault) ?? (serving === undefined ? fault.pad : card.sockets[serving].pad)
		);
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
				return shift.bonus && modules && lab?.card.sockets === card.sockets ? lab : g;
			}),
	);
	const inspecting = $derived(!running && !!stamp?.slip && !end);
	let brief = $state<HTMLElement>();
	const menuShifts = $derived(campaign ?? (rank.endsWith(' kits') ? kitShifts : playable));
	const menu = $derived(
		campaign
			? campaign
					.filter((s) => s.card.goal === 1)
					.map((s) => ({ id: s.card.id, tier: s.rank, title: s.chapter }))
			: syllabus,
	);
	const groups = $derived(
		menu.filter(
			(c) =>
				c.tier === rank.replace(' kits', '') &&
				(!search ||
					[c.title, c.id, ...menuShifts.filter((g) => g.card.id === c.id).map((g) => g.card.title)]
						.join(' ')
						.toLowerCase()
						.includes(search.toLowerCase())),
		),
	);
	function resize() {
		if (!field) return;
		camera();
		// Leave the module rack within reach. Trim empty deck before shrinking the sprites.
		const room =
			modules && !magnify && field.clientWidth >= 816
				? innerHeight -
					Math.max(124, height * unit) -
					(transportHeight || 46) -
					(platform?.querySelector<HTMLElement>('[data-stock]')?.offsetHeight || 85) -
					16
				: undefined;
		floor = geometry(
			field.clientWidth,
			innerHeight,
			devicePixelRatio || 1,
			card.pads.length,
			card.pads[0].kind === 'client' && card.cargo !== 'order',
			!!campaign,
			!!campaign && !!card.controls,
			room,
			stampFloor ? 'stamps' : hosts.length > 0,
			hosts.filter((h) => h.scale >= 0 && play.pins[h.scale]).map((h) => h.pad),
		);
		if (!magnify && ((stampFloor && floor.b.compact) || readFloor)) unit = floor.unit;
	}
	function saveBuild() {
		if (!campaign) return;
		memory.set(shift.key, play.pins);
		try {
			completed = record(localStorage, shift, play.pins, completed, boards);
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
		at = index ?? play.at(time);
		clock.reset(time);
		play.seek(time, at);
		render?.(time, reduced);
		if (end) benchmark = receipt;
		if (end && play.passed && !completed.includes(shift.key)) {
			completed = [...completed, shift.key];
			saveBuild();
		}
	}
	function finish() {
		seek(receipt.duration);
		// The playbar stays on screen while editing the last machine on a phone.
		// Only reveal the verdict if it scrolled away. Keep manual scrubbing in place.
		if (campaign && !magnify)
			void tick().then(() => {
				const ticket = brief?.querySelector('.order');
				if (ticket && ticket.getBoundingClientRect().top < 0) ticket.scrollIntoView({ block: 'start' });
			});
	}
	function install(p: Playback, t = 0) {
		const heightsChanged = p.shift.card.sockets.some((s, i) => s.floorScale && p.pins[i] !== play.pins[i]);
		stepped = false;
		play = p;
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
		saveBuild();
	}
	function open(s: Shift, advancing = false) {
		dismiss();
		info = false;
		linkSlot = -1;
		magnify = false;
		memory.set(shift.key, play.pins);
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
		install(new Playback(s, remembered ?? carried ?? (useCurrent ? play.pins : s.card.start)));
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
			campaign ? '/campaign' + urlFor(s).replace('&mode=kits', '') : '/preview/pallet-works' + urlFor(s),
			page.state,
		);
		if (s.level || cronLab.includes(s)) window.scrollTo(0, 0);
	}
	function restart(pins: readonly number[] = card.start) {
		history.push(play);
		if (history.length > 32) history.shift();
		undoCount = history.length;
		previous = benchmark;
		install(new Playback(shift, pins));
		selected = slot = -1;
	}
	function place(index: number, value: number) {
		if (running) seek(clock.playhead);
		selected = card.sockets[index].pad;
		slot = index;
		fit(value);
		selected = slot = linkSlot = -1;
	}
	function connect(index: number) {
		if (running) seek(clock.playhead);
		selected = slot = -1;
		hint = '';
		linkSlot = linkSlot === index ? -1 : index;
	}
	function focus(i: number) {
		if (toggleRoute(i)) return;
		if (armed) {
			if (armed.jack === i) {
				place(linkSlot, play.pins[linkSlot] ? 0 : 1);
				return;
			}
			linkSlot = -1;
		}
		if (running) seek(clock.playhead);
		hint = '';
		if (platform && !details && play.pinsByPad[i].some((j) => card.sockets[j].module)) {
			selected = slot = -1;
			platform.querySelector('[data-module-pad="' + i + '"]')?.scrollIntoView({ block: 'nearest' });
			platform
				.querySelector<HTMLButtonElement>('[data-module-pad="' + i + '"]')
				?.focus({ preventScroll: true });
			return;
		}
		if (selected === i) {
			selected = slot = -1;
			return;
		}
		selected = i;
		slot = play.pinsByPad[i][0] ?? -1;
	}
	function fit(i: number) {
		if (slot < 0 || i === play.pins[slot] || i < 0 || i >= socket.options.length) return;
		const pins = [...play.pins];
		pins[slot] = i;
		rebuild(pins);
	}
	// A move between bays is one edit, including when the CPUs trade places.
	function rebuild(pins: readonly number[]) {
		if (running) seek(clock.playhead);
		const fresh = new Playback(shift, pins);
		history.push(play);
		if (history.length > 32) history.shift();
		undoCount = history.length;
		previous = benchmark;
		install(fresh, end ? 0 : time);
	}
	function undo() {
		const last = history.pop();
		if (!last) return;
		undoCount = history.length;
		previous = benchmark;
		install(last, end ? 0 : time);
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
		linkSlot = -1;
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
	function wireSlot(a: number, b: number) {
		return card.sockets.findIndex((s) => (s.pad === a && s.jack === b) || (s.pad === b && s.jack === a));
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
			const j = wireSlot(Number(cable), i);
			source = -1;
			if (j === -1) {
				hint = 'These machines have no matching sockets.';
				return;
			}
			slot = j;
			selected = card.sockets[j].pad;
			fit(play.pins[j] ? 0 : 1);
			selected = slot = -1;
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
		const draw = printFloor(canvas, floor.b, floor.positions, a, p);
		render = (now, still) => {
			draw(now, still, preview);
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
			play.seek(time, at);
			render?.(time, reduced);
		}
	});
	$effect(() => {
		if (bench && selected >= 0 && !running) {
			void slot;
			void transportHeight;
			bench.scrollIntoView({ block: above ? 'start' : 'nearest' });
		}
	});
	onMount(() => {
		const query = new URLSearchParams(location.search);
		const id = query.get('chapter'),
			goal = Number(query.get('goal')) || 1;
		const course = campaign ?? (query.get('mode') === 'kits' ? kitShifts : playable);
		let recent: Shift | undefined;
		if (campaign) {
			try {
				const data = resume(localStorage, boards);
				completed = data.completed;
				memory = data.builds;
				if (!id) recent = boards.find((s) => s.key === data.last);
			} catch {
				// A private window can still play the entire course.
			}
		}
		const first =
			course.find((s) => s.card.id === id && s.card.goal === goal) ??
			course.find((s) => s.card.id === id) ??
			course[0];
		const initial = recent ?? (query.get('extra') === '1' ? (extras.get(first) ?? first) : first);
		install(new Playback(initial, memory.get(initial.key) ?? initial.card.start));
		rank = initial.rank;
		opened = true;
		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		const change = () => (reduced = motion.matches);
		change();
		motion.addEventListener('change', change);
		const obs = new ResizeObserver(resize);
		obs.observe(field);
		let dx = 0,
			dy = 0;
		function align() {
			const r = canvas.getBoundingClientRect();
			const step = alignedSpan(1, devicePixelRatio || 1);
			const snap = (n: number) => Math.round(n / step) * step - n;
			dx = snap(r.left + scrollX - dx);
			dy = snap(r.top + scrollY - dy);
			const stage = field.parentElement!;
			stage.style.left = dx + 'px';
			stage.style.top = dy + 'px';
		}
		const reg = new ResizeObserver(align);
		reg.observe(canvas);
		reg.observe(field.parentElement!);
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
					const n = Math.min(receipt.duration, t);
					play.seek(n);
					render?.(n, reduced);
					if (n === receipt.duration) finish();
					return n;
				},
				changed: () => {
					if (running) {
						time = clock.playhead;
						at = play.at(time);
					}
				},
			},
			clock,
		);
		return () => {
			loop.stop();
			reg.disconnect();
			obs.disconnect();
			window.removeEventListener('resize', resize);
			motion.removeEventListener('change', change);
		};
	});
</script>

<svelte:head><title>{card.title} · {campaign ? 'Scale Me to the Moon' : 'Pallet Works'}</title></svelte:head>
<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && !panel) selected = slot = linkSlot = -1;
		if (campaign && !panel && !e.repeat && e.key === 'Alt') {
			e.preventDefault();
			details = !details;
		}
	}}
/>
{#snippet review()}
	{#if compared.wait >= 0 && (play.passed || check.resource !== 'cpu') && (compared.delta || play.problem < 0 || (incident?.slip?.late && receipt.marks[compared.wait].queue))}
		<div class="row wait">
			<button onclick={() => jump(compared.wait)}>Trace wait</button>{compared.delta ||
				receipt.marks[compared.wait].text}
		</div>
	{/if}
	{#if play.passed}
		<p>{card.lesson}</p>
		{#if play.inspect >= 0}<button onclick={() => jump(play.inspect)}>Inspect return</button>{/if}
		{#if shift.bonus && play.problem >= 0 && !card.cargo}
			<button onclick={() => jump(play.problem)}>Trace late reply</button>
		{/if}
	{/if}
{/snippet}
{#snippet transport()}
	<div class="row">
		<button class="play" disabled={!art} onclick={toggle} aria-label={action} title={action}>
			{#if campaign}<PixelIcon
					name={running ? 'Pause' : end ? 'Replay' : 'Play'}
					size={18}
				/>{:else}{action}{/if}
		</button>
		<button
			disabled={!art}
			title="Finish"
			aria-label="Finish"
			onclick={() => {
				selected = slot = linkSlot = -1;
				finish();
			}}
			>{#if campaign}<PixelIcon name="StepForward" size={18} />{:else}Finish{/if}</button
		>
		<button aria-label="Speed" title="Playback speed" onclick={() => (speed = speed === 4 ? 0.25 : speed * 2)}
			>{speed}×</button
		>
		<button disabled={!undoCount} aria-label="Undo" title="Undo" onclick={undo}>
			{#if campaign}<PixelIcon name="Undo" size={18} />{:else}Undo{/if}
		</button>
		<button onclick={() => restart()} title={reset} aria-label={reset}>
			{#if campaign}<PixelIcon name="RotateCcw" size={18} />{:else}{reset}{/if}
		</button>
		{#if reusable}<button
				title="Try prior build"
				aria-label="Try prior build"
				onclick={() => restart(reusable)}
			>
				{#if campaign}<PixelIcon name="Workflow" size={18} />{:else}Try prior build{/if}
			</button>{/if}
		{#if campaign}
			<button
				aria-label="Show settings"
				aria-pressed={details}
				class:chosen={details}
				title="Show settings (Alt)"
				onclick={() => (details = !details)}><PixelIcon name="Layers3" size={18} /></button
			>
		{/if}
		<output title="Simulated time. The double arrow marks faster playback between detailed passes.">
			{#if running && play.pace.compressed(time)}<span class="catchup" aria-hidden="true">»</span>{/if}
			{timestamp(time)}
		</output>
	</div>
	<input
		aria-label="Replay"
		type="range"
		min="0"
		max={receipt.duration}
		step="any"
		value={time}
		oninput={(e) => seek(e.currentTarget.valueAsNumber)}
	/>
{/snippet}

<main use:pixelDensity class:above class:flight={!!campaign}>
	<div
		class="console"
		class:shortDeck={stampFloor &&
			!magnify &&
			goals.length === 1 &&
			!details &&
			width * unit + 80 <= floor.b.w * floor.unit}
		class:compact={!!campaign && !magnify && !!card.cargo}
	>
		<header>
			<button
				class="pick"
				aria-label="Chapters"
				title="Chapters"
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
				>{#if campaign}<PixelIcon name="BookOpen" size={18} />{:else}▦ Chapters{/if}</button
			>
			<div class="title" title={chapter}>
				{#if !campaign || details}<small>{chapter}</small>{/if}
				<h1>{card.title}</h1>
			</div>
			<nav aria-label="Goals">
				{#each goals as s}
					<button
						class:chosen={s === shift}
						title={s.card.title}
						aria-label={'Goal ' + s.card.goal}
						aria-pressed={s === shift}
						onclick={() => open(s)}>{completed.includes(s.key) ? '✓' : s.card.goal}</button
					>
				{/each}
			</nav>
		</header>
		<div
			class="brief"
			class:watch={!!card.cargo && running}
			class:withCase={!!card.cargo}
			class:pairing
			class:magnify
			bind:this={brief}
		>
			{#if card.cargo}
				<div class="cutaway">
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
					{#if !campaign || magnify}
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
								onclick={() => jump((previousPair ?? earlier)!)}>‹</button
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
														: delivery?.stage
															? delivery.stage + ' · '
															: showingResult
																? play.passed
																	? 'Check at '
																	: delivery?.slip?.late || !delivery?.slip?.complete
																		? 'Miss at '
																		: 'Trace at '
																: end && shift.level
																	? 'Last · '
																	: 'Box · ') + timestamp(request?.at ?? receipt.marks[displayed].at)}
								{magnify ? '−' : '+'}</button
							>
							<button
								disabled={(delivery ? later : (nextPair ?? later)) === undefined}
								aria-label={nextPair !== undefined && !delivery ? 'Next pair' : 'Next box'}
								onclick={() => jump(delivery ? later! : (nextPair ?? later)!)}>›</button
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
					{/if}
				</div>
				<div class="order">
					{#if campaign && !magnify}
						<div class="ticket">
							<button class="target" onclick={targets} aria-label="Targets" title="Targets">
								<PixelIcon name="Crosshair" size={18} />
								{#if result}
									<span class:good={play.passed} class:missed={!play.passed}>
										{play.passed ? '✓' : '×'}
										{outcome(check)}
									</span>
								{:else}
									<span
										>{card.promise ?? goalText(receipt.checks[0])}
										{#if card.controls && receipt.checks[1]}
											· {goalText(receipt.checks[1])}{/if}
									</span>
								{/if}
								{#if receipt.checks.length > 1}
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
						<div class="ticket stamp">
							<button
								aria-label="Previous box"
								disabled={earlier === undefined}
								onclick={() => jump(earlier!)}>‹</button
							>
							<button class="inspect" class:missed={!!fault} onclick={zoomPacket} title="Inspect pallet">
								{#if fault}
									{evidence(fault)}
								{:else if worker !== undefined && delivery}
									{@const cpu = card.sockets[worker]}
									{card.pads[cpu.pad].name}{lowerWorker ? ' · Lower' : ''} · {cpu.title} · {timestamp(
										delivery.at,
									)}
								{:else if delivery?.handoff || (delivery?.stage === 'Ledger' && delivery.op === 'write' && delivery.contents === 'receipts')}
									{delivery.text}
								{:else if delivery}
									{delivery.stage ?? 'Delivery'} · {timestamp(delivery.at)}
								{:else}
									{request ? request.operation + ' · ' + request.object + ' ' + request.address : 'Order'}
								{/if}
								<PixelIcon name="Search" size={16} />
							</button>
							<button aria-label="Next box" disabled={later === undefined} onclick={() => jump(later!)}
								>›</button
							>
							{#if end && !play.passed && play.problem >= 0 && (!stepped || at !== play.problem)}
								<button onclick={() => jump(play.problem)} title="Trace the incident">Trace</button>
							{/if}
							{#if at >= 0}
								<button onclick={receipts} aria-label="Receipts" title="Receipts"
									><PixelIcon name="Receipt" size={18} /></button
								>
							{/if}
						</div>
						{#if armed}
							<small
								>{play.pins[linkSlot] ? 'Disconnect' : 'Connect'}
								{card.pads[armed.pad].name} → {card.pads[armed.jack!].name}</small
							>
						{:else if carry && !time && !running}<small>{carry}</small>
						{:else if details && !running}<small>{card.brief}</small>{/if}
					{:else}
						{#if end}<p>
								<strong>{play.passed ? 'Shipment cleared' : 'Try another arrangement'}</strong> · {goalText(
									check,
								)} · {measure(check)}
								{#if shift.level && play.passed}
									{#each receipt.checks as c}{#if c !== check && !c.max}
											· {c.name} {measure(c)} / {measure(c, c.target)}{/if}{/each}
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
									class:chosen={!showingOrder && !input}
									disabled={!play.boxes.length}
									aria-pressed={!showingOrder && !input}
									onclick={() => {
										if (running) seek(clock.playhead);
										if (!delivery) jump(pending ? receipt.marks.indexOf(pending) : play.boxes[0]);
										inside = false;
										sheet = 0;
										saved = false;
									}}>{delivery?.stage ?? 'Delivery'}</button
								>
								{#if pageCount > 1}
									<button
										onclick={() => {
											if (running) seek(clock.playhead);
											sheet = (orderPage + 1) % pageCount;
										}}>Tray {orderPage + 1} / {pageCount} →</button
									>
								{/if}
								{#if showingResult}<button onclick={() => jump(play.resultBox)}>Trace box</button>{/if}
							</div>
							<small class="contents"
								>{items ||
									(request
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
							<small>Green marks the affected rows. Violet marks index work. Each fiber hop costs 4 ms.</small
							>
						{:else if card.cargo === 'models'}
							<div class="row comparison">
								<button
									class:chosen={viewingRows}
									aria-pressed={viewingRows}
									onclick={() => {
										if (running) seek(clock.playhead);
										saved = true;
									}}>Blueprint rows</button
								>
								<button
									class:chosen={!viewingRows}
									aria-pressed={!viewingRows}
									onclick={() => {
										if (running) seek(clock.playhead);
										if (!delivery) jump(play.boxes[0]);
										saved = false;
									}}>Delivery</button
								>
								<button aria-label="Inspect edit" onclick={() => jump(editSteps[0])}>Trace edit</button>
							</div>
							<small
								>{viewingRows
									? 'Blue lights show rows read. A tag links to the parts table.'
									: 'Each lit well is a matching model. Compare the first and last deliveries.'}</small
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
	</div>
	{#if campaign}
		<div class="transport" bind:offsetHeight={transportHeight}>{@render transport()}</div>
	{/if}
	<div class="stage" style:--art-unit={floor.unit + 'px'}>
		<div class="field" bind:this={field} style:height={floor.b.h * floor.unit + 'px'}>
			<canvas
				bind:this={canvas}
				style:width={floor.b.w * floor.unit + 'px'}
				style:height={floor.b.h * floor.unit + 'px'}
				aria-label="Pallet factory"
			></canvas>
			{#if art && opened}
				{#each floor.positions as p, i}
					{@const pad = card.pads[i]}
					{@const pins = play.pinsByPad[i]}
					{@const fixed = !pins.length}
					{@const receiver = outputs?.indexOf(i) ?? -1}
					{@const connected =
						receiver >= 0 && (play.pins[leadPreview] === 2 || play.pins[leadPreview] === receiver)}
					{@const mountedHost = hosts.some((h) => h.pad === i)}
					{@const inlineJack =
						floor.b.compact &&
						!details &&
						ports[i].length === 1 &&
						hosts.some((h) => h.secondary === ports[i][0])}
					{@const labelY = (p.y + (mountedHost ? platformMount.label : 37)) * floor.unit}
					<button
						class="machine"
						class:mountedHost
						class:miss={faultPad === i}
						class:destination={armed?.jack === i || receiver >= 0}
						class:here={armed?.jack === i ||
							receiver >= 0 ||
							selected === i ||
							hover === i ||
							(source >= 0 && wireSlot(source, i) >= 0)}
						class:active={moduleFrame?.hosts[i]?.working ?? (stamp?.pad === i && time > 0)}
						class:outage={moduleFrame?.hosts[i]?.offline}
						class:fixed
						aria-label={pad.name +
							(receiver >= 0
								? connected
									? ' · Unplug'
									: ' · Connect'
								: fixed
									? ' · Inspect'
									: ' · Fit parts')}
						aria-pressed={selected === i}
						data-pad={i}
						style:left={Math.round(
							Math.max(
								(stampFloor || readFloor) && floor.b.compact ? 56 : 0,
								p.x * floor.unit - (inlineJack ? 21 : 0),
							),
						) + 'px'}
						style:top={Math.round(labelY) + 'px'}
						style:width={(inlineJack
							? 106
							: Math.min(
									Math.max(111, 145 * floor.unit),
									floor.b.compact ? field.clientWidth * 0.43 : field.clientWidth * 0.205,
								)) + 'px'}
						onclick={() => focus(i)}
						draggable={!running &&
							card.sockets.some((s) => s.jack !== undefined && (s.pad === i || s.jack === i))}
						ondragstart={(event) => grab(event, i)}
						ondragend={() => (source = -1)}
						ondragover={(e) => {
							e.preventDefault();
							hover = i;
						}}
						ondragleave={() => (hover = -1)}
						ondrop={(e) => drop(e, i)}
					>
						<span
							>{receiver >= 0
								? connected
									? '− '
									: '+ '
								: faultPad === i
									? '× '
									: fixed || mountedHost || inlineJack
										? ''
										: '+ '}{pad.name}</span
						>
						{#if fixed && receipt.fitted?.[i]?.offline}<small>Offline</small>{/if}
						{#if !fixed && (!campaign || details)}<small>{pins.map(mounted).join(' · ')}</small>{/if}
					</button>
					{#if direct && pins.length}
						<div
							class="mounts"
							style:left={Math.round(p.x * floor.unit) + 'px'}
							style:top={Math.round(labelY) + 26 + 'px'}
						>
							<FloorControls
								reader={readFloor?.pad === i ? readFilter(readFloor, play.pins) : undefined}
								{card}
								slots={pins}
								pins={play.pins}
								{place}
								compact={floor.b.compact || floor.b.w * floor.unit < 960}
							/>
						</div>
					{:else if campaign && !details && ports[i].length}
						<div
							class="mounts"
							style:left={Math.round(p.x * floor.unit + (inlineJack ? 53 : 0)) + 'px'}
							style:top={Math.round(labelY) + (inlineJack ? -5 : 26) + 'px'}
						>
							{#each ports[i] as index}
								{@const port = card.sockets[index]}
								{@const value = play.pins[index]}
								{#if port.jack !== undefined}
									{@const label =
										(value ? 'Disconnect ' : 'Connect ') + pad.name + ' and ' + card.pads[port.jack].name}
									<button
										aria-label={label}
										title={label}
										class:wired={value > 0}
										class:chosen={linkSlot === index}
										aria-pressed={linkSlot === index}
										data-connector={index}
										onclick={() => connect(index)}
									>
										<PixelIcon name="Cable" size={18} />
										{value ? '−' : '+'}
									</button>
								{:else if port.dial}
									<button
										class="nudge"
										data-decrease={index}
										aria-label={'Decrease ' + port.title}
										disabled={!value}
										onclick={() => place(index, value - 1)}>−</button
									>
									<button
										class="reading"
										title={port.title}
										onclick={() => {
											if (running) seek(clock.playhead);
											selected = i;
											slot = index;
											info = true;
										}}>{port.options[value]}</button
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
				{/each}
			{:else}<span class="loading">{hint || 'Fitting machines…'}</span>{/if}
		</div>
		{#if modules}
			<div class="platform" bind:this={platform} style:scroll-margin-top={transportHeight + 'px'}>
				{#if art && opened}
					<ModuleDeck
						{card}
						{hosts}
						{floor}
						bind:leadPreview
						bind:preview
						pins={play.pins}
						{place}
						{rebuild}
						activity={moduleFrame}
						{worker}
						{lowerWorker}
						{cpuLease}
						disabled={details || !!armed || !!panel}
					/>
				{/if}
			</div>
		{/if}
	</div>
	{#if selected >= 0}
		<section class="fitter" bind:this={bench} style:scroll-margin-top={transportHeight + 'px'}>
			<div class="row">
				<strong>{card.pads[selected].name}</strong>
				{#each play.pinsByPad[selected] as j}
					<button class:chosen={slot === j} aria-pressed={slot === j} data-slot={j} onclick={() => (slot = j)}
						>{card.sockets[j].title}</button
					>
				{/each}
				{#if campaign && socket}<button class:chosen={info} aria-pressed={info} onclick={() => (info = !info)}
						>How it works</button
					>{/if}
				<button class="close" aria-label="Close parts" onclick={() => (selected = slot = -1)}>×</button>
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
			{#if socket}
				<div class="rack">
					{#if !campaign || info}
						<p>
							{socket.help}{#if socket.jack !== undefined}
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
							{/each}{/if}
					</div>
				</div>
			{:else}
				{@const link = card.sockets.find((s) => s.jack === selected)}
				{#if receipt.fitted?.[selected]?.offline && link}
					<p>Offline. Connect fiber from {card.pads[link.pad].name} to bring this machine online.</p>
					<button onclick={() => link && focus(link.pad)}>Open {card.pads[link.pad].name}</button>
				{:else}
					<p>
						{play.stations[selected].last?.text ??
							'Fixed equipment. Follow its first receipt or fit parts on a machine marked +.'}
					</p>
					{@const first = receipt.marks.findIndex((m) => m.pad === selected)}
					{#if first !== -1}<button onclick={() => jump(first)}>First receipt</button>{/if}
				{/if}
			{/if}
		</section>
	{/if}
	<section class="controls">
		{#if !campaign}{@render transport()}{/if}
		{#if hint}<p role="alert">{hint}</p>{/if}
		{#if end}
			<div class="result" class:passed={play.passed} aria-live="polite">
				{#if campaign}
					<details>
						<summary>{play.passed ? 'Why it worked' : 'Review run'}</summary>
						{#if receipt.review?.note && (!receipt.review.onlyHere || receipt.review.box === delivery)}
							<p>{receipt.review.note}</p>
						{/if}
						{#if !play.passed && incident && evidence(incident) !== incident.text}<p>{incident.text}</p>{/if}
						<p>{goalText(check)} · {prior ? measure(prior) + ' → ' : ''}{measure(check)}</p>
						{@render review()}
					</details>
				{:else}
					<p>
						<strong>{play.passed ? 'Shipment cleared' : 'Try another arrangement'}</strong>
						{goalText(check)} · {prior ? measure(prior) + ' → ' : ''}{measure(check)}
					</p>
				{/if}
				{#if play.passed && nextExtra && (!campaign || magnify)}
					<button onclick={() => nextExtra && open(nextExtra, true)}
						>Extra shift · {nextExtra.card.title}</button
					>
				{/if}
				{#if play.passed && campaign && !unfinished}
					<strong>Campaign complete · {cleared} / {campaign.length} goals</strong>
					<a href="/">Main menu</a>
				{:else if play.passed && next && (!campaign || magnify)}<button onclick={() => open(next, true)}
						>Next {nextLabel} →</button
					>
				{:else if play.passed && !next && unfinished}
					<button onclick={() => unfinished && open(unfinished, true)}>First unfinished goal →</button>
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
													: 'Trace lookup'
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
					{:else if stamp}<strong>{card.pads[stamp.pad].name} · {timestamp(stamp.at)}</strong> {stamp.text}
					{:else}Tap a + machine, then tap or drag a part to fit it.{#if card.sockets.some((s) => s.jack !== undefined)}
							{' '}Drag between machines to connect or cut fiber.{/if}{/if}
				</p>
				{#if !campaign || magnify}<button onclick={receipts}>Receipts</button>{/if}
			</div>
		{/if}
	</section>
	<footer>
		{#if campaign}
			<a href="/">Main menu</a>
			{#if shift.bonus}<button onclick={() => open(base)}>Original load</button>{/if}
			{#if magnify && !details && at >= 0}<button onclick={receipts}>Receipts</button>{/if}
			<span title={stored ? 'Saved on this device' : 'This tab only'}
				>{cleared} / {campaign.length} goals{#if !stored}
					· This tab only{/if}</span
			>
		{:else}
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
		{/if}
	</footer>
	<GameWindow
		title="Chapters"
		icon="BookOpen"
		open={panel === 'chapters'}
		{dismiss}
		closeLabel="Close chapters"
	>
		{#if panel === 'chapters'}
			{#if campaign}
				<p>
					{cleared} / {campaign.length} goals cleared · {stored ? 'Saved on this device' : 'This tab only'}
				</p>
				<div class="row">
					<a href="/">Main menu</a>
					{#if cpuLab}<button onclick={() => cpuLab && open(cpuLab)}>Node.js CPU lab</button>{/if}
					{#if unfinished}<button onclick={() => unfinished && open(unfinished, true)}
							>First unfinished goal →</button
						>{/if}
					<a href={'/preview/pallet-works' + urlFor(experiments[0])}>Rocket kit lab</a>
					<a href={'/preview/pallet-works' + urlFor(cronLab[0])}>Cron lab</a>
				</div>
			{/if}
			<div class="row">
				{#if !campaign}
					<button onclick={() => open(experiments[0])}>Rocket kits</button>
					<button onclick={() => open(cronLab[0])}>Cron jobs</button>
				{/if}
				{#each campaign ? ['New Grad', 'Junior', 'Senior', 'Staff'] : ['New Grad kits', 'Junior kits', 'New Grad', 'Junior'] as tier}<button
						class:chosen={rank === tier}
						onclick={() => {
							search = '';
							rank = tier;
						}}>{tier}</button
					>{/each}
				<input type="search" aria-label="Find a chapter" placeholder="Find a chapter" bind:value={search} />
			</div>
			{#each groups as c}
				{@const first = menuShifts.find((s) => s.card.id === c.id)!}
				<div class="chapter">
					<button onclick={() => open(first)}>{first.level ? first.level + '. ' : ''}{c.title}</button>
					<nav aria-label={c.title}>
						{#each menuShifts.filter((s) => s.card.id === c.id) as g}
							<button
								data-shift={g.key}
								title={g.card.title}
								aria-label={g.card.title}
								class:chosen={base === g}
								onclick={() => open(g)}>{completed.includes(g.key) ? '✓' : g.card.goal}</button
							>
						{/each}
					</nav>
				</div>
			{:else}<p>No match in {rank}.</p>{/each}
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
			<h3>Shipment targets</h3>
			{#each receipt.checks as c, i}
				<p class="test" class:missed={end && !passes(c)}>
					{goalText(c)}
					{#if end}<b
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
					class:missed={missed(m)}
					class:chosen={i === selectedMark}
					onclick={() => jump(i)}
				>
					<small>{timestamp(m.at)} · {card.pads[m.pad].name}</small>{m.text}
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
		color: #d3dee2;
		border-color: #577380;
		background: #15222df2;
	}
	.flight .machine.here {
		background: #30434b;
	}
	.flight .machine.outage {
		color: var(--lunar-muted);
		text-decoration: line-through;
		border-style: dashed;
	}
	.flight .machine.miss {
		border-color: var(--lunar-coral);
		color: var(--lunar-coral);
	}
	.flight .machine.destination {
		color: var(--lunar-mint);
		border-color: currentColor;
	}
	.flight .machine.destination:before {
		outline-color: var(--lunar-mint);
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
		font-size: 12px;
		max-width: 72px;
		padding: 2px;
		line-height: 1.15;
		overflow-wrap: anywhere;
	}
	.mounts button.nudge {
		min-width: 30px;
	}
	.mounts .wired,
	.good {
		color: var(--lunar-mint);
	}
	.transport {
		position: sticky;
		top: 0;
		z-index: 3;
		padding: 5px 0;
		display: flex;
		align-items: center;
		gap: 8px;
		background: #0c151f;
	}
	.transport input {
		flex: 1;
		min-width: 65px;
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
	.flight .pick,
	.flight .transport button {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 36px;
		min-width: 36px;
		padding: 4px 7px;
	}
	.flight .transport .play {
		min-width: 48px;
	}
	.flight .transport .row {
		gap: 4px;
	}
	.flight .transport output {
		min-width: 76px;
		white-space: nowrap;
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
	@media (min-width: 741px) {
		.console.compact {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			align-items: center;
			align-content: center;
			gap: 4px 18px;
		}
		.compact header {
			grid-column: 2;
			align-self: end;
		}
		.compact .brief {
			display: contents;
		}
		.compact .cutaway {
			grid-column: 1;
			grid-row: 1 / 3;
		}
		.compact .order {
			gap: 2px;
			align-self: start;
		}
	}
	@media (min-width: 741px) and (max-width: 960px) {
		/* Give a full chapter of goal buttons the width of both columns. */
		.compact header {
			grid-column: 1 / -1;
			grid-row: 1;
		}
		.compact .cutaway {
			grid-row: 2;
		}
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
		.transport {
			display: block;
			padding: 2px 0;
		}
		.flight .brief .order {
			gap: 1px;
		}
		.ticket .target {
			font-size: 13px;
		}
		.flight .title small {
			font-size: 10px;
		}
		.flight .transport .row {
			gap: 2px;
		}
		.flight .transport output {
			min-width: 0;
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
		.flight .transport button {
			padding: 4px 6px;
		}
		.transport input {
			height: 14px;
			margin: 0;
		}
		.flight .mounts button {
			min-height: 38px;
		}
	}
	/* On a short phone, flank the tray with chapter controls and keep
	   the target beside the title so both warehouses are within reach. */
	@media (max-width: 740px) and (max-height: 795px) {
		.flight .compact.shortDeck {
			display: grid;
			grid-template-columns: 36px minmax(0, 1fr) minmax(0, 1.5fr) 36px;
			align-items: center;
		}
		.flight .shortDeck.compact :is(header, .brief, .order) {
			display: contents;
		}
		.shortDeck .pick {
			grid-area: 1/1;
		}
		.shortDeck.compact .cutaway {
			grid-area: 1/2/2/4;
		}
		.flight .shortDeck header nav {
			grid-area: 1/4;
			max-width: none;
			justify-content: end;
		}
		.shortDeck .title {
			grid-area: 2/1/3/3;
		}
		.shortDeck .ticket {
			grid-area: 2/3/3/-1;
			justify-content: end;
		}
		.shortDeck .ticket.stamp {
			grid-area: 3/1/4/-1;
			justify-content: start;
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
	.machine.mountedHost.destination:before {
		width: calc(190 * var(--art-unit));
		left: calc(50% - 95 * var(--art-unit));
		height: calc(153 * var(--art-unit));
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
	.machine small {
		display: block;
		color: #e0e4e8;
		font-size: 12px;
		line-height: 1.25;
		text-wrap: balance;
	}
	.machine.fixed {
		background: #101c27dc;
		color: #c3d0dc;
		border-color: transparent;
	}
	.machine.active {
		border-color: var(--lunar-mint);
	}
	.machine.here {
		background: #4c3c26;
		border-color: var(--lunar-amber);
	}
	.machine.here:before {
		outline: 2px dashed var(--lunar-amber);
		outline-offset: 1px;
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
	.chapter > button {
		flex: 1;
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
	@media (max-width: 340px) {
		main.flight {
			padding-inline: 0;
		}
		.flight .brief {
			padding-inline: 0;
		}
	}
</style>
