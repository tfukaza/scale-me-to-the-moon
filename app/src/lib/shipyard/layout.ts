import { fabricBranches } from '../pallet/works/cable-key';
import type { LineHost, LineProgram, ReadRoute } from '../game/infrastructure/service-line';
import type { Cell } from '../game/infrastructure/plan';
import { buildingDef, type BuildingType } from '../game/placeables/catalog';

export const berth = 4;
export const width = 34,
	height = 26,
	capacity = 256;
export const key = (x: number, y: number) => y * width + x;
export const cell = (id: number) => ({ x: id % width, y: Math.floor(id / width) });
export const source = key(16, 0);
export const database = key(15, 1);
export const replica = key(17, 3);
export const replicaCode = 12;
export const centerTile = key(16, 13);
// Each table now fits in its own berth, including its socket.
export const foundations = [database, replica];
export const fixtureAt = (id: number) => id === source || id === database || id === replica;
// The existing save format has a single settings word at the archive
// address. Keep the four old TTL values intact, including automatic failover
// for legacy installations. New layouts explicitly bind each template.
// The archive itself never chooses the caller's route.
export const ages = [0, 1000, 5000, 30000] as const;
const archive = 8;
const programBase = replicaCode + 1;
const routes: readonly ReadRoute[] = [
	{ first: 'db' },
	{ first: 'replica' },
	{ first: 'db', fallback: 'replica' },
	{ first: 'replica', fallback: 'db' },
];
export type Service = keyof LineProgram;
export type Age = (typeof ages)[number];
export type Installed = Record<Service, ReadRoute & { maxAgeMs: Age }>;
// Low digits keep renderer TTL and both original routes. Older saves
// have a zero high digit, so the API still starts without local RAM.
const pairs = routes.length * routes.length;
// Each pair of bits holds one fitting for the API and renderer.
// Existing codes remain identical with round robin off.
const settings = pairs * ages.length;
const programs = settings * 16;
export function readProgram(plan: Layout): Installed {
	const value = plan[database] - programBase;
	if (value < 0) {
		const legacy = routes[plan[replica] ? 2 : 0];
		return { api: { ...legacy, maxAgeMs: 0 }, render: { ...legacy, maxAgeMs: maxAge(plan) } };
	}
	const code = Math.floor(value / ages.length);
	return {
		api: {
			...routes[code % routes.length],
			maxAgeMs: ages[Math.floor((code % settings) / pairs)],
			coalesce: !!(Math.floor(code / settings) & 1),
			balance: !!(Math.floor(code / settings) & 4),
		},
		render: {
			...routes[Math.floor((code % pairs) / routes.length)],
			maxAgeMs: maxAge(plan),
			coalesce: !!(Math.floor(code / settings) & 2),
			balance: !!(Math.floor(code / settings) & 8),
		},
	};
}
function binding(route: ReadRoute) {
	const code = routes.findIndex(
		(option) => option.first === route.first && option.fallback === route.fallback,
	);
	if (route.balance && !route.fallback) throw new Error('Splitting reads requires two different readers');
	if (code < 0) throw new Error('A fallback requires a different service');
	return code;
}
export function deploy(plan: Layout, program: LineProgram) {
	const api = ages.findIndex((age) => age === (program.api.maxAgeMs ?? 0));
	const render = ages.findIndex((age) => age === (program.render.maxAgeMs ?? maxAge(plan)));
	if (api < 0 || render < 0) throw new Error('Unknown memory lifetime');
	const clips = Number(!!program.api.coalesce) + 2 * Number(!!program.render.coalesce);
	const split = Number(!!program.api.balance) + 2 * Number(!!program.render.balance);
	const code = binding(program.api) + routes.length * binding(program.render) +
		pairs * api + settings * (clips + 4 * split);
	return plan.with(database, programBase + code * ages.length + render);
}
export function maxAge(plan: Layout) {
	const value = plan[database];
	return ages[value < programBase ? value - archive : (value - programBase) % ages.length];
}
export const setAge = (plan: Layout, age: (typeof ages)[number]) =>
	plan.with(database, plan[database] - ages.indexOf(maxAge(plan)) + ages.indexOf(age));
