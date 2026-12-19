import { clampPlacement, deckPlacement, suggestedCache } from '../isometric';
import {
	cableDirection, carriesReplies, deckBounds, extensionLength, footprintOccupied, footprintRadius, machineRadius, machines, tileSize, wireExplanation,
	type Board, type Connection, type Kind, type Machine,
} from '../topology';
import type { RouteInspection } from '../connections';
import { available, choices, command, find, id, optional, page, position, whole } from './tools';

type BuildKind = Exclude<Kind, 'client'>;
type Point = { x: number; y: number };

export function machine(board: Board, id: string) {
	return find(board.nodes.find(node => node.id === id), 'machine', id);
}

export function cable(board: Board, id: string) {
	return find(board.links.find(wire => (wire[2] ?? wire[0] + '>' + wire[1]) === id), 'cable', id);
}

export function replyCable(board: Board, id: string) {
	const [from, to] = cable(board, id);
	available(carriesReplies(machine(board, from), machine(board, to)), 'This cable has no return traffic control.');
}

export function validRouteEdit(node: Machine, view: RouteInspection | null, field: 'writerId' | 'sourceId', target: string) {
	available(field === 'writerId' ? ['app', 'cache'].includes(node.kind) : node.kind === 'replica',
		'This machine does not have that routing control.');
	available(view?.primaries.some(primary => primary.id === target),
		'Choose a storage target listed by the routing inspector.');
}

export function wireDetails([from, to, id, replies, rims]: Connection) {
	return { from, to, id: id ?? from + '>' + to, repliesBlocked: replies === 'block', rims };
}

export function deckView(board: Board, offset: number, limit: number) {
	return {
		bounds: deckBounds(board),
		extensionLength, tileSize,
		machines: page(board.nodes, offset, limit),
		cables: page(board.links.map(wireDetails), offset, limit),
		authorPrimary: board.authorPrimary,
		replicaShare: board.replicaShare,
	};
}

function pointOnDeck(board: Board, p: Point, moving?: string, kind?: Kind) {
	const node = moving && board.nodes.find(n => n.id === moving);
	const radius = node ? footprintRadius(node.kind, node.art) : kind ? footprintRadius(kind) : machineRadius;
	const bounds = deckBounds(board);
	const target = moving
		? p.x >= 0 && p.x <= bounds.width && p.y >= bounds.y && p.y <= bounds.y + bounds.height && clampPlacement(p, bounds, radius)
		: deckPlacement(p, bounds, radius);
	available(target && !footprintOccupied(board, target, moving, radius), 'Choose a free tile within the board bounds.');
	return target;
}

interface DeckActions {
	board: () => Board;
	kinds: readonly BuildKind[];
	check?: (action: 'place' | 'move' | 'wire' | 'reroute' | 'unwire' | 'resize' | 'remove' | 'undo') => void;
	suggestion?: (kind: Kind) => Point | undefined;
	place: (kind: Kind, position: Point) => Machine | null | undefined;
	move: (node: Machine, position: Point) => unknown;
	wire: (from: string, to: string, replace?: Connection) => unknown;
	unwire: (wire: Connection) => unknown;
	resize: (node: Machine, level: number) => unknown;
	remove: (node: Machine) => unknown;
	undo: () => unknown;
}

export function deckActions(actions: DeckActions) {
	function editable(id: string) {
		const node = machine(actions.board(), id);
		available(node.kind !== 'client' && !node.fixed, 'This machine is fixed to the floor.');
		return node;
	}

	function wire(from: string, to: string, replace?: Connection) {
		const before = actions.board();
		const [src, dst] = cableDirection(machine(before, from), machine(before, to));
		available(src !== dst, 'Choose two different endpoints.');
		available(actions.wire(from, to, replace), 'The connection is unavailable. Check for a duplicate cable or a guided wiring task.');
		const installed = actions.board().links.find(([a, b]) => a === src.id && b === dst.id);
		available(installed, 'The connection could not be installed.');
		const diagnostic = wireExplanation(actions.board(), src.id, dst.id);
		return { ...wireDetails(installed), ...(diagnostic && { diagnostic }) };
	}

	return {
		place: command('Place a machine on a free tile. Omit both coordinates to use the current tutorial or cache suggestion.', {
			kind: choices(actions.kinds), x: optional(position.x), y: optional(position.y),
		}, ({ kind, x, y }) => {
			actions.check?.('place');
			const board = actions.board();
			const suggestion = actions.suggestion?.(kind) ?? (kind === 'cache' ? suggestedCache : undefined);
			const chosen = x !== undefined && y !== undefined ? { x, y } : x === undefined && y === undefined ? suggestion : undefined;
			available(chosen, 'Provide both x and y in board coordinates.');
			const node = actions.place(kind, pointOnDeck(board, chosen, undefined, kind));
			available(node, `${machines[kind].name} cannot be placed in the current stage.`);
			return node;
		}),
		move: command('Move a machine to a free tile.', { id, ...position }, ({ id, x, y }) => {
			actions.check?.('move');
			const node = editable(id);
			actions.move(node, pointOnDeck(actions.board(), { x, y }, id));
			return node;
		}),
		wire: command('Install a cable between two machines.', { from: id, to: id }, ({ from, to }) => {
			actions.check?.('wire');
			return wire(from, to);
		}),
		reroute: command('Replace a cable with a new connection.', { id, from: id, to: id }, ({ id, from, to }) => {
			actions.check?.('reroute');
			return wire(from, to, cable(actions.board(), id));
		}),
		unwire: command('Remove a cable by its installation ID.', { id }, ({ id }) => {
			actions.check?.('unwire');
			actions.unwire(cable(actions.board(), id));
			return { id };
		}),
		resize: command('Set the equipment size.', { id, level: whole(1, 4) }, ({ id, level }) => {
			actions.check?.('resize');
			const node = editable(id);
			if (node.level !== level) actions.resize(node, level);
			return node;
		}),
		remove: command('Remove installed equipment and its connections.', { id }, ({ id }) => {
			actions.check?.('remove');
			actions.remove(editable(id));
			return { id };
		}),
		undo: command('Undo the most recent available construction edit.', {}, () => {
			actions.check?.('undo');
			actions.undo();
		}),
	};
}
