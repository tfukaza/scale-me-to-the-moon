import { fabricBranches } from '../pallet/works/cable-key';
import { polylineLength, type Point } from '../game/polyline';
import { cableColors } from './cable-colors';
import { raisedCable, socketRise } from './floor-cable';
import { cablePaths, footprintOf, pickRim, project, rimPoint, rimSides, unproject, type CableNode, type CableWalls } from './isometric';
import { platformAt, tileSize, type Board, type Connection, type deckBounds, type PlatformBounds } from './topology';

export interface FabricPanel extends Point { id: string }
export interface FabricPass extends FabricPanel { fraction: number }
export interface FabricFlight { pts: Point[]; length: number; panelPasses: FabricPass[] }
type PhysicalRun = { id: string; members: readonly string[] };

export function buildingCableRuns(selected: string, logical: Iterable<string>, physical?: readonly PhysicalRun[]) {
	const incident = (id: string) => id.startsWith(selected + '>') || id.endsWith('>' + selected);
	const circuits = new Set<string>();
	for (const id of logical) if (incident(id)) circuits.add(id);
	if (!physical) return circuits;
	return new Set(physical.filter(run => incident(run.id) || run.members.some(id => circuits.has(id))).map(run => run.id));
}

interface Segment { id: string; from: string; backwards: boolean }
interface Circuit { segments: Segment[]; outbound?: Segment[]; returning?: Segment[] }
const pairKey = (a: string, b: string) => a < b ? a + '>' + b : b + '>' + a;
const distance = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const panelRadius = tileSize;

/** A floor circuit can share a jacket or pass through Fabric without adding
 * devices, calls, capacity or time to the installed service topology. */