export const fits = (x: number, y: number) => x >= 0 && x < width && y >= 0 && y < height;
export const zone = (x: number) => (x < 16 ? 'A' : 'B');
const directions = [
	[1, 0],
	[0, 1],
	[-1, 0],
	[0, -1],
];
const neighbors = Array.from({ length: width * height }, (_, i) => {
	const { x, y } = cell(i);
	return directions.map(([dx, dy]) => (fits(x + dx, y + dy) ? key(x + dx, y + dy) : -1));
});

export type Lease = LineHost['lease'];
export type Tool = 'panel' | 'fiber' | 'look' | 'bank' | 'api' | 'render' | 'cable' | 'remove';
export type Layout = readonly number[];
const leases: Lease[] = ['warm', 'reserved', 'elastic'];
export const cable = 1;
export const panel = -1;
export const trunk = (n: number) => n === cable || n === panel;
// The high word stores the explicit optical patch. Keeping it on the
// host makes removing or reassigning a lead a single undoable edit.
// The low word also leaves room for all archive program settings.
const word = 8192;
export const terminal = (n: number) => n >= word ? Math.floor(n / word) - 1 : -1;
const patch = (n: number, id: number) => n % word + word * (id + 1);
export const feedPanel = (id: number, n: number) =>
	id === database || id === replica ? source : terminal(n);

export const role = (n: number) =>
	n === replicaCode ? 'replica' : n % word >= archive ? 'db' : n % 2 === 0 ? 'api' : 'render';
/** The catalog building each shipyard role is. */
export const hostType = {
	api: 'api-host', render: 'renderer-host', db: 'postgresql', replica: 'postgresql-replica',
} as const satisfies Record<ReturnType<typeof role>, BuildingType>;
/** Width of a database foundation, in deck tiles, from the catalog. */
export const vaultTiles = buildingDef(hostType.db).footprint.tiles;
export const rental = (n: number) => (n % word >= archive ? 'warm' : leases[Math.floor((n % word - 2) / 2)]);
const machine = (name: LineHost['role'], lease: Lease) =>
	2 + 2 * leases.indexOf(lease) + Number(name === 'render');

function validProgram(n: number) {
	if (n < programBase) return n >= archive && n < archive + ages.length;
	const code = Math.floor((n - programBase) / ages.length);
	if (code >= programs) return false;
	const flags = Math.floor(code / settings);
	return (!(flags & 4) || !!routes[code % routes.length].fallback) &&
		(!(flags & 8) || !!routes[Math.floor((code % pairs) / routes.length)].fallback);
}

export function valid(value: unknown): value is Layout {
	return (
		Array.isArray(value) &&
		value.length === width * height &&
		trunk(value[source]) &&
		value.every(
			(n, i) =>
				Number.isInteger(n) &&
				(i === database
					? validProgram(n)
					: i === replica
						? n === 0 || n === replicaCode
						: (n >= 0 && n < archive) || (value[source] === panel &&
								(n === panel || (n >= word && n % word > cable && n % word < archive &&
									value[terminal(n)] === panel)))),
		) &&
		value.filter((n) => n > cable).length <= capacity &&
		!occupancy(value).some((count, id) => count > capacityAt(value, id))
	);
}

export const loadable = valid;

// Keep the standby's fixed patch free even before the table is leased.
const capacityAt = (plan: Layout, id: number) =>
	fabricBranches - Number(id === source && !plan[replica]);
function occupancy(plan: Layout) {
	const used = new Uint16Array(plan.length);
	for (let i = 0; i < plan.length; i++) {
		if (plan[i] <= cable) continue;
		const target = feedPanel(i, plan[i]);
		if (target >= 0) used[target]++;
	}
	return used;
}

