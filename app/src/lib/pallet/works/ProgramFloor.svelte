<script lang="ts">
	import RoofGrip from '$lib/factory/RoofGrip.svelte';
	import { dragWindow } from '$lib/ui/kit/drag-window';
	import { roofGripPoint } from '$lib/factory/roof-grip';
	import { MediaQuery } from 'svelte/reactivity';
	import { arrowHeight, arrowWidth, drawArrow, inletX } from './route-sprites';
	import FilterRoutes from './FilterRoutes.svelte';
	import { filterRoutes } from './filter-routes';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import GameSelect from '$lib/ui/GameSelect.svelte';
	import { onMount, tick, type Snippet } from 'svelte';
	import { pixelPath } from '$lib/factory/floor-material';
	import { roofMin, type RoofSize } from '$lib/game/resources/node-program';
	import { alignedSpan, pixelDensity } from '$lib/factory/pixel-density';
	import { clockwise, opposite, exitFor, sharedLift, swapExits, toggleLift, tileOwners, wall, neighbor, returnTile, perimeter, isRouter, type Direction, type Block, type Grid, type Trace } from '$lib/game/resources/module-grid';
	import type { querySnapshot } from '$lib/game/resources/query-line';
	import type { Mark } from './types';
	import { gridArt, gridLayout, gridPainter, drawStock } from '$lib/pallet/works/grid-floor';
	import UplinkControls from './UplinkControls.svelte';
	import { roofYard, yardPainter, type OpenHost, type LineMount } from './roof-yard';
	import { allRows, fitKey, type ProgramReplay, type TableReplay, type RoofOptions, type RoofResize, type QueryBinding } from './roof-program';
	import { gridLoad, kitFrame } from './grid-cargo';

	interface Tool {
		label: string;
		block: Block | null;
		tip: string;
	}
	interface Props {
		openHost?: OpenHost;
		/** Leaves the roof for the floor. The editor's × falls back to this once nothing is selected. */
		onclose?: () => void;
		resize?: RoofResize;
		mounts?: readonly LineMount[];
		inspector?: Snippet;
		reduced?: boolean;
		grid: Grid;
		width: number;
		traces: readonly Trace[];
		time: number;
		onedit: (next: Grid) => void;
		/** A roof uses the storage cable fitted outside the editor. */
		storage?: ProgramReplay['storage'];
		options?: RoofOptions;
		table?: TableReplay;
		onindex?: (pin: number, value: number) => void;
		/** The roof cell whose settings are open, or -1. */
		onpick?: (cell: number) => void;
		queryFrame?: ReturnType<typeof querySnapshot>;
		inspectingRow?: boolean;
		activity?: string;
		overBudget?: boolean;
		onshipment?: (mark: Mark) => void;
		labels?: boolean;
		current?: number;
		focus?: Trace;
		blockedBy?: number;
		failed?: boolean;
		maxHeight?: number;
		resetKey?: string | number;
		onready?: () => void;
		onalign?: (deck: HTMLCanvasElement, pitch: number) => void;
		tools?: readonly Tool[];
		patterns?: readonly (string | undefined)[];
		aside?: Snippet<[dismissTools: () => void, fieldKey: Snippet, labels: boolean]>;
	}
	let {
		openHost, onclose, resize, mounts, inspector, reduced = false, grid, width, traces, time, onedit, storage, options, table, onindex, onpick, queryFrame, labels = true, current, focus, blockedBy, failed = false,
		maxHeight, resetKey, onready, onalign, tools, patterns = [], aside, onshipment, activity, overBudget, inspectingRow,
	}: Props = $props();
	const kit = $derived(storage !== undefined);
	const sql = $derived(!!table);
	const packing = $derived(!!options?.pack);
	const uplink = $derived(!!openHost?.play.uplink);
	const policies = $derived(uplink || packing || !!options?.paired || !!options?.cache || !!options?.broker);
	const hasPress = $derived(packing && grid.some(block => block?.kind === 'pack'));
	const query = $derived(table?.query);
	const hasQuery = $derived(query && grid.some(block => block?.kind === 'read'));
	// The field is a reusable ticket slot. Never copy a rejected row's
	// literal value into a query or silently choose a destination.
	const inspection = $derived(queryFrame?.reviewed?.review);
	const rejectedKey = $derived(inspectingRow && inspection?.field && inspection.at === time
		? query?.fields.find(f => f.key === inspection.field && f.cargo) : undefined);
	let keyInHand = $state(false);
	$effect(() => { void inspection; keyInHand = false; });
	const drawing = $derived(queryFrame?.trip.input.op === 'read' ? queryFrame.trip.fields : undefined);
	const readout = $derived(queryFrame?.diskRows === undefined ? '' : queryFrame.diskRows + ' checked');
	const indexName = $derived(table && table.indexes[table.index] + (table.indexKeys[table.index] ? ' index' : ''));
	function cycleIndex(step = 1) {
		if (!table) return;
		const n = table.indexes.length;
		onindex?.(table.indexPin, (table.index + step + n) % n);
	}
	const callLabel = $derived(query ? 'SQL' : 'Call');
	const standardLabel = $derived(options?.standardLabel ?? 'HD');
	const jobTypes = $derived([
		{ match: undefined, label: 'Loaded' },
		{ match: '0', label: 'Preview' },
		{ match: '3', label: standardLabel },
	]);
	const loaded = { label: 'Cargo is loaded', match: undefined, source: undefined, icon: 'Boxes' } as const;
	const conditions = $derived([
		loaded,
		...(options?.stamps ?? []).map((stamp, i) => ({
			label: 'Stamp is ' + stamp, match: String(i), source: 'stamp', icon: 'Tag' as const,
		})),
		...(options?.broker ? jobTypes.slice(1).map(({ label, match }) => ({
			label: 'Job is ' + label, match, source: undefined, icon: 'Film' as const,
		})) : []),
	]);
	const roofTools: Tool[] = $derived([
		{ label: 'Intake', block: { kind: 'in', direction: 0 }, tip: 'Fit one entrance on the edge of the platform.' },
		{ label: callLabel, block: { kind: 'read', source: 'storage', direction: 3 },
			tip: query ? 'Send a prepared query to Postgres and route the reply.'
				: options?.broker ? 'Send a job to RabbitMQ.' : options?.cache ? 'Each Call asks one building.' : 'Loaded trays save. Empty trays fetch a copy.' },
		...(query ? [{ label: 'Query Builder', block: { kind: 'query', direction: 0, query: allRows } as const,
			tip: 'Match ticket fields and choose how many rows to return.' }] : []),
		options?.pack
			? { label: 'Pack', block: { kind: 'pack', direction: 0 }, tip: 'Pack joins rows. Save receipts pass through.' }
			: { label: 'Filter', block: { kind: 'filter', direction: 0 },
				tip: options?.broker ? 'Sort jobs by type.' : options?.cache ? 'Loaded carries a save. Empty asks for a copy.'
						: 'Send loaded and empty pallets down different belts.' },
		{ label: 'Belt', block: { kind: 'turn', direction: 0 }, tip: 'Drag a belt path or tap a fitted belt to turn it.' },
		{ label: 'Reply', block: { kind: 'reply', direction: 0 },
			tip: options?.broker ? 'Return the queue receipt.' : 'Return the receipt or clone to the pilot.' },
		{ label: 'Remove', block: null, tip: 'Lift a module off the platform.' },
	]);
	const stock = $derived(tools ?? roofTools);
	let picked = $state(-1);
	const owners = $derived(tileOwners(grid, width)!);
	let trail = $state.raw<number[]>([]);
	const layingBelt = $derived(stock[picked]?.block?.kind === 'turn');
	const edges = $derived.by(() => {
		const tool = stock[picked]?.block;
		if (tool?.kind !== 'read' && tool?.kind !== 'in') return [];
		const centers: number[] = [];
		for (let i = 0; i < grid.length; i++) {
			if (grid[i] || owners[i] !== i) continue;
			if (tileOwners(grid.with(i, fitted(tool, i)), width)) centers.push(i);
		}
		return centers;
	});
	let warning = $state('');
	type RoofAxis = keyof RoofSize;
	let roofDrag = $state<{ pointer: number; axis: RoofAxis; x: number; y: number }>();
	let roofPreview = $state<{ size: RoofSize; issue?: string; index?: number }>();
	let roofIssue = $state('');
	const rows = $derived(grid.length / width);
	let bankWidth = $state<number>();
	const yard = $derived(openHost && roofYard(openHost, width, rows, bankWidth));
	// The player can switch hosts at the same cursor. Read the open
	// file again on seeks as well as on a change of host.
	const localRow = $derived(time >= 0 && openHost && yard?.file
		? openHost.play.stations[openHost.pad].localRow : undefined);
	const layers = $derived(openHost && yard && yardPainter(openHost, yard));
	const layout = $derived(gridLayout(width, rows, yard));
	let art = $state.raw<Awaited<ReturnType<typeof gridArt>>>();
	let world: HTMLDivElement;
	let belowFold = $state<HTMLDivElement>();
	// In landscape the controls and the return tray share a scroll area.
	// Reveal the top once per run, then leave manual browsing alone.
	const showingRows = $derived(sql && time > 0);
	function observeRack(editor: HTMLDivElement) {
		$effect(() => {
			if (showingRows) editor.scrollTop = 0;
		});
		// On a query roof the first half contains the result tray. Tapping
		// the installed SQL machine also reveals the remaining controls.
		const threshold = sql ? 0.5 : 0.9;
		const visible = new IntersectionObserver(([entry]) => {
			belowFold = entry.intersectionRatio < threshold ? editor : undefined;
		}, { threshold });
		visible.observe(editor);
		return () => visible.disconnect();
	}
	function jumpToRack() {
		if (!belowFold) return;
		if (showingRows) belowFold.scrollTop = 0;
		belowFold.parentElement?.scrollIntoView({ block: 'end' });
	}
	let closeUp = $state(false);
	let position = $state<'below' | 'sides' | 'stack'>('below');
	let overwide = $state(false);
	const dockIndex = $derived(closeUp || overwide);
	let showLabels = $state(false);
	let fullCaption = $state(false);
	let canvas = $state<HTMLCanvasElement>();
	function roofPoint(u: number, v: number) {
		const start = layout.centers[0], stride = layout.stride;
		return { x: start.x + (u - v) * stride.x, y: start.y + (u + v - 1) * stride.y };
	}
	function beginRoofResize(event: PointerEvent, axis: RoofAxis) {
		if (!resize || !event.isPrimary || event.button !== 0) return;
		const handle = event.currentTarget as HTMLButtonElement;
		event.preventDefault();
		event.stopPropagation();
		cancel();
		deselect();
		resize.begin();
		roofDrag = { pointer: event.pointerId, axis, x: event.clientX, y: event.clientY };
		handle.focus({ preventScroll: true });
		handle.setPointerCapture(event.pointerId);
	}
	function roofTarget(event: PointerEvent) {
		if (!roofDrag || !canvas) return;
		const scale = canvas.getBoundingClientRect().width / layout.w;
		const across = (event.clientX - roofDrag.x) / (scale * layout.stride.x);
		const down = (event.clientY - roofDrag.y) / (scale * layout.stride.y);
		const size = { width, height: rows };
		const axis = roofDrag.axis;
		const delta = Math.round((down + (axis === 'width' ? across : -across)) / 2);
		const length = Math.max(roofMin, size[axis] + delta);
		return !Number.isSafeInteger(length) || length === size[axis] ? undefined : { ...size, [axis]: length };
	}
	function previewRoofResize(event: PointerEvent) {
		if (roofDrag?.pointer !== event.pointerId || !resize) return;
		const size = roofTarget(event);
		if (!size) { roofPreview = undefined; return; }
		if (roofPreview?.size.width === size.width && roofPreview.size.height === size.height) return;
		const { issue, index } = resize.plan(size, false);
		roofPreview = { size, issue, index };
	}
	function commitRoofResize(size: RoofSize) {
		const result = resize?.plan(size, true);
		roofIssue = result?.issue ?? '';
		if (result?.index !== undefined) hover = result.index;
	}
	function finishRoofResize(event: PointerEvent) {
		if (roofDrag?.pointer !== event.pointerId) return;
		const size = event.type === 'pointerup' ? roofTarget(event) : undefined;
		roofDrag = roofPreview = undefined;
		if (size) commitRoofResize(size);
	}
	function resizeWithKeys(event: KeyboardEvent, axis: RoofAxis) {
		if (!resize || event.altKey || event.ctrlKey || event.metaKey) return;
		if (event.key === 'Escape' && roofDrag) {
			roofDrag = roofPreview = undefined;
			event.stopPropagation();
			return;
		}
		const delta = ['ArrowRight', 'ArrowDown', '+', '='].includes(event.key) ? 1
			: ['ArrowLeft', 'ArrowUp', '-'].includes(event.key) ? -1 : 0;
		if (!delta) return;
		event.preventDefault();
		event.stopPropagation();
		const size = { width, height: rows };
		const length = size[axis] + delta;
		if (length < roofMin || !Number.isSafeInteger(length)) return;
		resize.begin();
		commitRoofResize({ ...size, [axis]: length });
	}
	let icons: HTMLCanvasElement[] = [];
	let selected = $state(-1);
	$effect(() => onpick?.(selected));
	let selectedSeat = $state(-1);
	let outlet = $state<'found' | 'miss'>();
	const router = $derived.by(() => {
		const block = grid[selected];
		return isRouter(block) || block?.kind === 'query' ? block : undefined;
	});
	const desktop = new MediaQuery('(min-width: 960px)');
	const returning = $derived(router?.kind === 'read' && selected !== selectedSeat);
	const filtering = $derived(router?.kind === 'filter');
	const conditionIndex = $derived(conditions.findIndex(rule => rule.match === router?.match && rule.source === router?.source));
	const requesting = $derived(!!query && (router?.kind === 'query' || router?.kind === 'read' && !!router.query && !returning));
	const binding = $derived(router?.query ?? allRows);
	function exits(block: Block | undefined) {
		if (block?.kind === 'filter') return kit && block.match === undefined ? ['Loaded', 'Empty'] : ['Match', 'Else'];
		return options?.broker ? ['Queued', 'Full'] : ['Found', 'Miss'];
	}
	const [positive, negative] = $derived(exits(router));
	const switchboard = $derived(desktop.current && kit && filtering);
	const paths = $derived(switchboard ? filterRoutes(grid, width, selected, callLabel, owners) : []);
	let previewDirection = $state<Direction>();
	const previewPath = $derived(paths.find(path => path.direction === previewDirection));
	const previewEnd = $derived(previewPath?.tiles.at(-1));
	const directions = [0, 1, 2, 3] as const;
	const offsets = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
	function destination(kind: string) {
		if (router?.kind !== 'read' || outlet || returning) return;
		if (options?.cache && kind === 'cache') return 'cache';
		if (options?.paired && kind === 'replica') return 'paired';
		if ((options?.cache || options?.paired) && kind === 'store') return 'storage';
	}
	function service(id?: string) {
		if (options?.paired) return id === 'paired' ? 'Both sites' : 'Local';
		if (options?.cache) return id === 'cache' ? 'Cache' : 'Postgres';
		return storage ?? (id === 'redis' ? 'Redis' : id === 'postgres' ? 'Postgres' : 'Call');
	}
	const editorTitle = $derived.by(() => {
		if (router && (desktop.current || requesting || options?.broker)) {
			if (previewPath && !showLabels) return 'Filter · ' + previewPath.name;
			if (filtering) return 'Filter';
			if (router.kind === 'query') return 'Query Builder';
			if (returning) return portName(selectedSeat);
			return callLabel + ' · ' + service(router.source);
		}
		if (desktop.current && picked >= 0) return stock[picked].label;
		return policies ? 'Conveyor' : 'Server platform';
	});
	let hover = $state(-1);
	// The workshop preview has its own Labels switch. Campaign normally
	// follows one machine and keeps the shared seams free of text.
	const allLabels = $derived(labels && (!kit || showLabels));
	const captionIndex = $derived(selected >= 0 ? selected : current ?? hover);
	const captionBlock = $derived(grid[captionIndex]);
	// Keep the physical query easy to find at rest. Leave the socket clear
	// while a pallet travels, a tool is being placed or the belts are open.
	let target = $state(-1);
	const markSQL = $derived(query && !router && picked < 0 && target < 0 && (!time || queryFrame?.settled));
	const paint = $derived(art && canvas && gridPainter(canvas, art, layout, grid, traces, kit, options?.broker, layers, query, table?.trips, options?.paired));
	const direction = ['lower right', 'lower left', 'upper left', 'upper right'];
	function fieldName(key: string) {
		return query?.fields.find(f => f.key === key)?.label ?? key;
	}
	function matchName({ field, and }: QueryBinding, separator = ' + ') {
		return fieldName(field) + (and ? separator + fieldName(and) : '');
	}
	function callName(block: Block) {
		if (options?.broker) return block.priority ? 'Priority' : 'Normal';
		if (!query) return service(block.source);
		const keys = block.query;
		if (!keys) return 'SQL';
		return matchName(keys) + (keys.limit ? ' · ' + keys.limit : '');
	}
	function label(block: Block | null) {
		if (!block) return 'Vacant';
		if (block.kind === 'read') return callName(block);
		if (block.kind === 'filter') {
			if (options?.stamps && block.source === 'stamp') return options.stamps[Number(block.match)] + '?';
			if (options?.broker) return jobTypes.find(t => t.match === block.match)?.label + '?';
			return kit ? 'Filter' : (block.match ?? 'Any pipe') + '?';
		}
		return stock.find(s => s.block?.kind === block.kind)?.label;
	}
	function describe(block: Block | null) {
		const name = label(block);
		if (block?.kind === 'query') {
			const keys = block.query ?? allRows;
			return 'Query Builder · ' + matchName(keys, ' AND ') + (keys.limit ? ' · Newest ' + keys.limit : ' · No limit');
		}
		if (isRouter(block)) {
			const [yes, no] = exits(block);
			const routes = block.kind === 'read'
				? sharedLift(block) ? ' · Shared return · ' + yes + ' / ' + no : ' · Send → ' + (exitFor(block, true) === clockwise[block.direction] ? yes + ' → ' + no : no + ' → ' + yes)
				: ' · ' + yes + ' ' + direction[exitFor(block, true)] + ' · ' + no + ' ' + direction[exitFor(block, false)];
			if (block.kind === 'filter') return (options?.broker ? 'Filter · ' : '') + name + routes;
			const keys = block.query;
			const rows = keys ? ' · ' + matchName(keys, ' AND ') + (keys.limit ? ' · Newest ' + keys.limit : ' · No limit') : '';
			return callLabel + ' · ' + service(block.source) + (options?.broker ? ' · ' + name : '') + rows + routes;
		}
		if (block?.kind === 'in' || block?.kind === 'turn' || block?.kind === 'pack') return name + ' · ' + direction[block.direction];
		return name;
	}
	onMount(() => {
		const viewport = world.closest('main');
		const sky = kit ? undefined : viewport;
		const stage = world.parentElement!;
		const deck = world.firstElementChild!;
		function align() {
			if (!canvas) return;
			const dpr = devicePixelRatio || 1;
			const usable = world.clientWidth;
			bankWidth = usable > 0 && usable <= 650
				? Math.floor(usable * dpr / Math.max(1, Math.round(0.76 * dpr))) : undefined;
			const pitch = Math.max(1, Math.round(deck.getBoundingClientRect().width * dpr / layout.w));
			// Pad only the raster. The sockets and the camera keep their native
			// coordinates when a fractional DPR requires extra transparent rows.
			const w = alignedSpan(layout.w, pitch / dpr);
			const h = alignedSpan(layout.h, pitch / dpr);
			if (canvas.width !== w || canvas.height !== h) {
				canvas.width = w;
				canvas.height = h;
				drawFrame();
			}
			canvas.style.width = w * pitch / dpr + 'px';
			canvas.style.height = h * pitch / dpr + 'px';
			stage.style.left = stage.style.top = '';
			const bounds = deck.getBoundingClientRect();
			// A narrow fractional-DPR phone can need horizontal panning even
			// at fit zoom. Keep the index reachable in the same place as Zoom.
			overwide = bounds.width > world.clientWidth + 1;
			if (mounts) {
				stage.parentElement!.style.setProperty('--deck-span', bounds.width + 'px');
				// The near corners are clear of the square program and its service bank.
				position = world.clientWidth >= bounds.width * .76 + 308 && bounds.height >= 278 ? 'sides'
					: world.clientWidth >= bounds.width + 100 && bounds.height >= 328 ? 'stack' : 'below';
			}
			const step = alignedSpan(1, dpr);
			const snap = (n: number) => Math.round(n / step) * step - n;
			stage.style.left = snap(bounds.x + scrollX) + 'px';
			stage.style.top = snap(bounds.y + scrollY + (viewport?.scrollTop ?? 0)) + 'px';
			fullCaption = kit && pitch >= dpr;
			onalign?.(canvas, pitch / dpr);
			if (!sky) return;
			const field = sky.getBoundingClientRect();
			const surface = deck.getBoundingClientRect();
			const phase = (distance: number) => (Math.round(distance * dpr) % pitch) / dpr;
			sky.style.backgroundPosition = phase(surface.x - field.x) + 'px ' + phase(surface.y - field.y) + 'px';
		}
		const observer = new ResizeObserver(entries => {
			if (entries.some(entry => entry.target === world || entry.target === deck)) {
				const file = deck.querySelector<HTMLElement>('.file');
				const edge = file ? file.offsetLeft + file.offsetWidth + 4 - world.clientWidth : 0;
				world.scrollLeft = Math.max(edge, (world.scrollWidth - world.clientWidth) / 2);
				// Keep the reader's delivery control at the rear in view.
				// Crop the empty apron below the nearest socket before the
				// cache or queue at the back of a short landscape.
				const near = (uplink || options?.cache || options?.broker || options?.paired) && !closeUp && deck.querySelector<HTMLElement>('[data-cell="' + (grid.length - 1) + '"]');
				// At the sender, keep the loss counter above the catch tray
				// visible by trimming the empty lip below the nearest conveyor.
				// Center the short query floor on whole physical pixels.
				// Ignore raster padding when the deck already fits.
				const step = alignedSpan(1, devicePixelRatio || 1);
				const trim = Math.max(0, deck.clientHeight - world.clientHeight);
				const center = Math.floor(trim / (2 * step)) * step;
				world.scrollTop = near ? Math.max(0, near.offsetTop + near.offsetHeight / (uplink || options?.paired ? 3 : 2) - world.clientHeight)
					: !kit ? 0 : sql && !closeUp ? center : world.scrollHeight - world.clientHeight;
			}
			align();
		});
		observer.observe(world);
		observer.observe(deck);
		if (sky) observer.observe(sky);
		// Pausing, opening the brief and finishing a run can move the
		// entire roof on phones without resizing the deck or its controls.
		const header = viewport?.querySelector('.brief')?.parentElement;
		if (header) observer.observe(header);
		observer.observe(stage.parentElement!.parentElement!);
		world.addEventListener('scroll', align);
		window.addEventListener('resize', align);
		return () => {
			observer.disconnect();
			world.removeEventListener('scroll', align);
			window.removeEventListener('resize', align);
		};
	});
	$effect(() => {
		let disposed = false;
		void gridArt(kit, sql).then(result => {
			if (disposed) return;
			art = result;
			onready?.();
		});
		return () => { disposed = true; };
	});
	$effect(() => {
		const images = art;
		if (images) stock.forEach((item, i) => drawStock(icons[i], images, item.block));
	});
	function drawFrame() {
		const tracking = kit && labels && !allLabels && !outlet ? current : undefined;
		paint?.(time, reduced, tracking, failed, target >= 0 ? target : selectedSeat >= 0 ? selectedSeat : roofPreview?.index ?? hover, focus, blockedBy, edges, previewPath?.tiles ?? trail);
		if (roofPreview && canvas && paint) {
			const { width, height } = roofPreview.size;
			pixelPath(canvas.getContext('2d')!,
				[roofPoint(0, 0), roofPoint(width, 0), roofPoint(width, height), roofPoint(0, height), roofPoint(0, 0)],
				roofPreview.issue ? '#ff9b91' : '#75d7cf', 2, 4);
		}
		if (carried && canvas && art && paint)
			gridLoad(canvas.getContext('2d')!, art.cargo, carried.frame, carried.x, carried.y);
	}
	$effect(drawFrame);
	$effect(() => {
		// An editor can remain mounted while the host opens another goal.
		void resetKey;
		deselect();
		cancel();
	});
	$effect(() => {
		// Undo can remove the machine whose routes are open.
		if (selected >= 0 && !router) deselect();
	});
	// Clear an old installation hint once when starting, leaving new
	// choices alone while the running conveyor changes operations.
	const observing = $derived(policies && time > 0);
	$effect(() => { if (observing) picked = -1; });
	function edit(next: Grid) {
		if (!tileOwners(next, width)) {
			warning = next.some((b, i) => b?.kind === 'in' && !perimeter(i, width, grid.length))
				? 'Intake needs an edge tile.' : 'Call needs three free tiles along one edge.';
			return false;
		}
		warning = '';
		deselect();
		if (next.some((b, i) => b !== grid[i])) onedit(next);
		return true;
	}
	function deselect() {
		selected = selectedSeat = picked = -1;
		keyInHand = false;
		outlet = undefined;
	}
	// The editor's ×: close what it is showing first, then the roof itself.
	// An always-open roof hides the tray until a cell is picked or the
	// reopen key is pressed.
	let trayClosed = $state(false);
	const closeLabel = $derived(inspector ? 'Close parts' : selected >= 0 || selectedSeat >= 0 || picked >= 0 ? 'Done' : onclose ? 'Back to the floor' : 'Hide tools');
	$effect(() => {
		if (inspector || selected >= 0 || selectedSeat >= 0 || picked >= 0) trayClosed = false;
	});
	function closeEditor(restoreFocus: boolean) {
		if (inspector && openHost?.dismiss) openHost.dismiss();
		else if (selected >= 0 || selectedSeat >= 0 || picked >= 0) closeFitting(restoreFocus);
		else if (onclose) onclose();
		else trayClosed = true;
	}
	function closeFitting(restoreFocus: boolean) {
		const socket = selectedSeat;
		deselect();
		if (restoreFocus && socket >= 0)
			world.querySelector<HTMLButtonElement>('[data-cell="' + socket + '"]')?.focus();
	}
	async function activate(seat: number, event: MouseEvent) {
		if (event.detail && dragged) return;
		const index = owners[seat];
		if (armed) {
			if (index === seat) fitField(armed, index);
			return;
		}
		if (inspector) openHost?.dismiss?.();
		place(index, picked, seat);
		if (event.detail || selected !== index) return;
		await tick();
		const editor = world.closest('.program')?.querySelector('.editor .fit');
		(editor?.querySelector<HTMLInputElement>('input:checked') ?? editor?.querySelector('button'))?.focus();
	}
	function configure(change: Partial<Block>) {
		if (!router) return;
		const index = selected, seat = selectedSeat;
		const next = [...grid];
		next[index] = { ...router, ...change };
		if (edit(next)) {
			selected = index;
			selectedSeat = seat;
		}
	}
	function rotate() {
		if (!router) return;
		if (router.kind === 'query') return configure({ direction: clockwise[router.direction] });
		configure({ direction: clockwise[router.direction],
			found: clockwise[exitFor(router, true)], miss: clockwise[exitFor(router, false)] });
	}
	function route(dir: Direction, port = outlet) {
		if (!port || !router) return;
		if (exitFor(router, port === 'found') === dir) {
			outlet = undefined;
			return;
		}
		configure({ [port]: dir });
	}
	function fitted(block: Block | null, index: number) {
		// Replacing an inline machine keeps the working outlet. The player
		// can still rotate either fitting after placing it.
		const seat = grid[index];
		if ((seat?.kind === 'turn' && (block?.kind === 'pack' || block?.kind === 'query')) ||
			((seat?.kind === 'pack' || seat?.kind === 'query') && block?.kind === 'turn'))
			return { ...block, direction: seat.direction };
		if (block?.kind === 'in') {
			const inward: Direction = index < width ? 1 : index >= grid.length - width ? 3 : index % width === 0 ? 0 : 2;
			return { ...block, direction: inward };
		}
		if (block?.kind !== 'read') return block;
		const direction = wall(index, width, grid.length) ?? block.direction;
		const side = clockwise[direction];
		const found = exitFor(block, true) === clockwise[block.direction] ? side : opposite[side];
		return { ...block, direction, found, miss: sharedLift(block) ? found : opposite[found] };
	}
	function place(index: number, tool = picked, seat = index) {
		warning = '';
		const next = [...grid];
		const block = grid[index];
		if (tool >= 0) {
			const part = stock[tool].block;
			if (part?.kind === 'in') {
				const previous = grid.findIndex(b => b?.kind === 'in');
				if (previous >= 0) next[previous] = null;
			}
			next[index] = fitted(part, index);
			if (isRouter(part) || part?.kind === 'query') {
				if (edit(next)) selected = selectedSeat = index;
				return;
			}
		} else if (isRouter(block) || block?.kind === 'query') {
			if (selected === index && selectedSeat === seat) selected = selectedSeat = -1;
			else { selected = index; selectedSeat = seat; }
			outlet = undefined;
			return;
		} else if (selected >= 0) {
			deselect();
			return;
		} else if (block && block.kind !== 'empty' && block.kind !== 'reply') {
			next[index] = { ...block, direction: clockwise[block.direction] };
		}
		edit(next);
	}
	let drag: { tile?: number; tool?: number; key?: string; x: number; y: number; id: number } | undefined;
	let carried = $state.raw<{ frame: number; x: number; y: number; key: string }>();
	const armed = $derived(keyInHand ? rejectedKey?.key : undefined);
	const aiming = $derived(carried?.key ?? armed);
	function fitField(key: string, index?: number) {
		keyInHand = false;
		if (!table) return;
		if (index === undefined) {
			const slot = table.indexKeys.indexOf(key);
			if (slot >= 0) onindex?.(table.indexPin, slot);
			return;
		}
		const binding = grid[index]?.query;
		if (!binding) return;
		selected = selectedSeat = index;
		configure({ query: fitKey(binding, key) });
	}
	let overStore = $state(false);
	let moving = false;
	let dragged = false;
	function portName(i: number) {
		const index = owners[i], block = grid[index];
		if (!block || index === i) return describe(block);
		const hit = returnTile(index, block.direction, exitFor(block, true), width) === i;
		if (sharedLift(block)) return (hit ? 'Shared return' : 'Idle lift') + ' · ' + label(block);
		return exits(block)[hit ? 0 : 1] + ' return · ' + label(block);
	}
	function towards(a: number, b: number) {
		return directions.find(d => neighbor(a, d, width, grid.length) === b);
	}
	function start(e: PointerEvent, tile?: number, tool?: number, key?: string) {
		dragged = false;
		if (armed && tile !== undefined) return;
		if (tool !== undefined) keyInHand = false;
		if (!e.isPrimary || e.button !== 0) return;
		if (tile !== undefined && !grid[tile]) {
			if (!layingBelt) return;
			trail = [tile];
		}
		drag = { tile, tool, key, x: e.clientX, y: e.clientY, id: e.pointerId };
	}
	function move(e: PointerEvent) {
		if (!drag || drag.id !== e.pointerId) return;
		if (!moving && Math.hypot(drag.x - e.clientX, drag.y - e.clientY) < 6) return;
		moving = true;
		const hit = document.elementFromPoint(e.clientX, e.clientY);
		const cell = hit?.closest<HTMLElement>('[data-cell]');
		target = cell && world.contains(cell) ? owners[Number(cell.dataset.cell)] : -1;
		if (trail.length && target >= 0) {
			const previous = trail[trail.length - 1];
			if (target === trail[trail.length - 2]) trail = trail.slice(0, -1);
			else if (!grid[previous] && !trail.includes(target) && towards(previous, target) !== undefined)
				trail = [...trail, target];
		}
		if (drag.key && canvas && table) {
			const key = drag.key;
			const field = table.query.fields.find(f => f.key === key);
			const bounds = canvas.getBoundingClientRect();
			carried = { key, frame: kitFrame(field?.cargo),
				x: Math.round((e.clientX - bounds.left) * canvas.width / bounds.width),
				y: Math.round((e.clientY - bounds.top) * canvas.height / bounds.height) };
			if (!grid[target]?.query) target = -1;
			const peer = hit?.closest<HTMLElement>('[data-index-pad]');
			overStore = !!peer && world.parentElement!.contains(peer) && table.indexKeys.includes(key);
		}
	}
	function release(e: PointerEvent) {
		if (!drag || drag.id !== e.pointerId) return;
		move(e);
		dragged = moving;
		if (trail.length > 1) {
			const next = [...grid];
			let direction: Direction = 0;
			for (const [i, tile] of trail.entries()) {
				if (grid[tile]) break;
				if (i + 1 < trail.length) direction = towards(tile, trail[i + 1])!;
				next[tile] = { kind: 'turn', direction };
			}
			edit(next);
		} else if (moving && trail.length) {
			place(trail[0]);
		} else if (moving && drag.key && table) {
			fitField(drag.key, overStore ? undefined : target);
		} else if (moving && target >= 0) {
			if (drag.tile !== undefined) {
				const next = [...grid];
				[next[drag.tile], next[target]] = [fitted(next[target], drag.tile), fitted(next[drag.tile], target)];
				edit(next);
			} else place(target, drag.tool);
		}
		cancel();
	}
	function cancel() { trail = []; target = -1; drag = undefined; carried = undefined; overStore = moving = false; roofDrag = roofPreview = undefined; roofIssue = ''; }
	// Desktop keeps a reading only while there's a result or an edit to resolve.
	// The touch layout also uses this space for its placement instructions.
	const feedback = $derived(aiming || (rejectedKey && !router && picked < 0)
		|| (requesting && drawing && binding.field !== '*')
		|| (!router && (warning || (picked < 0 && time > 0 && activity))));
	function revealControls(element: HTMLElement) {
		// On short screens the last belt controls can fall below the dock.
		if (kit) element.scrollIntoView({ block: 'nearest' });
	}
