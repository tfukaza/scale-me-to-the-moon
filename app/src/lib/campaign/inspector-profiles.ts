import { equipment, toolkit, type Installation, type Installed, type Tool } from './equipment';
import { batches, dispatchPolicy } from './job-network';
import type { Dial, Tier } from './runtime';
import { capacityField, evictionEntries, policiesFor, recipeControl } from './workshop-design';
import { labProfiles, type ProfileField as Field, type ProfileFields as Profile } from './lab-profiles';
export { capacityField, recipeControl };

const scalable = new Set<Tool>(['app', 'db', 'replica', 'encode', 'render', 'worker', 'cache', 'dynamo', 'mysql']);
const levels = ['1', '2', '3', '4'];
const capacity: Dial = {
	key: capacityField,
	label: 'Capacity',
	choices: levels,
	choiceLabels: Object.fromEntries(levels.map((level) => [level, level + '×'])),
	help: '',
};

export function workshopTools(id: string, tier: Tier) {
	return labProfiles[id]?.tools ?? toolkit(tier);
}

const preferJobClass: Field = {
	key: 'preferred',
	available: (node) => dispatchPolicy(node.settings).discipline !== 'fifo',
};
const dispatch = ['discipline', preferJobClass];
const admission = ['capacity', 'overflow'];
const ordering = { key: 'ordering', label: 'Ordering' };
const webCapacity = [capacityField];
const authorRoute: Field = {
	key: 'author',
	available: (node, board) =>
		board.links.some(
			([from, to]) =>
				from === node.id &&
				board.nodes.some((peer) => peer.id === to && (peer.tool === 'cache' || peer.tool === 'replica')),
		),
};
const webServing = { app: [...webCapacity, authorRoute], db: webCapacity };
const midnightDrop = { ...webServing, db: [capacityField, 'maxConnections'], pool: ['connections'], cache: ['ttl', 'writes', 'flush'] };

export const inspectorProfiles: Readonly<Record<string, Profile>> = {
	'embedded-store': { app: ['destination'] },
	'primary-capacity': { ...webServing, cache: ['eviction'] },
	'connection-pool': { pool: ['connections', 'waitTimeout'] },
	'redis-hot-key': { ...webServing, cache: ['ttl', 'eviction', 'writes'] },
	'cache-eviction': { cache: [capacityField, 'eviction'] },
	'video-first-design': { app: webCapacity, db: webCapacity },
	'video-uploads': { app: webCapacity, db: webCapacity, encode: webCapacity },
	'video-viral': { app: webCapacity, db: webCapacity, encode: webCapacity },
	'video-views': { app: webCapacity, db: webCapacity, encode: webCapacity },
	'video-zone-failure': { app: [capacityField, 'site'], db: [capacityField, 'site'], replica: [capacityField, 'site'], cache: ['site'] },
	'video-debrief': { app: [capacityField, 'site'], db: [capacityField, 'site'], replica: [capacityField, 'site'], cache: ['site'], encode: webCapacity },
	'render-lane': { queue: ['lane'], render: [capacityField, 'first'] },
	'render-lending': { queue: ['lane'], render: [capacityField, 'first'] },
	'render-review': { queue: ['lane'], render: [capacityField, 'first'] },
	'watch-party': webServing,
	'wide-surge': midnightDrop,
	'oncall-alert': midnightDrop,
	'oncall-sale': midnightDrop,
	doorbusters: midnightDrop,
	'service-growth': {
		app: [capacityField, recipeControl('service-growth', 'launch')],
		db: webCapacity,
	},
	'fleet-planning': {
		app: [
			capacityField,
			{ key: recipeControl('warm-capacity', 'minimum'), label: 'Minimum warm instances' },
			recipeControl('warm-capacity', 'provision'),
			recipeControl('reserved-capacity', 'reserved'),
		],
	},
	'graceful-drain': { app: [capacityField, recipeControl('graceful-drain', 'remove')] },
	'worker-capacity': { queue: [...dispatch, ordering, ...admission], encode: webCapacity },
	'private-render': {},
	// Each Dispatch desk goal shows only the RabbitMQ control its story teaches.
	'priority-fairness': { queue: dispatch, worker: webCapacity },
	'keyed-order': { queue: [ordering], worker: webCapacity },
	'idempotent-writes': {
		queue: ['ack', 'deliveries', ordering, ...admission],
		worker: webCapacity,
		db: ['dedup'],
		mysql: ['dedup'],
	},
	'api-gateway': {
		gateway: [{
			key: recipeControl('api-gateway', 'route'),
			label: 'Forwarding policy',
			choiceLabels: { 'All traffic to blog': 'First connected service' },
		}],
		app: ['endpoint'],
	},
	'the-night-shift-policy': {
		app: [
			{
				key: 'read',
				choices: ['Anyone', 'Signed-in users', 'Report worker', 'Report worker for this resource', 'Nobody'],
			},
			{
				key: 'write',
				choices: ['Anyone', 'Signed-in users', 'Merchants', 'Report worker', 'Listing owner', 'Nobody'],
			},
		],
	},
	'ingress-rate-limit': { gateway: [recipeControl('ingress-rate-limit', 'limit')] },
	'last-seat-expiry': { mysql: ['check', 'owner', 'expiry'] },
	'chat-catch-up-ordered': { db: ['cursor', 'group', 'ordered'] },
	'chat-reconnect': { worker: ['resume'] },
	'late-audit': { log: ['storage'], worker: ['group', 'resume'] },
	'location-index': { index: ['resume'] },
	'search-index': { index: ['resume', 'duplicate'] },
	'transit-alerts': { ...webServing, cache: ['ttl', 'eviction', 'writes', 'flush'] },
	'ingress-failover': {},
	'replica-routing': {
		app: [capacityField, recipeControl('replica-routing', 'route')],
		db: webCapacity,
		replica: webCapacity,
	},
	'reader-failover': {},
	'remote-commit': { db: ['commit'] },
};