// Old decks used adjacency. Convert only those saves, once, keeping
// each lead on its old connected component. New builds never infer leads.
export function fitFoundations(old: Layout): Layout {
	if (old[source] !== cable) return old;
	const plan = old.slice();
	plan[source] = panel;
	const used = occupancy(plan);
	for (let i = 0; i < plan.length; i++) {
		if (plan[i] <= cable || i === database || i === replica) continue;
		const lead = neighbors[i].find(j => trunk(plan[j]));
		if (lead === undefined) continue;
		const targets = new Set([lead]);
		for (const id of targets) {
			if (plan[id] === panel && used[id] < capacityAt(plan, id)) {
				plan[i] = patch(plan[i], id);
				used[id]++;
				break;
			}
			if (targets.size <= 9) for (const n of neighbors[id]) if (n >= 0 && trunk(plan[n])) targets.add(n);
		}
		if (terminal(plan[i]) < 0) {
			plan[lead] = panel;
			plan[i] = patch(plan[i], lead);
			used[lead]++;
		}
	}
	return plan;
}

export interface Stroke {
	tool: Tool;
	lease: Lease;
	from: Cell;
	to: Cell;
	/** Optional trunk extension for stamping a new row. */
	lead?: Cell;
}

/** Snap to a deck axis. A tap stamps one pair. The cable brush can turn
 * a corner in one stroke. Nothing can accidentally bulldoze a building. */
export function paint(before: Layout, { tool, lease, from, to, lead }: Stroke) {
	const plan = before.slice();
	const change = new Set<number>();
	const dx = to.x - from.x,
		dy = to.y - from.y;
	const across = Math.abs(dx) >= Math.abs(dy);
	const length = Math.max(Math.abs(dx), Math.abs(dy));
	const step = Math.sign(across ? dx : dy);
	const used = occupancy(before);
	let issue = '';
	function set(id: number, part: number) {
		if (part === plan[id]) return;
		change.add(id);
		plan[id] = part;
	}
	function put(x: number, y: number, part: number) {
		const id = key(x, y);
		if (!fits(x, y) || fixtureAt(id) || plan[id] === part) return;
		if (part === 0) {
			if (plan[id] === panel) {
				for (let i = 0; i < plan.length; i++) if (terminal(plan[i]) === id) set(i, patch(plan[i], -1));
			}
		} else if (part === panel) {
			if (plan[id] > cable) return;
		} else if (part === cable || tool === 'bank') {
			if (plan[id]) return;
		} else {
			if (trunk(plan[id])) return;
			part = patch(part, terminal(plan[id]));
		}
		set(id, part);
	}
	if (lead) {
		for (let y = lead.y; y <= from.y; y++) put(lead.x, y, cable);
	}
	const row: number[] = [];
	for (let i = 0; i <= length; i++) {
		const x = from.x + (across ? i * step : 0);
		const y = from.y + (across ? 0 : i * step);
		if (tool === 'bank') {
			if (!fits(x, y) || fixtureAt(key(x, y)) || plan[key(x, y)]) continue;
			put(x, y, cable);
			row.push(key(x, y));
		} else if (tool === 'api' || tool === 'render') put(x, y, machine(tool, lease));
		else if (tool === 'cable' || tool === 'remove') put(x, y, tool === 'remove' ? 0 : cable);
	}
	// Each bank lays ordinary fibers to a common panel. The panel, not
	// any host, branches the fabric. Leave the trunk between banks bare.
	const pairs = Math.floor(fabricBranches / 2);
	const block = row.length ? Math.ceil(row.length / Math.ceil(row.length / pairs)) : 1;
	for (let i = 0; i < row.length; i += block) {
		const group = row.slice(i, i + block);
		const hub = group[Math.floor(group.length / 2)];
		set(hub, panel);
		for (const id of group) {
			const { x, y } = cell(id);
			put(x - Number(!across), y - Number(across), patch(machine('api', lease), hub));
			put(x + Number(!across), y + Number(across), patch(machine('render', lease), hub));
		}
	}
	if (tool === 'panel') put(to.x, to.y, panel);
	if (tool === 'fiber') {
		const a = key(from.x, from.y), b = key(to.x, to.y);
		const hub = plan[a] === panel ? a : b, host = hub === a ? b : a;
		if (plan[hub] !== panel || plan[host] <= cable || fixtureAt(host))
			issue = 'Choose a host and a Fabric panel';
		else if (terminal(plan[host]) === hub) set(host, patch(plan[host], -1));
		else if (used[hub] >= capacityAt(plan, hub)) issue = 'Panel full · Place another panel on the trunk';
		else set(host, patch(plan[host], hub));
	}
	if (tool === 'cable') {
		for (let i = 1; i <= Math.min(Math.abs(dx), Math.abs(dy)); i++)
			put(across ? to.x : from.x + i * Math.sign(dx), across ? from.y + i * Math.sign(dy) : to.y, cable);
	}
	let count = 0;
	for (const n of plan) if (n > cable) count++;
	return { plan, change, count, issue };
}