</script>

<svelte:window onpointermove={move} onpointerup={release} onpointercancel={cancel}
	onkeydown={e => { if (e.key === 'Escape') { closeFitting(true); cancel(); } }} />

{#snippet fieldKey()}
	{#if rejectedKey}
		{@const field = rejectedKey}
		<button class="fieldKey recover" aria-pressed={!!armed}
			aria-label={'Pick up ' + field.label + ' field'} title="Place on Query Builder to match or Postgres to index"
			onpointerdown={e => start(e, undefined, undefined, field.key)}
			onclick={e => {
				if (e.detail && dragged) return;
				const take = !armed;
				deselect();
				keyInHand = take;
			}}>
			<i aria-hidden="true" style:--frame={kitFrame(field.cargo)}></i>
			{field.label}
		</button>
	{/if}
{/snippet}

{#snippet arrow(dir: Direction, light = false)}
	<canvas class="route-arrow" style:--arrow-width={arrowWidth} width={arrowWidth} height={arrowHeight} aria-hidden="true"
		{@attach node => {
			const ctx = node.getContext('2d')!;
			ctx.clearRect(0, 0, arrowWidth, arrowHeight);
			drawArrow(ctx, dir, arrowWidth / 2, arrowHeight / 2, light);
		}}></canvas>
{/snippet}

{#snippet controls()}
	{#if router}
		<div class="fit" use:revealControls role="group" aria-label={returning ? 'Configure return wells' : router.kind === 'query' ? 'Configure Query Builder' : filtering ? 'Configure Filter' : 'Configure ' + callLabel}>
			{#if returning}
				<b>{portName(selectedSeat)}</b>
			{:else if query && requesting}
				<div class="criterion" role="group" aria-label="Match ticket field">
					<span title="Match all fitted fields before taking the newest rows">WHERE</span>
					{#each query.fields as { key, label, cargo }}
						{@const fitted = binding.field === key || binding.and === key}
						<button class:fieldKey={!!cargo} aria-pressed={fitted} aria-label={label}
							onpointerdown={e => { if (cargo) start(e, undefined, undefined, key); }}
							onclick={e => { if (!cargo || !e.detail || !dragged) configure({ query: fitKey(binding, key, fitted) }); }}>
							{#if cargo}<i aria-hidden="true" style:--frame={kitFrame(cargo)}></i>{/if}
							{label}
						</button>
					{/each}
				</div>
				<div class="criterion" role="group" aria-label="Newest matching rows">
					<span title="Take this many rows, newest first">LIMIT</span>
					{#each query.limits as limit}
						<button aria-pressed={binding.limit === limit}
							onclick={() => configure({ query: { ...binding, limit } })}>{limit || 'All'}</button>
					{/each}
				</div>
			{:else if filtering && kit && conditions.length > 1 && conditionIndex >= 0}
				<GameSelect inline label="Condition" index={conditionIndex} options={conditions.map(rule => rule.label)}
					help="The condition sets which cargo takes Match. All other cargo takes Else."
					onselect={index => {
						if (index === conditionIndex) return;
						const { source, match } = conditions[index];
						configure({ source, match });
					}}>
					{#snippet icon()}<PixelIcon name={conditions[conditionIndex].icon} size={18} />{/snippet}
				</GameSelect>
			{:else if options?.paired && !filtering}
				<div class="criterion" role="group" aria-label="Wait for commit">
					<button aria-pressed={router.source === 'storage'} onclick={() => configure({ source: 'storage' })}>Local</button>
					<button aria-pressed={router.source === 'paired'} onclick={() => configure({ source: 'paired' })}>Both sites</button>
				</div>
			{:else if options?.broker && !filtering}
				<div class="criterion" role="group" aria-label="RabbitMQ priority">
					<button aria-pressed={!router.priority} onclick={() => configure({ priority: false })}>Normal</button>
					<button aria-pressed={!!router.priority} onclick={() => configure({ priority: true })}>Priority</button>
				</div>
			{:else if options?.cache && !filtering}
				<div class="criterion" role="group" aria-label="Call destination">
					<button aria-pressed={router.source === 'storage'} onclick={() => configure({ source: 'storage' })}>Postgres</button>
					<button aria-pressed={router.source === 'cache'} onclick={() => configure({ source: 'cache' })}>Cache</button>
				</div>
			{:else if kit}
				{#if !desktop.current}<p>{filtering ? 'Filter' : 'Call · ' + storage}</p>{/if}
			{:else if filtering}
				<div class="patterns" role="group" aria-label="Which pipes match?">
					{#each patterns as pattern, i}
						<button aria-pressed={router.match === pattern} onclick={() => configure({ match: pattern })}>
							{#if pattern}<span class="pipe" style:background-position-x={-i * 32 + 'px'}></span>{/if}
							{pattern ?? 'Any pipe'}
						</button>
					{/each}
				</div>
			{:else}
				<p>{#if outlet}Tap a belt for {outlet === 'found' ? positive : negative}.{:else}Tap a building to set the destination.{/if}</p>
			{/if}
			{#if switchboard}
				<FilterRoutes {art} filter={router} routes={paths} labels={allLabels} {positive} {negative} {outlet} directions={direction}
					{route} pick={port => outlet = outlet === port ? undefined : port}
					preview={dir => previewDirection = dir} />
			{:else}
				<div class="exits">
					{#if router.kind === 'read' && returning}
						{@const first = exitFor(router, true) === clockwise[router.direction]}
						<button class="swap" onclick={() => configure(swapExits(router!))}>
							{#if sharedLift(router)}Both · {first ? 'near' : 'far'} ⇄{:else}Swap · {first ? positive : negative} ⇄ {first ? negative : positive}{/if}
						</button>
						<button onclick={() => configure(toggleLift(router!))}>
							{sharedLift(router) ? 'Split returns' : 'Share lift'}
						</button>
					{:else if router.kind === 'read'}
						{#each [clockwise[router.direction], opposite[clockwise[router.direction]]] as side}
							{@const well = returnTile(selected, router.direction, side, width)}
							<button onclick={() => selectedSeat = well}>{portName(well)}</button>
						{/each}
					{:else if router.kind === 'query'}
						<button onclick={rotate}>Rotate</button>
					{:else}
						<button onclick={rotate}>Rotate</button>
						<button class="ok" aria-pressed={outlet === 'found'} aria-label={positive + ' · ' + direction[exitFor(router, true)]}
							onclick={() => outlet = outlet === 'found' ? undefined : 'found'}>{positive} {@render arrow(exitFor(router, true), !kit || outlet === 'found')}</button>
						<button class="miss" aria-pressed={outlet === 'miss'} aria-label={negative + ' · ' + direction[exitFor(router, false)]}
							onclick={() => outlet = outlet === 'miss' ? undefined : 'miss'}>{negative} {@render arrow(exitFor(router, false), !kit || outlet === 'miss')}</button>
					{/if}
					<button data-roof-fitting-done onclick={e => closeFitting(!e.detail)}>Done</button>
				</div>
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet toolRack()}
	<div class="tray" data-tool-group class:iconsOnly={kit && !showLabels} hidden={!!router || !!inspector} role="group" aria-label="Fit a module">
		{#each stock as item, i}
			{@const name = query && item.block?.kind === 'read' ? '+ SQL' : item.label}
			<HelpTip hold text={name + ' · ' + item.tip}>
				{#snippet target(id)}
					<button class="tool" aria-label={name} aria-describedby={id} aria-pressed={picked === i}
						onpointerdown={e => start(e, undefined, i)}
						onclick={event => { if (!event.detail || !dragged) { warning = ''; picked = picked === i ? -1 : i; } }}>
						<canvas bind:this={icons[i]} width="96" height="74" aria-hidden="true" hidden={kit && !item.block}></canvas>
						{#if kit && !item.block}<PixelIcon name="Trash2" size={27} />{/if}
						{#if !kit || showLabels}{name}{/if}
					</button>
				{/snippet}
			</HelpTip>
		{/each}
	</div>
	<footer data-tool-cue hidden={!!inspector || (kit && desktop.current && !feedback)}>
		{#if kit && picked >= 0 && !showLabels && !warning}<strong>{stock[picked].label}</strong> · {/if}
		{#if aiming}
			{overStore ? 'Index ' + fieldName(aiming) + ' in Postgres' : 'Place ' + fieldName(aiming) + ' on Query Builder to match or Postgres to index.'}
		{:else if rejectedKey && !router && picked < 0}
			Tap or drag {rejectedKey.label} to Query Builder or Postgres.
		{:else if outlet}
			Tap a belt to route {outlet === 'found' ? positive : negative}.
		{:else if filtering}
			{#if options?.cache && router}
				Inlet {@render arrow(opposite[router.direction])} · Loaded saves. Empty requests a copy.
			{:else}
				{options?.broker ? 'Loaded matches any job. Preview and ' + standardLabel + ' match one type.'
					: options?.stamps ? 'Sort by the stamp on each ticket. The other stamps take Else.'
					: kit ? 'Choose a direction for each output.' : 'Pick a pipe, then choose the Match and Else belts.'}
			{/if}
		{:else if requesting}
			{#if binding.field === '*'}
				WHERE matches up to two parts. LIMIT takes the newest rows.
			{:else if !drawing && !binding.and}
				Reads match {fieldName(binding.field)}. Tap a second field for AND.
			{:else}
				{#if !drawing}On reads, match {/if}
				{fieldName(binding.field)}{drawing ? ' = ' + (drawing[binding.field] ?? 'missing') : ''}
				{#if binding.and} AND {fieldName(binding.and)}{drawing ? ' = ' + (drawing[binding.and] ?? 'missing') : ''}{/if}
				· {binding.limit ? 'newest ' + binding.limit : 'all matches'}
			{/if}
		{:else if router && options?.paired}
			Tap a site. One lamp waits for the writer. Two wait for both.
		{:else if router && options?.broker}
			Stamp jobs for RabbitMQ. A free worker takes Priority first.
		{:else if router && options?.cache}
			Inlet {@render arrow(opposite[router.direction])} · Pick a building. Swap the return lanes.
		{:else if router}
			{#if !kit}Call · {router.source ? service(router.source) : 'No destination'} · {/if}{#if kit}Loaded → save · Empty → copy. {/if}Send left. Swap returns.
		{:else if warning}
			<span class="miss">{warning}</span>
		{:else if picked >= 0 && stock[picked].block?.kind === 'in'}
			Place Intake on a lit edge. Tap to rotate.
		{:else if layingBelt}
			Drag to lay belts. Tap to rotate.
		{:else if picked >= 0 && stock[picked].block?.kind === 'read'}
			Tap a lit edge. Send left, two returns right.
		{:else if picked >= 0}
			{query && stock[picked].block?.kind === 'reply' ? 'Check each row and send one list or receipt.' : stock[picked].tip} Tap a socket.
		{:else if activity}
			<span class:miss={failed || overBudget}>{activity}</span>
		{:else if hover >= 0 && grid[hover]}
			{describe(grid[hover])} · Drag to move{isRouter(grid[hover]) || grid[hover]?.kind === 'query' ? ' or tap to configure' : grid[hover]?.kind === 'reply' || grid[hover]?.kind === 'empty' ? '' : ' or tap to rotate'}.
		{:else}
			{packing && !hasPress ? 'Pick a module, then tap a socket.'
				: packing ? 'Tap a part. Copy embeds it. Key links to its row.'
				: options?.paired ? 'One lamp waits for the writer. Two wait for both. Tap Call to change.'
				: options?.cache ? 'Tap Call to choose a source.'
				: options?.broker ? 'Filter sorts jobs. Call sets priority.'
				: query && !hasQuery ? 'Fit SQL between Intake and Reply to query Postgres.'
				: table?.indexKeys[table.index] ? 'Tap Query Builder. Indexes speed reads and slow saves.'
				: query ? 'Tap Query Builder. Drag a field to Postgres to index it.' : 'Tap Call or Filter to route. Drag to move.'}
		{/if}
	</footer>
{/snippet}

{#snippet indexLever(anchor?: { x: number; y: number })}
	{#if table && onindex}
		<button class="indexLever" class:docked={!anchor} class:receiving={overStore} data-index-pad={table.indexPad}
			style:--store-x={anchor ? anchor.x / layout.w * 100 + '%' : undefined}
			style:top={anchor ? (anchor.y - 76) / layout.h * 100 + '%' : undefined}
			aria-label={'Postgres index · ' + indexName + ' · Change' + (readout ? ' · ' + readout : '')}
			title="Cycle the index or drag a part here. An index speeds up matching reads and slows saves."
			onclick={() => armed ? fitField(armed) : cycleIndex()} onkeydown={e => {
				if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
					e.preventDefault();
					cycleIndex(e.key === 'ArrowLeft' ? -1 : 1);
				}
			}}>
			<span>
				{aiming ? 'Index ' + fieldName(aiming) : indexName + '\u00a0↻'}
				{#if !aiming && readout}<small class:reading={queryFrame?.reading}>{readout}</small>{/if}
			</span>
		</button>
	{/if}
{/snippet}

<div class="program" class:kit class:integrated={!!yard} class:sql class:policies class:uplink use:pixelDensity
	style:--native-width={layout.w} style:--native-height={layout.h}
	style:--available={maxHeight === undefined ? undefined : maxHeight + 'px'}>
	<div class="bench" class:switchboard class:withFilter={stock.some(item => item.block?.kind === 'filter')}
		style:--inlet-x={inletX}>
		<div class="equipment" class:mounted={!!mounts}>
		<div class="stage" data-art-origin>
			<div class="world" class:closeUp bind:this={world}>
				<div class="deck" style:width={'calc(' + layout.w + ' * var(--pitch))'}
					style:height={'calc(' + layout.h + ' * var(--pitch))'}>
					<canvas bind:this={canvas} width={layout.w} height={layout.h} aria-hidden="true"></canvas>
					{#if resize && yard}
						{#each ['width', 'height'] as axis}
							{@const edge = axis === 'width' ? 'width' : 'height'}
							{@const { u, v } = roofGripPoint(width, rows, edge)}
							{@const position = roofPoint(u, v)}
							<RoofGrip axis={edge} left={position.x / layout.w * 100 + '%'} top={position.y / layout.h * 100 + '%'}
								unit="var(--pitch)"
								title={width + '×' + rows + ' · Drag or use arrow keys to resize ' + edge}
								onpointerdown={e => beginRoofResize(e, edge)} onpointermove={previewRoofResize}
								onpointerup={finishRoofResize} onpointercancel={finishRoofResize}
								onlostpointercapture={finishRoofResize} onkeydown={e => resizeWithKeys(e, edge)} />
						{/each}
						{#if roofPreview || roofIssue}
							<p class="roof-size" role="status"
								style:left={yard.center.x / layout.w * 100 + '%'}
								style:top={roofPoint(0, 0).y / layout.h * 100 + '%'}>
								{#if roofPreview}{roofPreview.size.width}×{roofPreview.size.height}{roofPreview.issue ? ' · ' + roofPreview.issue : ''}
								{:else}{roofIssue}{/if}
							</p>
						{/if}
					{/if}
					{#each yard?.sites ?? [] as site}
						{@const source = destination(site.kind)}
						{@const action = source ? (options?.paired ? 'Wait for ' : 'Call ') + service(source) : 'Inspect ' + site.name + (site.offline ? ' · Offline' : '')}
						{@const indexPad = table?.indexPad === site.pad && !site.offline}
						<button class="peer" data-peer={site.pad} class:paired={options?.paired} class:choosing={!!source} data-index-pad={indexPad ? site.pad : undefined}
							style:left={site.anchor.x / layout.w * 100 + '%'}
							style:top={(site.anchor.y - 60) / layout.h * 100 + '%'}
							aria-label={action} aria-pressed={source ? router?.source === source : undefined}
							onclick={() => {
								if (indexPad && armed) return fitField(armed);
								if (source) return configure({ source });
								deselect();
								openHost?.inspect(site.pad);
							}}>
							<span>{source ? service(source) : site.name + (site.offline ? ' · Offline' : '') + ' ↗'}</span>
						</button>
						{#if indexPad && !dockIndex}{@render indexLever(site.anchor)}{/if}
						{@const dock = queryFrame?.dock}
						{#if dock && dock.pad === site.pad && onshipment && !router && picked < 0}
							<button class="shipment"
								style:left={site.anchor.x / layout.w * 100 + '%'}
								style:top={(site.anchor.y - 113) / layout.h * 100 + '%'}
								aria-label={'Replay delivery for ticket ' + (dock.key + 1)}
								title={'Ticket ' + (dock.key + 1) + ' · ' + dock.at + ' ms'}
								onclick={() => onshipment?.(dock)}>
								<span><PixelIcon name="Replay" size={15} />#{dock.key + 1}</span>
							</button>
						{/if}
					{/each}
					{#if labels && yard?.file}
						<span class="caption file" class:aboveHandle={!!resize}
							style:left={(yard.file.x + 26) / layout.w * 100 + '%'}
							style:top={(yard.file.y - 24) / layout.h * 100 + '%'}>
							SQLite {localRow ? 'v' + localRow.version : ''}
						</span>
					{/if}
					{#each layout.centers as center, i}
						<button class="cell"
							class:target={target === i || selectedSeat === i} class:occupied={!!grid[owners[i]] || layingBelt} data-cell={i}
							style:left={center.x / layout.w * 100 + '%'} style:top={center.y / layout.h * 100 + '%'}
							title={desktop.current && kit && !router && picked < 0 && grid[owners[i]] ? portName(i) : undefined}
							aria-label={'Socket ' + (i + 1) + ' · ' + portName(i)}
							onpointerdown={e => start(e, owners[i])} onpointerenter={() => hover = owners[i]} onpointerleave={() => hover = -1}
							onfocus={() => hover = owners[i]} onblur={() => hover = -1}
							onclick={event => activate(i, event)}>
							{#if aiming && grid[i]?.query}<span class="sql-tag">Match</span>
							{:else if markSQL && grid[i]?.kind === 'query'}<span class="sql-tag">Query</span>
							{:else if markSQL && grid[i]?.kind === 'read'}<span class="sql-tag">SQL</span>{/if}
						</button>
						{#if allLabels && grid[i] && (!outlet || i === selected)}
							<span class="caption" class:hot={i === current} class:failed={failed && current === i}
								style:left={center.x / layout.w * 100 + '%'} style:top={(center.y + (kit ? 18 : 12)) / layout.h * 100 + '%'}>{failed && current === i ? '× ' : ''}{fullCaption && grid[i]?.kind === 'read' ? callLabel + ' · ' : ''}{label(grid[i])}</span>
						{/if}
					{/each}
					{#if previewPath && previewEnd !== undefined && !allLabels && !outlet}
						{@const end = layout.centers[previewEnd]}
						<span class="caption destination" aria-hidden="true"
							style:left={end.x / layout.w * 100 + '%'}
							style:top={end.y / layout.h * 100 + '%'}>{previewPath.name}</span>
					{/if}
					{#if router}
						{#if outlet}
							{@const origin = layout.centers[selected]}
							{#each directions as dir}
								{#if dir !== opposite[router.direction] && (router.kind !== 'read' || dir !== router.direction)}
									<button class="port" class:socket={switchboard}
										aria-label={(outlet === 'found' ? positive : negative).toLowerCase() + ' · ' + direction[dir]}
										aria-pressed={exitFor(router, outlet === 'found') === dir}
										style:left={'clamp(22px,' + (origin.x + layout.stride.x * offsets[dir][0]) / layout.w * 100 + '%,100% - 22px)'}
										style:top={'clamp(22px + var(--trim-top, 0px),' + (origin.y + layout.stride.y * offsets[dir][1]) / layout.h * 100 + '%,100% - 22px - var(--trim-bottom, 0px))'}
										onpointerenter={() => previewDirection = dir} onpointerleave={() => previewDirection = undefined}
										onfocus={() => previewDirection = dir} onblur={() => previewDirection = undefined}
										onclick={() => { previewDirection = undefined; route(dir); }}>
										<span>{@render arrow(dir, exitFor(router, outlet === 'found') !== dir)}</span>
									</button>
								{/if}
							{/each}
						{/if}
					{/if}
				</div>
			</div>
			{#snippet zoom()}
				{@const action = closeUp ? 'Fit platform' : 'Zoom in on platform'}
				<button class="zoom desktop-panel" aria-label={action} title={action}
					onclick={() => closeUp = !closeUp}>
					{#if desktop.current}<PixelIcon name={closeUp ? 'Scan' : 'ZoomIn'} size={18} />
					{:else}{closeUp ? '− Fit' : '+ Zoom'}{/if}
				</button>
			{/snippet}
			<!-- Keep the jump in the sticky corner. Zoom stays with the
			     platform so scrolling cannot cover the database. -->
			{#if yard && mounts}{@render zoom()}{/if}
			<div class="corners">
				{#if kit && labels && !allLabels && captionBlock && !outlet && !switchboard}
					{@const name = label(captionBlock)}
					{@const prefix = captionBlock.kind === 'read' ? callLabel + ' · ' : captionBlock.kind === 'filter' && name !== 'Filter' ? 'Filter · ' : ''}
					<span class="readout" class:failed={failed && current === captionIndex} aria-hidden="true">
						{failed && current === captionIndex ? '× ' : ''}{prefix}{name}
					</span>
				{/if}
				{#if yard}
					{#if (policies || sql) && belowFold && !closeUp}
						<button class="jump" onclick={jumpToRack}>
							{sql && time > 0 ? 'Results' : 'Controls'} ↓
						</button>
					{/if}
					{#if dockIndex && table && yard.sites.some(s => s.pad === table?.indexPad && !s.offline)}
						{@render indexLever()}
					{/if}
					{#if !mounts}{@render zoom()}{/if}
				{/if}
			</div>
			{#if !kit && router?.kind === 'read'}
				<div class="anchors">
					{#each layout.services as building}
						<button class="bind" aria-label={'Call ' + service(building.id)}
							aria-pressed={router.source === building.id}
							style:--anchor={building.foot.x / layout.w * 100 + '%'}
							style:top={(building.foot.y - 31) / layout.h * 100 + '%'}
							onclick={() => configure({ source: building.id })}>
							<span>{service(building.id)}</span>
						</button>
					{/each}
				</div>
			{/if}
		</div>
		{#if openHost && mounts && onindex}
			<UplinkControls host={openHost} {mounts} position={closeUp ? 'below' : position} change={onindex} dismiss={deselect} />
		{/if}
		</div>
		{#if kit}
			<div class="window editor desktop-panel desktop-window game-keys" class:catalog={!!query || !!options}
				hidden={trayClosed} {@attach policies || sql ? observeRack : undefined} {@attach dragWindow({ key: 'program-editor' })}>
					<div class="title-bar heading game-titlebar" data-tool-cue data-tool-group>
						<span>{editorTitle}</span>
						{#if switchboard && !inspector}
							<HelpTip text="Choose an exit in each diagram. Both can share a belt. Click an inlet to pick on the floor.">
								{#snippet target(id)}
									<button class="help" aria-label="Filter help" aria-describedby={id}>?</button>
								{/snippet}
							</HelpTip>
							<button class="rotate" aria-label="Rotate" title="Rotate Filter clockwise" onclick={rotate}>
								<PixelIcon name="RotateCcw" size={18} />
							</button>
						{/if}
						{#if labels && desktop.current}
							<HelpTip text={showLabels ? 'Hide labels' : 'Show labels on the floor and controls'}>
								{#snippet target(id)}
									<button class="symbol" aria-label="Labels" aria-pressed={showLabels} aria-describedby={id}
										onclick={() => showLabels = !showLabels}><PixelIcon name="Tag" size={18} /></button>
								{/snippet}
							</HelpTip>
						{:else if labels}
							<button aria-pressed={showLabels} onclick={() => showLabels = !showLabels}>Labels</button>
						{/if}
						{#if switchboard && !inspector}
							<button class="symbol" data-roof-fitting-done aria-label="Done" title="Done · Esc" onclick={e => closeFitting(!e.detail)}>
								<PixelIcon name="Check" size={18} />
							</button>
						{/if}
						<button class="symbol window-close" aria-label={closeLabel} title={closeLabel} onclick={e => closeEditor(!e.detail)}>
							<PixelIcon name="X" size={16} />
						</button>
					</div>
				{#if inspector}
					{@render inspector()}
				{:else}
					{@render controls()}
				{/if}
				{@render toolRack()}
				{#if !filtering || inspector}
					{@render aside?.(deselect, fieldKey, allLabels)}
				{/if}
			</div>
			{#if trayClosed}
				<button class="tray-reopen desktop-panel" onclick={() => (trayClosed = false)}>
					<PixelIcon name="Cpu" size={16} /> {editorTitle}
				</button>
			{/if}
		{:else}
			{@render controls()}
			{@render aside?.(deselect, fieldKey, allLabels)}
		{/if}
	</div>
	{#if !kit}{@render toolRack()}{/if}
</div>

<style>
	.program { width: 100%; min-width: 0; container: program / inline-size; overflow-x: clip; font: var(--game-label); color: var(--lunar-text); }
	p { margin: 0; }
	.ok { color: var(--lunar-mint); }
	.miss { color: var(--lunar-amber); }
	.tray { display: flex; align-items: center; gap: 6px; }
	.tray[hidden] { display: none; }
	button { min-height: 44px; font: var(--game-label); color: var(--lunar-text); background: var(--lunar-panel);
		border: 1px solid var(--lunar-edge); cursor: pointer; padding: 5px 12px; }
	button:hover, button:focus-visible { border-color: var(--lunar-sand); color: var(--lunar-light); }
	button[aria-pressed=true] { border-color: var(--lunar-sand); background: var(--lunar-selected); color: var(--lunar-light); }
	.tool[aria-pressed=true], .heading button[aria-pressed=true] {
		background: var(--lunar-sand);
		border-color: var(--lunar-light);
		color: var(--lunar-night);
	}
	.bench { display: grid; grid-template-columns: 1fr 290px; gap: 16px; align-items: center; margin: 10px 0; }
	.equipment { display: contents; }
	.equipment.mounted { display: block; position: relative; min-width: 0; }
	.mounted .zoom, .mounted .jump { min-height: 44px; }
	@media (min-width: 960px) {
		/* The goal covers the left bank only. Use the clear space above
		   the equipment tray for the selected crew's replay controls. */
		.uplink .editor {
			--tray-space: calc(100dvh - 110px);
			max-height: var(--tray-space);
			margin-block-start: min(0px, calc(var(--available) - var(--tray-space)));
			overflow-y: auto;
			box-sizing: border-box;
			align-content: safe center;
		}
	}
	@media (min-width: 960px) and (max-height: 610px) {
		.uplink .editor { --tray-space: calc(100dvh - 62px); }
	}
	.stage { position: relative; min-width: 0; }
	.world { overflow-x: auto; }
	.anchors {
		position: absolute; inset: 0; margin: auto; width: min(100%, calc(var(--native-width) * var(--pitch)));
		pointer-events: none; --radius: max(38px, calc(44 * var(--pitch)));
	}
	.deck { position: relative; margin: auto; user-select: none; overflow: clip; }
	.roof-size {
		position: absolute;
		transform: translate(-50%, -50%);
		z-index: 8;
	}
	.roof-size {
		margin: 0;
		padding: 3px 6px;
		background: #1b2332;
		color: #fff;
		pointer-events: none;
		white-space: nowrap;
	}
	.deck canvas { position: absolute; top: 0; left: 0; }
	canvas { display: block; width: 100%; image-rendering: pixelated; }
	:is(.cell, .port, .bind, .peer, .shipment) { box-shadow: none; }
	.cell {
		position: absolute; transform: translate(-50%, -50%); width: calc(48 * var(--pitch)); height: calc(28 * var(--pitch));
		border: none; min-height: 0; background: transparent; padding: 0; clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0 50%);
	}
	.fit { grid-column: 1 / -1; grid-row: 2; min-height: 108px; display: grid; place-content: center; gap: 6px; text-align: center; background: var(--lunar-inset); }
	.fit div { display: flex; gap: 4px; justify-content: center; }
	.patterns button { display: flex; align-items: center; padding: 0 7px; }
	.pipe { display: inline-block; width: 32px; height: 40px; background: url('/machines/grid-cargo.png') 0 0 no-repeat; image-rendering: pixelated; }
	.bind, .port { position: absolute; transform: translate(-50%, -50%); padding: 0; }
	.bind, .bind[aria-pressed=true] { pointer-events: auto;
		left: clamp(var(--radius), var(--anchor), 100% - var(--radius));
		width: calc(2 * var(--radius)); height: calc(79 * var(--pitch)); background: transparent; border: 0; }
	.bind span { display: block; padding: 5px 0; background: var(--lunar-night); border: 1px dashed var(--lunar-sand); color: var(--lunar-sand); }
	.bind[aria-pressed=true] span { border: 2px solid var(--lunar-mint); color: var(--lunar-mint); }
	.bind:hover span { background: var(--lunar-raised); }
	canvas.route-arrow {
		display: inline-block; position: static; vertical-align: middle;
		width: calc(var(--arrow-width) * var(--art-unit)); max-width: none;
	}
	.port, .port[aria-pressed=true] {
		z-index: 1; width: 44px; display: grid; place-items: center; background: transparent; border: 0;
	}
	.port.socket {
		width: min(44px, calc(44 * var(--pitch))); min-height: 0;
		height: min(42px, calc(28 * var(--pitch)));
	}
	.port span {
		display: grid; place-items: center; background: var(--desktop-title);
		border: 1px solid; border-color: var(--desktop-bevel);
	}
	.port canvas.route-arrow { width: calc(var(--arrow-width) * min(var(--art-unit), var(--pitch))); }
	.port[aria-pressed=true] span { background: white; border-color: var(--desktop-pressed); }
	.port:is(:hover, :focus-visible) span { outline: 2px solid white; outline-offset: 1px; }
	.cell.occupied, .tool { touch-action: none; user-select: none; cursor: grab; }
	.sql-tag {
		display: inline-block; pointer-events: none;
		color: var(--lunar-amber); background: var(--lunar-inset); border: 1px solid currentColor;
		padding: 1px 3px; font-size: clamp(11px, calc(13 * var(--pitch)), 14px); line-height: 1.2;
	}
	.cell:is(:hover, :focus-visible) .sql-tag { color: var(--lunar-light); }
	.caption { position: absolute; transform: translate(-50%, -50%); pointer-events: none; white-space: nowrap; background: var(--lunar-night); color: var(--lunar-light); padding: 2px 4px; font: var(--game-label); font-size: clamp(10px, calc(10 * var(--pitch)), 14px); }
	.caption.destination {
		transform: translate(-50%, calc(-100% - max(16px, 26 * var(--pitch))));
		color: white; background: var(--desktop-title); border: 1px solid white;
	}
	.caption.file {
		transform: translateY(-50%); white-space: normal; text-align: center;
		font-size: clamp(10px, calc(10 * var(--pitch)), 12px); color: var(--lunar-sand);
	}
	.caption.file.aboveHandle { transform: translateY(calc(-50% - 20px)); }
	.caption.hot { background: var(--lunar-sand); color: var(--lunar-night); }
	.caption.failed { background: var(--lunar-coral); color: var(--lunar-night); }
	.readout.failed { color: var(--lunar-coral); }
	.readout {
		position: absolute; color: var(--lunar-sand); pointer-events: none;
		left: max(4px, 50% - 240px); bottom: 4px; padding: 4px 7px; max-width: 38%;
		background: var(--lunar-night); border-left: 3px solid currentColor;
		font: var(--game-label); font-size: clamp(12px, 1.2cqw, 14px);
	}
	.bench { position: relative; }
	.tray > :global(.help-tip) { flex: 1; align-self: stretch; }
	.tool canvas[hidden] { display: none; }
	.tool { flex: 1; min-width: 0; padding: 5px 0; }
	.tool canvas { max-width: 96px; margin: 0 auto 4px; }
	footer { color: var(--lunar-muted); padding: 10px 0; text-align: center; min-height: 1.5em; }
	@media(max-width: 760px) {
		.bench { grid-template-columns: 100%; gap: 6px; }
		.fit { min-height: 76px; }
	}
	@media(max-width: 680px) {
		button, footer { font-size: 12px; }
		.tray { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
		.tool canvas { max-width: 64px; }
		.tray > :global(.help-tip:last-child) { grid-column: span 2; }
		.patterns button { padding: 0 4px; flex-direction: column; justify-content: center; font-size: 11px; }
		.patterns { padding-top: 4px; }
		.patterns button span { height: 31px; background-position-y: -5px; }
		.fit button { padding: 4px 7px; }
		.bind span { font-size: 11px; }
		.tool { font-size: 11px; }
		.caption { padding: 1px 2px; }
		footer { min-height: 3em; }
		.bench { margin: 6px 0; }
	}

	/* A kit opens the editable roof inside the existing flight HUD.
	   Fit the entire deck on the same grid, including the tap targets. */
	.kit .bench {
		grid-template-columns: minmax(0, 1fr) clamp(240px, 29cqw, 320px);
		margin: 0;
		gap: 10px;
	}
	.kit .world { container-type: inline-size; overflow-y: hidden; }
	.zoom {
		position: absolute; bottom: 2px; right: 0; padding: 0 6px; min-height: 36px;
		font-size: 12px; background: var(--lunar-panel); border: 1px solid; border-color: var(--desktop-bevel);
	}
	.corners { display: contents; }
	.jump { display: none; }
	@media (max-width: 599px), (max-width: 959px) and (max-height: 520px) {
		.jump {
			display: block; position: absolute; left: 4px; bottom: 4px;
			padding: 4px 7px; min-height: 38px; font-size: 12px;
		}
		/* A long brief may put the deck's bottom edge below the replay bar. */
		.corners:has(> .jump) { display: block; position: sticky; bottom: 0; height: 0; }
		.corners:has(> .jump) .readout { bottom: 46px; }
	}
	.peer, .peer[aria-pressed] {
		position: absolute; transform: translate(-50%, -50%); width: calc(116 * var(--pitch));
		height: calc(128 * var(--pitch)); border: 0; background: transparent; padding: 0;
	}
	.peer span {
		position: absolute; left: 50%; bottom: 0; transform: translateX(-50%);
		color: var(--lunar-sand); font-size: 12px; padding: 4px 6px; white-space: nowrap;
		background: var(--lunar-inset); border: 1px solid currentColor; visibility: hidden;
	}
	.peer:is(:focus-visible, .choosing) span, .peer:not(.paired):hover span { visibility: visible; }
	.shipment {
		position: absolute; transform: translate(-50%, -50%); background: transparent;
		border: 0; padding: 0; min-width: 44px; white-space: nowrap;
	}
	.shipment span {
		display: inline-flex; gap: 2px; align-items: center; padding: 1px 3px; font-size: 11px; color: var(--lunar-light);
		background: var(--lunar-inset); border: 1px solid var(--lunar-edge);
	}
	.shipment:is(:focus-visible, :hover) span { color: var(--lunar-mint); border-color: currentColor; }
	.peer[aria-pressed=true] span, .indexLever.receiving span { color: var(--lunar-mint); background: var(--lunar-selected); }
	/* Leave both strands of the Postgres lead visible. Mount the index
	   beside the upper housing, above the pallet lift and dock. */
	.deck > .indexLever {
		width: clamp(70px, 142 * var(--pitch), 98px); height: auto; min-height: 44px;
		right: calc(100% - var(--store-x) + 82 * var(--pitch)); transform: translateY(-50%);
	}
	.deck > .indexLever span {
		white-space: normal; text-wrap: balance; padding: 3px 1px; line-height: 12px;
	}
	.indexLever {
		position: absolute; transform: translate(-50%, -50%); border: 0; padding: 0;
		width: 98px; height: 44px; background: transparent; color: var(--lunar-sand); font-size: 11px;
	}
	.indexLever span {
		display: block; background: var(--lunar-inset); border: 1px solid currentColor;
		padding: 5px 2px; white-space: nowrap;
	}
	.indexLever small {
		display: block; color: var(--lunar-muted); font-size: 10px; line-height: 14px;
		overflow: hidden; text-overflow: ellipsis;
	}
	.indexLever small.reading { color: var(--lunar-sand); }
	.indexLever.docked { right: 72px; bottom: 1px; transform: none; }
	.indexLever:hover span, .indexLever:focus-visible span { color: var(--lunar-light); }
	@media (max-width: 599px) {
		/* On the shortest screens this sticky row sits over the belt.
		   Leave the middle clear for the pallet and the installed SQL. */
		.sql .corners:has(> .jump) .readout { display: none; }
		.sql .corners:has(> .jump) .docked { right: 4px; bottom: 46px; width: 90px; }
	}
	.kit .deck {
		/* Only the external service view needs the air above the roof.
		   Preserve lift clearance and shift the whole interactive surface. */
		--fit-width: calc(100cqw / var(--native-width));
		--fit-height: calc(var(--available, 400px) / (var(--native-height) - 26));
		--pitch: var(--fit);
		--fit: max(var(--physical-pixel), round(nearest, 0.76px, var(--physical-pixel)),
			round(down, min(2.5px, var(--fit-width), var(--fit-height)), var(--physical-pixel)));
		--trim-top: calc(16 * var(--pitch));
		--trim-bottom: calc(10 * var(--pitch));
		margin-block: calc(-1 * var(--trim-top)) calc(-1 * var(--trim-bottom));
	}
	.integrated .closeUp {
		max-height: var(--available); overflow: auto; overscroll-behavior-x: contain;
	}
	.integrated .closeUp .deck {
		--pitch: calc(var(--fit) + var(--physical-pixel));
	}
	@container program (max-width: 650px) {
		.integrated .closeUp { max-height: min(60dvh, 530px); }
		/* Fit the whole open bank at a native pitch. Zoom opens the
		   larger, scrollable view for work on the sockets. */
		.integrated .deck {
			--fit: max(var(--physical-pixel), round(down, var(--fit-width), var(--physical-pixel)));
		}
	}
	.integrated .deck {
		--trim-top: 0px;
		--trim-bottom: 0px;
		--fit-height: calc(var(--available, 400px) / var(--native-height));
	}
	.editor {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		--icon-unit: max(var(--physical-pixel), round(down, 0.6px, var(--physical-pixel)));
	}
	.heading { display: flex; align-items: center; gap: var(--ui-seam); }
	.editor[hidden] { display: none; }
	.tray-reopen { display: flex; align-items: center; gap: 4px; justify-self: start; align-self: start; }
	.heading > span { margin-right: auto; }
	.heading button:is(.help, .rotate, .symbol) { display: grid; place-items: center; width: 30px; padding: 0; }
	.heading .rotate :global(svg) { transform: scaleX(-1); }
	.heading button { padding: 0 5px; min-height: 30px; font-size: 11px; }
	.editor button[aria-pressed=true] { color: white; background: var(--desktop-title); }
	.editor button:hover:not([aria-pressed=true]) { background: var(--lunar-inset); color: var(--desktop-title); }
	@container program (max-width: 650px) {
		.heading { background: transparent; }
		.heading button { background: var(--lunar-raised); }
	}
	@media (min-width: 560px) and (max-width: 959px) and (max-height: 520px) {
		.kit.integrated .bench { grid-template-columns: minmax(0, 1fr) clamp(224px, 29cqw, 320px); }
		.integrated .world, .integrated .editor {
			max-height: var(--available); overflow-y: auto; box-sizing: border-box;
		}
		.integrated .editor .tray { grid-template-columns: repeat(3, minmax(0, 1fr)); }
		.integrated .editor .tool { flex-direction: column; padding-block: 1px; }
		.integrated .editor footer { min-height: 0; }
	}
	.editor .tray, .editor .fit { grid-column: 1; grid-row: 2; }
	.editor .tray, .editor .fit div { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
	.editor .tray > :global(.help-tip:last-child) { grid-column: auto; }
	.editor .tray[hidden] { visibility: hidden; }
	.editor .tray:not([hidden]) { gap: 2px; margin: 2px 0; }
	.editor .fit { place-content: center stretch; }
	.editor .fit p { color: var(--lunar-sand); }
	.editor .fit button { padding: 5px; }
	.editor .fit .criterion {
		display: flex;
		align-items: center;
		font-size: 12px;
	}
	.criterion span { flex: 0 0 53px; text-align: left; color: var(--lunar-muted); }
	.editor .criterion button { flex: 1; min-width: 0; padding: 4px 1px; font-size: 12px; }
	.editor .criterion .fieldKey, .fieldKey.recover {
		display: flex; align-items: center; justify-content: center;
		cursor: grab; touch-action: none; user-select: none; padding: 0;
	}
	.fieldKey:active { cursor: grabbing; }
	.fieldKey.recover {
		flex-direction: column; flex: none; min-height: 44px; width: 52px;
		font-size: 10px; line-height: 12px; color: var(--lunar-sand); border-color: currentColor;
	}
	.fieldKey.recover i { margin-block: calc(-6 * var(--u)) calc(-5 * var(--u)); }
	.fieldKey i {
		--u: max(var(--physical-pixel), round(down, 1px, var(--physical-pixel)));
		width: calc(32 * var(--u)); height: calc(40 * var(--u));
		background: url('/machines/grid-cargo.png') calc(-32 * var(--u) * var(--frame)) 0 / auto 100% no-repeat;
		image-rendering: pixelated; pointer-events: none;
	}
	.editor .criterion .fieldKey[aria-pressed=true] { border-color: var(--lunar-mint); color: var(--lunar-mint); background: var(--lunar-selected); }
	@container program (max-width: 360px) {
		.editor .criterion .fieldKey { flex-direction: column; font-size: 10px; }
		.fieldKey i { margin-top: -5px; }
	}
	/* Keep the rack and the three rows of Call controls in the same space. */
	.catalog .tray { min-height: 144px; }
	.editor .tray.iconsOnly {
		min-height: 0;
		--icon-unit: max(var(--physical-pixel), round(down, 0.7px, var(--physical-pixel)));
	}
	.editor .iconsOnly .tool { overflow: hidden; }
	.editor .iconsOnly .tool canvas { flex-shrink: 0; pointer-events: none; }
	@container program (min-width: 651px) {
		.editor .tray.iconsOnly { grid-template-columns: repeat(3, minmax(0, 1fr)); }
	}
	.exits .swap { grid-column: span 3; }
	.catalog .fit .exits { grid-template-columns: repeat(4, minmax(0, 1fr)); }
	.catalog .exits button { font-size: 11px; padding-inline: 1px; }
	.editor .tool {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 3px;
		grid-column: auto;
		font-size: 11px;
		min-height: 46px;
		padding: 0;
	}
	.editor .tool canvas { width: calc(96 * var(--icon-unit)); max-width: none; margin: 0; }
	.editor footer { padding: 3px 5px; font-size: 12px; min-height: 2.4em; align-content: center; }
	@media(max-resolution: 1.75dppx) {
		.kit .bench { grid-template-columns: minmax(0, 1fr) 316px; }
		.editor .tray { grid-template-columns: repeat(3, minmax(0, 1fr)); }
		.editor .tool { flex-direction: column; }
	}
	@container program (max-width: 650px) {
		.kit .bench { grid-template-columns: minmax(0, 1fr); gap: 5px; }

		.editor .tray { grid-template-columns: repeat(3, minmax(0, 1fr)); }
		.editor .tool { flex-direction: column; }
		.editor footer { min-height: 2.5em; }
		.editor .fit div { grid-template-columns: repeat(4, minmax(0, 1fr)); }
		/* The active roof tab already names the view. Share the heading
		   with the drawing preview to keep the return tray in reach. */
		.editor .heading { grid-area: 1 / 1; justify-content: flex-end; padding: 0; }
		.editor .heading span { display: none; }
		.editor footer { grid-area: 1 / 1; margin-right: 56px; padding: 2px 4px; text-align: left; }
		.editor .tray { min-height: 0; margin-bottom: 0; }
		.editor .fit { margin-bottom: 6px; }
		@media (max-height: 720px) and (min-resolution: 1.75dppx) {
			/* Keep the same icons alongside the names on short phones. */
			.editor .tool { flex-direction: row; gap: 1px; font-size: 10px; }
		}
		@media (min-resolution: 1.8dppx) {
			.editor .tray { grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 2px; }
			/* The three-tile Call / SQL thumbnail needs the full canvas. */
			.editor .tray.iconsOnly {
				grid-template-columns: minmax(0, 1fr) minmax(calc(96 * var(--icon-unit) + 2px), 1fr) repeat(4, minmax(0, 1fr));
			}
			.editor .tool { flex-direction: column; font-size: 10px; gap: 1px; }
		}
	}
	/* Leave the settings and tickets in reach. The active roof tab already
	   names this area, so a compact editor needs just one heading. */
	.policies .editor footer { grid-row: 5; min-height: 3em; text-align: left; }
	.editor footer .miss { color: var(--lunar-coral); }
	:is(.sql, .policies) .editor footer { margin-block: 0; }
	@media (min-width: 960px) and (max-height: 740px) {
		.policies .editor:has(footer:not([hidden])) .heading { background: transparent; grid-area: 1 / 1; justify-content: flex-end; }
		.policies .editor:has(footer:not([hidden])) .heading span { display: none; }
		.policies .editor footer { grid-area: 1 / 1; margin-right: 62px; min-height: 0; align-self: center; padding: 0 0 5px; }
	}
	@media (max-width: 665px), (min-width: 560px) and (max-width: 959px) and (max-height: 520px) {

		:is(.sql, .policies) .heading { background: transparent; grid-area: 1 / 1; justify-content: flex-end; margin-bottom: 3px; }
		:is(.sql, .policies) .heading span { display: none; }
		:is(.sql, .policies) .editor footer {
			grid-area: 1 / 1; margin-right: 62px; min-height: 0; padding: 0 0 3px;
			text-align: left; align-self: center; line-height: 1.2;
		}
		:is(.sql, .policies) .tray, :is(.sql, .policies) .fit { min-height: 0; margin-bottom: 0; }
		.policies .editor .tool { min-height: 44px; padding-block: 1px; }
		.policies .editor footer { font-size: 11px; }
		/* Keep the rows against the roof even while editing SQL. The
		   fields stay in place when a run starts or a change resets it. */
		.sql .bench { row-gap: 1px; }
		.sql .editor { padding-top: 1px; }
		.sql .heading, .sql .editor footer { grid-row: 2; }
		.sql .editor .tray, .sql .editor .fit { grid-row: 3; }
	}
	@media (min-width: 560px) and (max-width: 959px) and (max-height: 520px) {
		/* Keep the peers above the editing surface in shot. Reserve the
		   same 48px socket width as portrait, then pan if necessary. */
		.integrated:is(.policies, .sql) .deck {
			--fit: max(round(up, 0.5px, var(--physical-pixel)),
				round(down, min(var(--fit-width), var(--fit-height)), var(--physical-pixel)));
		}
		@media (min-resolution: 1.8dppx) {
			.policies.integrated .editor .tray { grid-template-columns: repeat(6, minmax(44px, 1fr)); }
			.policies.integrated .editor .tool { flex-direction: column; font-size: 10px; }
		}
		:is(.sql, .policies).kit.integrated .bench { grid-template-columns: minmax(0, 1fr) clamp(284px, 39cqw, 332px); }
		:is(.sql, .policies) .editor { align-content: safe center; }
		:is(.sql, .policies) .editor .tray { gap: 2px; }
		:is(.sql, .policies) .editor .tool { padding-block: 0; gap: 1px; }
		.sql .editor .fit { min-width: 0; gap: 2px; }
		.sql .fit button { min-height: 36px; }
		.sql .editor .criterion button { font-size: 11px; }
		.sql .criterion span { flex-basis: 47px; }
		.sql .fieldKey i { --u: max(var(--physical-pixel), round(down, 0.8px, var(--physical-pixel))); }
	}
	@media (min-width: 960px) {
		/* Reserve both diagrams' width while fitting other modules too.
		   Opening the Filter shouldn't move the socket under the mouse. */
		.kit .bench.withFilter, .kit .bench.switchboard {
			--caption-space: 29px;
			--quadrant: calc(var(--inlet-x) * var(--art-unit) + var(--caption-space));
			grid-template-columns: minmax(0, 1fr) clamp(316px, 4 * var(--quadrant) + 20px, 368px);
		}
		.withFilter:not(.switchboard) .editor { width: min(100%, 316px); justify-self: end; }
		.editor { row-gap: var(--ui-seam); }
		.editor .tray:not([hidden]) { margin: 0; }
		.editor .fit { gap: var(--ui-gap); padding: var(--ui-gap); min-height: 0; }
		.editor .exits .swap { grid-column: auto; }
		.editor .fit button:not(.fieldKey) { min-height: 32px; padding: 2px; }
		.editor .fit .exits:has(.swap) { grid-template-columns: 2fr 1fr; }
		.editor footer { padding: var(--ui-gap); }
	}
	@media (min-width: 960px) and (pointer: fine) {
		.heading button { min-height: var(--ui-key-height); padding: var(--ui-key-padding); }
		.heading button:is(.help, .rotate, .symbol) { width: var(--ui-key-height); }
		.editor .fit button:not(.fieldKey) { min-height: var(--ui-key-height); padding: 1px 2px; }
		.editor .tool { min-height: var(--ui-tool-size); gap: var(--ui-seam); }
		.kit .zoom { display: grid; place-items: center; min-height: var(--ui-tool-size); min-width: var(--ui-tool-size); padding: 0; }
	}
</style>
