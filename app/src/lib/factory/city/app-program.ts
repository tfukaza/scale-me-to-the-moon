import { defaultRoof, type RoofSize } from '../../game/resources/node-program';
import { tileSize } from '../topology';
import { freeSiteSlot, type Layout, type Unit, type Role } from './network';
import type { Operation } from './operations';
import type { CityState } from './state';

/** Tickets and old checkpoints can still name the original request. A roof
 * has exactly one set of sockets per public endpoint, irrespective of the
 * sections requested or the storage selected by its Calls. */
export const legacyOperations = ['briefing', 'replica'] as const;
type LegacyOperation = (typeof legacyOperations)[number];
export type Endpoint = Exclude<Operation, LegacyOperation | 'private-report'>;
export function canonicalEndpoint(op: LegacyOperation): 'feed' | 'read';
export function canonicalEndpoint(op: Exclude<Operation, 'private-report'>): Endpoint;
export function canonicalEndpoint(op: Operation): Endpoint | 'private-report';
export function canonicalEndpoint(op: Operation) {
	return op === 'briefing' ? 'feed' : op === 'replica' ? 'read' : op;
}

const destinations: Record<Endpoint | 'private-report', Role> = {
	publish: 'writer', read: 'writer', checkout: 'writer', shorten: 'writer', redirect: 'writer',
	subscribe: 'chat', message: 'writer', feed: 'chat', 'linked-read': 'writer', 'linked-write': 'writer',
	search: 'index', location: 'writer', nearby: 'index', crawl: 'writer',
	play: 'object', upload: 'object', 'price-edit': 'writer', 'member-preview': 'object', 'private-report': 'analytics',
};
export const publicOperations: readonly Endpoint[] = (Object.keys(destinations) as (keyof typeof destinations)[])
	.filter((op): op is Endpoint => op !== 'private-report');

export function installedEndpoints(operations: readonly Operation[]): Endpoint[] {
	const enabled = new Set<Endpoint>();
	for (const op of operations) if (op !== 'private-report') enabled.add(canonicalEndpoint(op));
	return [...enabled];
}

/** Installed instructions. Availability and capacity are checked at each actual hop. */
export interface AppRoute {
	readonly enabled: boolean;
	readonly role: Role;
	readonly dataset?: string;
	readonly cache: boolean;
	readonly replicaShare: number;
	readonly fallback?: 'writer';
	readonly edge: boolean;
	readonly personalFeed?: boolean;
	readonly access?: 'price' | 'preview';
}

export function handles(unit: Unit, op: Operation) {
	if (op === 'private-report') return false;
	const endpoint = canonicalEndpoint(op);
	const fitted = unit.operations;
	return !fitted || fitted.includes(endpoint) || (endpoint === 'feed' && fitted.includes('briefing'))
		|| (endpoint === 'read' && fitted.includes('replica'));
}

export function datasetFor(state: CityState, op: Operation) {
	const endpoint = canonicalEndpoint(op);
	return state.owners?.[endpoint] ?? (endpoint === 'feed' ? state.owners?.briefing
		: endpoint === 'read' ? state.owners?.replica : undefined);
}

export function appRoute(unit: Unit, state: CityState, operation: Operation): AppRoute {
	const op = canonicalEndpoint(operation);
	const p = state.policy;
	const replicaShare = op === 'read' ? unit.replicaShare ?? (p.readReplica ? 100 : 0) : 0;
	const inbox = unit.feedSource === undefined ? p.push : unit.feedSource === 'inbox';
	return {
		enabled: handles(unit, op),
		personalFeed: op === 'feed' && !!state.layout.feedAudience,
		role: replicaShare === 100 ? 'reader' : op === 'feed' && !inbox ? 'writer' : destinations[op],
		dataset: datasetFor(state, op),
		cache: op === 'read' ? unit.cacheReads ?? p.cache : op === 'member-preview' && p.cache,
		replicaShare,
		fallback: op === 'read' && (unit.replicaShare ?? 0) > 0 ? 'writer' : undefined,
		edge: op === 'play' && (unit.cacheMedia ?? p.edge),
		access: op === 'price-edit' ? 'price' : op === 'member-preview' ? 'preview' : undefined,
	};
}

/** Fit just one handler. Preserve other handlers even when this load never calls them. */
export function setHandler(unit: Unit, op: Operation, enabled: boolean) {
	const installed = installedEndpoints(unit.operations ?? publicOperations);
	const endpoint = canonicalEndpoint(op);
	if (enabled && endpoint !== 'private-report' && !installed.includes(endpoint)) installed.push(endpoint);
	return enabled ? installed : installed.filter(item => item !== endpoint);
}

/** Starting equipment reserves the same physical clearance as a resized roof. */
export function fitRoofFootprint(layout: Layout, unit: Unit, size: RoofSize) {
	const site = layout.sites.find(item => item.id === unit.site)!;
	const position = {
		x: unit.x + (size.width - defaultRoof.width) * tileSize / 2,
		y: unit.y + (size.height - defaultRoof.height) * tileSize / 2,
	};
	const slot = freeSiteSlot(layout, site, unit.role, position, unit, size);
	if (!slot) throw new Error('The authored Node.js roof overlaps another building.');
	Object.assign(unit, slot, { roofSize: size });
}