export function fabricFloor(board: Board, nodes: ReadonlyMap<string, CableNode>, bounds: ReturnType<typeof deckBounds>) {
	const equipment = new Map(nodes);
	const panels: FabricPanel[] = [];
	const sites = board.platforms ?? [bounds];
	const placed = [...nodes.values()].map(footprintOf);
	const siteOf = new Map([...nodes.values()].map(n => [n.id, platformAt(sites, n)]));
	const wires = new Map<string, Connection>();
	const thick = new Set<string>();
	const uses = new Map<string, Set<string>>();
	const circuits = new Map<string, Circuit>();
	const plannedWAN = new Set(board.fabricWAN);
	const wan = new Map<string, Connection>();
	const siteKey = (a: PlatformBounds, b: PlatformBounds) => pairKey(String(sites.indexOf(a)), String(sites.indexOf(b)));
	for (const link of board.links) {
		const a = siteOf.get(link[0]), b = siteOf.get(link[1]);
		if (a && b && a !== b && link[2] && plannedWAN.has(link[2])) wan.set(siteKey(a, b), link);
	}
	const remote = new Map<string, Set<string>>();
	function registerRemote(port: string, house: string) {
		const houses = remote.get(port) ?? new Set<string>();
		houses.add(house);
		remote.set(port, houses);
	}
	function throughWAN(link: Connection) {
		const a = siteOf.get(link[0]), b = siteOf.get(link[1]);
		if (!a || !b || a === b || link[2] && plannedWAN.has(link[2])) return;
		const trunk = wan.get(siteKey(a, b));
		if (!trunk) return;
		return siteOf.get(trunk[0]) === a ? [trunk[0], trunk[1]] as const : [trunk[1], trunk[0]] as const;
	}
	for (const link of board.links) {
		const ports = throughWAN(link);
		if (!ports) continue;
		registerRemote(ports[0], link[0]);
		registerRemote(ports[1], link[1]);
	}
	function fit(owner: string, peers: readonly string[]) {
		const house = equipment.get(owner), deck = siteOf.get(owner);
		if (!house || !deck) return;
		let best: Point | undefined, cost = Infinity;
		// Dense application banks can have several consecutive rows with no
		// room for a chassis and its sockets. Try the next service aisle.
		const reach = 15;
		for (let dx = -reach; dx <= reach; dx++) for (let dy = -reach; dy <= reach; dy++) {
			const p = {
				x: deck.x + (Math.round((house.x - deck.x) / tileSize) + dx) * tileSize,
				y: deck.y + (Math.round((house.y - deck.y) / tileSize) + dy) * tileSize,
			};
			const r = panelRadius + tileSize / 2;
			if (p.x - r < deck.x || p.x + r > deck.x + deck.width || p.y - r < deck.y || p.y + r > deck.y + deck.height) continue;
			if (placed.some(b => p.x + r > b.left && p.x - r < b.right && p.y + r > b.top && p.y - r < b.bottom)) continue;
			const travel = distance(house, p) * 1.5 + peers.reduce((sum, id) => sum + distance(equipment.get(id)!, p), 0) / peers.length;
			if (travel < cost) { cost = travel; best = p; }
		}
		if (!best) return;
		const id = '@fabric-' + panels.length;
		const node: CableNode = { ...best, id, kind: 'primary', span: { width: 2 * tileSize, height: 2 * tileSize } };
		equipment.set(id, node);
		placed.push(footprintOf(node));
		panels.push({ ...project(best), id });
		return id;
	}
	const localPanels = new Map<string, string>();
	const remotePanels = new Map<string, string>();
	function cluster(owner: string, neighbors: Set<string>, assign: (peer: string, panel: string) => void, limit: number) {
		const here = equipment.get(owner)!;
		const peers = [...neighbors].sort((a, b) => distance(equipment.get(a)!, here) - distance(equipment.get(b)!, here) || a.localeCompare(b));
		for (let i = 0; i < peers.length - 1 && i / fabricBranches < limit; i += fabricBranches) {
			const group = peers.slice(i, i + fabricBranches);
			const panel = fit(owner, group);
			if (panel) for (const peer of group) assign(peer, panel);
		}
	}
	for (const [port, houses] of remote) cluster(port, houses, (peer, panel) => remotePanels.set(pairKey(port, peer), panel), Infinity);
	// A bank of stores wired to the same applications needs one lead per
	// building. Its parallel logical links can all use the same Fabric trunk.
	const readers = new Map<string, string[]>();
	for (const [from, to] of board.links) {
		if (nodes.get(from)?.kind !== 'app' || nodes.get(to)?.kind !== 'primary' || siteOf.get(from) !== siteOf.get(to)) continue;
		const apps = readers.get(to) ?? [];
		apps.push(from);
		readers.set(to, apps);
	}
	const banks = new Map<string, { apps: string[]; stores: string[] }>();
	for (const [store, apps] of readers) {
		if (apps.length < 6) continue;
		const key = apps.sort().join('>');
		const bank = banks.get(key) ?? { apps, stores: [] };
		bank.stores.push(store);
		banks.set(key, bank);
	}
	const trunks = new Map<string, { appPanel: string; storePanel: string }>();
	for (const { apps, stores } of banks.values()) {
		if (stores.length < 2) continue;
		const count = Math.ceil(apps.length / fabricBranches);
		if (count + stores.length > fabricBranches + 1) continue;
		const panel = fit(stores[Math.floor(stores.length / 2)], stores);
		if (!panel) continue;
		const ordered = apps.slice().sort((a, b) => equipment.get(a)!.y - equipment.get(b)!.y || equipment.get(a)!.x - equipment.get(b)!.x);
		for (let i = 0; i < count; i++) {
			const group = ordered.slice(Math.floor(i * apps.length / count), Math.floor((i + 1) * apps.length / count));
			const hub = fit(group[Math.floor(group.length / 2)], group);
			if (!hub) continue;
			thick.add(pairKey(hub, panel));
			for (const host of group) for (const store of stores)
				trunks.set(pairKey(host, store), { appPanel: hub, storePanel: panel });
		}
		if (panels.at(-1)?.id === panel) {
			panels.pop();
			placed.pop();
			equipment.delete(panel);
		}
	}
	const groups = new Map<string, Set<string>>();
	for (const [a, b] of board.links) {
		if (!nodes.has(a) || !nodes.has(b) || siteOf.get(a) !== siteOf.get(b) || trunks.has(pairKey(a, b))) continue;
		for (const [owner, peer] of [[a, b], [b, a]]) {
			const connected = groups.get(owner) ?? new Set<string>();
			connected.add(peer);
			groups.set(owner, connected);
		}
	}
	for (const [owner, neighbors] of [...groups].sort(([a, peers], [b, other]) => other.size - peers.size || a.localeCompare(b))) {
		const open = new Set([...neighbors].filter(peer => !localPanels.has(pairKey(owner, peer))));
		if (open.size < 11) continue;
		cluster(owner, open, (peer, panel) => localPanels.set(pairKey(owner, peer), panel), 1);
	}
	function segment(from: string, to: string, member: string, rims?: Connection[4]): Segment {
		const id = pairKey(from, to);
		const wire = wires.get(id);
		if (wire) {
			if (rims) wire[4] = { ...rims, ...wire[4] };
		} else wires.set(id, [from, to, undefined, undefined, rims]);
		const members = uses.get(id) ?? new Set<string>();
		members.add(member);
		uses.set(id, members);
		return { id, from, backwards: !!wire && wire[0] !== from };
	}
	function localLeg(from: string, to: string, member: string, panel?: string, rims?: Connection[4]) {
		return !panel ? [segment(from, to, member, rims)]
			: [segment(from, panel, member, rims), segment(panel, to, member, rims)];
	}
	for (const link of board.links) {
		const [from, to, , , rims] = link;
		if (!nodes.has(from) || !nodes.has(to)) continue;
		const id = from + '>' + to;
		const ports = throughWAN(link);
		if (ports) {
			const [start, end] = ports;
			const returning = localLeg(from, start, id, remotePanels.get(pairKey(from, start)), rims);
			const outbound = localLeg(end, to, id, remotePanels.get(pairKey(end, to)), rims);
			circuits.set(id, { segments: [...returning, segment(start, end, id), ...outbound], outbound, returning });
		} else {
			const key = pairKey(from, to);
			const trunk = trunks.get(key);
			if (trunk) {
				const [a, b] = nodes.get(from)?.kind === 'app' ? [trunk.appPanel, trunk.storePanel] : [trunk.storePanel, trunk.appPanel];
				circuits.set(id, { segments: [segment(from, a, id, rims), segment(a, b, id), segment(b, to, id, rims)] });
			} else circuits.set(id, { segments: localLeg(from, to, id, localPanels.get(key), rims) });
		}
	}
	for (const { id } of panels) {
		const panel = equipment.get(id)!;
		const sockets = rimSides.flatMap(side => [-tileSize / 2, 0, tileSize / 2].map(offset => ({ side, offset })));
		const connected = [...wires.values()].filter(([a, b]) => a === id || b === id);
		for (const wire of connected) {
			const peer = equipment.get(wire[0] === id ? wire[1] : wire[0])!;
			const face = pickRim(panel, panelRadius, peer).side;
			sockets.sort((a, b) => (Number(b.side === face) - Number(a.side === face)) * tileSize +
				distance(rimPoint(panel, panelRadius, a), peer) - distance(rimPoint(panel, panelRadius, b), peer));
			wire[4] = { ...wire[4], [id]: sockets.shift()! };
		}
	}
	const widePaths = new Set([...thick].map(key => {
		const [a, b] = wires.get(key)!;
		return a + '>' + b;
	}));
	const walls = new Map<string, CableWalls>();
	const routed = cablePaths([...wires.values()], equipment, bounds, widePaths, walls);
	const colors = cableColors(routed);
	const ids = [...wires.keys()];
	const keys = [...wires.values()].map(([a, b]) => a + '>' + b);
	const physical = new Map(ids.map((id, i) => {
		const pts = routed.get(keys[i])!;
		return [id, { pts, id: keys[i], walls: walls.get(keys[i]), jacket: colors.get(keys[i]), members: [...uses.get(id)!], fabric: thick.has(id) }] as const;
	}));
	const panelById = new Map(panels.map(panel => [panel.id, panel]));
	function passage(pts: Point[], panel: FabricPanel): FabricPass {
		const core = raisedCable(pts);
		let distance = Infinity, nearest = 0, walked = 0;
		const y = panel.y - socketRise;
		for (let i = 1; i < core.pts.length; i++) {
			const a = core.pts[i - 1], b = core.pts[i];
			const dx = b.x - a.x, dy = b.y - a.y;
			const length = Math.abs(dx) + Math.abs(dy);
			if (!length) continue;
			const t = Math.max(0, Math.min(1, ((panel.x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
			const offset = (panel.x - a.x - dx * t) ** 2 + (y - a.y - dy * t) ** 2;
			if (offset < distance) {
				distance = offset;
				nearest = walked + length * t;
			}
			walked += length;
		}
		return { ...panel, fraction: nearest / core.length };
	}
	function flight(segments: Segment[]): FabricFlight {
		const pts: Point[] = [];
		const panelPasses: FabricPanel[] = [];
		function join(a: Point, b: Point) {
			if (a.x === b.x && a.y === b.y) return;
			const start = unproject(a), end = unproject(b);
			if (Math.abs(start.x - end.x) > 0.001 && Math.abs(start.y - end.y) > 0.001)
				pts.push(project({ x: start.x, y: end.y }));
		}
		for (const { id, from, backwards } of segments) {
			const points = physical.get(id)!.pts;
			const start = backwards ? points.at(-1)! : points[0];
			const last = pts.at(-1);
			if (last) {
				const panel = panelById.get(from);
				if (panel) {
					// The socket pair joins at the shutter's optical lattice.
					join(last, panel);
					pts.push(panel);
					join(panel, start);
					panelPasses.push(panel);
				} else join(last, start);
			}
			for (let i = 0; i < points.length; i++) {
				const p = points[backwards ? points.length - 1 - i : i], prior = pts.at(-1);
				if (!prior || prior.x !== p.x || prior.y !== p.y) pts.push(p);
			}
		}
		return { pts, length: polylineLength(pts), panelPasses: panelPasses.map(panel => passage(pts, panel)) };
	}
	const flights = new Map([...circuits].map(([id, circuit]) => [id, flight(circuit.segments)]));
	const paths = new Map([...flights].map(([id, path]) => [id, path.pts]));
	const tails = new Map([...circuits].flatMap(([id, c]) => c.outbound && c.returning
		? [[id, { outbound: flight(c.outbound), returning: flight(c.returning) }] as const] : []));
	return { paths, flights, tails, physical: [...physical.values()], panels };
}