const failoverOverrides = {
	gateway: ['probe', 'misses', 'successes'],
	db: ['commit'],
	replica: ['promotion'],
};
const savedPolicies: Readonly<Record<string, Partial<Record<Tool, readonly string[]>>>> = {
	'primary-capacity': { cache: ['ttl'] },
	'watch-party': { cache: ['ttl', 'eviction'] },
	'transit-alerts': failoverOverrides,
	'ingress-failover': failoverOverrides,
	'reader-failover': failoverOverrides,
	'chat-reconnect': { log: ['storage'], worker: ['group'] },
	'location-index': { log: ['storage'] },
	'search-index': { log: ['storage'] },
};

export interface InspectorField {
	key: string;
	label: string;
	value: string;
	choices: readonly { value: string; label: string }[];
	unavailable: boolean;
}
export interface SavedSetting {
	key: string;
	label: string;
	value: string;
	reset: string;
}

export function inspectorSettings(
	id: string,
	tier: Tier,
	node: Installed,
	board: Installation,
	starterLevel = 1,
) {
	const policies = policiesFor(node.tool, tier);
	const full = [...(scalable.has(node.tool) ? [capacity] : []), ...policies];
	const definitions = new Map(full.map((dial) => [dial.key, dial]));
	if (id === 'cache-eviction' && node.tool === 'cache')
		definitions.set(capacityField, {
			...capacity,
			label: 'Cache entries',
			choiceLabels: Object.fromEntries(
				levels.map((level) => [
					level,
					evictionEntries(Number(level)) + ' entries · $' + equipment.cache.price * Number(level) + '/hr',
				]),
			),
		});
	const profile = labProfiles[id]?.fields ?? inspectorProfiles[id];
	if (!profile) throw new Error('Missing inspector profile for ' + id);
	const refs = profile[node.tool] ?? [];
	const editable: InspectorField[] = [];
	const saved = new Map<string, SavedSetting>();
	const jobClasses = batches[id] ? new Set(batches[id].jobs.map((job) => job.kind)) : undefined;
	for (const ref of refs) {
		const field = typeof ref === 'string' ? { key: ref } : ref;
		const dial = definitions.get(field.key);
		if (!dial) throw new Error('Unknown inspector policy ' + id + '/' + node.tool + '/' + field.key);
		if (field.available && !field.available(node, board)) continue;
		const value =
			field.key === capacityField ? String(node.level) : (node.settings[field.key] ?? dial.defaultWhenMissing ?? dial.choices[0]);
		const options =
			field.key === 'preferred' && profile && jobClasses
				? dial.choices.filter((choice) => choice === 'None' || jobClasses.has(choice))
				: (field.choices ?? dial.choices);
		editable.push({
			key: field.key,
			label: field.label ?? dial.label,
			value,
			choices: options.map((value) => ({
				value,
				label:
					field.choiceLabels?.[value] ??
					dial.choiceLabels?.[value] ??
					(field.key === 'preferred' && value !== 'HD' ? value[0].toUpperCase() + value.slice(1) : value),
			})),
			unavailable: !options.includes(value),
		});
	}
	for (const key of savedPolicies[id]?.[node.tool] ?? []) {
		const dial = definitions.get(key);
		if (!dial || node.settings[dial.key] === undefined || node.settings[dial.key] === dial.choices[0])
			continue;
		saved.set(dial.key, {
			key: dial.key,
			label: dial.label,
			value: dial.choiceLabels?.[node.settings[dial.key]] ?? node.settings[dial.key],
			reset: dial.choices[0],
		});
	}
	if (
		profile &&
		scalable.has(node.tool) &&
		node.level !== starterLevel &&
		!editable.some((field) => field.key === capacityField)
	)
		saved.set(capacityField, {
			key: capacityField,
			label: capacity.label,
			value: node.level + '×',
			reset: String(starterLevel),
		});
	return { editable, saved: [...saved.values()] };
}

export function setInspectorField(node: Installed, field: InspectorField, value: string) {
	if (!field.choices.some((choice) => choice.value === value)) return false;
	if (field.key === capacityField) node.level = Number(value);
	else node.settings[field.key] = value;
	return true;
}

export function resetSavedSetting(node: Installed, setting: SavedSetting) {
	if (setting.key === capacityField) node.level = Number(setting.reset);
	else delete node.settings[setting.key];
}