/** Connected cable tiles form a LAN. Hosts are endpoints, never routers.
 * The forwarding forest is rooted at the public uplink. A local call uses
 * the nearest common switch, not a detour through a management service. */
export function wire(layout: Layout) {
	const plan = fitFoundations(layout);
	const parent = new Int16Array(plan.length).fill(-1);
	const depth = new Int16Array(plan.length);
	const queue = [source];
	parent[source] = source;
	for (let i = 0; i < queue.length; i++) {
		const id = queue[i];
		for (const next of neighbors[id]) {
			if (!trunk(plan[next]) || parent[next] !== -1) continue;
			parent[next] = id;
			depth[next] = depth[id] + 1;
			queue.push(next);
		}
	}
	const hosts: LineHost[] = [];
	const index = new Int16Array(plan.length).fill(-1);
	const ports = new Uint8Array(plan.length);
	let detached = 0,
		apis = 0,
		renders = 0,
		firstDetached = -1;
	for (let id = 0; id < plan.length; id++) {
		if (!plan[id]) continue;
		if (trunk(plan[id])) {
			for (const [j, next] of neighbors[id].entries())
				if (trunk(plan[next])) ports[id] |= 1 << j;
			continue;
		}
		const target = feedPanel(id, plan[id]);
		if (plan[target] === panel && parent[target] >= 0) {
			parent[id] = target;
			depth[id] = depth[target] + 1;
		}
		if (parent[id] < 0) {
			if (!detached) firstDetached = id;
			detached++;
			continue;
		}
		const { x, y } = cell(id);
		index[id] = hosts.length;
		const kind = role(plan[id]);
		if (kind === 'api') apis++;
		if (kind === 'render') renders++;
		hosts.push({ id: String(id), x, y, zone: zone(x), role: kind, lease: rental(plan[id]) });
	}
	const path = (a: number, b: number) => {
		if (!(parent[a] >= 0 && parent[b] >= 0)) return [];
		// These last tiles extend the glass inside one measured network hop.
		const head: number[] = [], tail: number[] = [];
		while (a !== b) {
			if (depth[a] >= depth[b]) {
				head.push(a);
				a = parent[a];
			} else {
				tail.push(b);
				b = parent[b];
			}
		}
		return head.concat(a, tail.reverse());
	};
	return { plan, hosts, used: occupancy(plan), ports, index, detached, firstDetached, apis, renders, parent, path };
}
export type Wiring = ReturnType<typeof wire>;

export function emptyDeck() {
	const plan = Array<number>(width * height).fill(0);
	plan[source] = panel;
	plan[database] = programBase;
	return plan;
}

export function starter(connected = false) {
	const plate = paint(emptyDeck(), {
		tool: 'cable',
		lease: 'warm',
		from: cell(source),
		to: { x: 16, y: 5 },
	}).plan;
	if (!connected) plate[key(16, 3)] = 0;
	plate[key(16, 5)] = panel;
	plate[key(17, 5)] = patch(machine('api', 'warm'), key(16, 5));
	return plate;
}
