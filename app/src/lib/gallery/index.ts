import { factory } from './factory';
import { works } from './works';
import { cargo, modules, cargoImages } from './parts';
import { yard } from './yard';
import type { Entry, Group } from './types';

export const groups: readonly Group[] = [
	'Compute',
	'Storage',
	'Network',
	'Workers',
	'Modules',
	'Parts',
	'Cargo',
	'Infrastructure',
];
const featured = [
	'works-platform',
	'works-pg',
	'works-fiber',
	'pod-template',
	'api-host',
	'module-read',
	'works-redis',
	'fin-pallet',
	'renderer-host',
	'module-filter',
];
const rank = (e: Entry) => {
	const spot = featured.indexOf(e.id);
	return spot < 0 ? featured.length + groups.indexOf(e.group) : spot;
};
export const entries = [...works, ...yard, ...modules, ...factory, ...cargo].sort(
	(a, b) => rank(a) - rank(b),
);
export const byId = new Map(entries.map((e) => [e.id, e]));
if (byId.size !== entries.length) throw new Error('Duplicate equipment ID in the gallery');

for (const entry of entries) {
	for (const config of entry.configurations ?? []) {
		if (!config || config.id === entry.id) continue;
		if (byId.has(config.id)) throw new Error('Duplicate gallery configuration ' + config.id);
		byId.set(config.id, entry);
	}
}

// Keep older gallery bookmarks attached to the one public entrance.
const fabric = byId.get('fabric-trunk');
if (fabric) byId.set('copper-cable', fabric);
const fiber = byId.get('works-fiber');
if (!fiber) throw new Error('Missing public fiber');
for (const id of ['desk-client', 'desk-crane', 'orbital-fiber', 'works-uplink', 'works-adapter', 'works-freight']) byId.set(id, fiber);

// Show the player the related hardware, including older installations that
// still use different models. A relation does not imply interchangeable art.
const families = [
	['works-platform', 'works-jack', 'works-receiver', 'module-read', 'api-host', 'works-pod-web'],
	['module-read', 'module-query', 'works-pg', 'works-redis'],
	['module-in', 'cargo-roof-pallets', 'module-reply', 'module-turn', 'module-read', 'works-local-sqlite', 'works-receiver'],
	['module-filter', 'module-splitter', 'module-read', 'module-turn'],
	['module-joint', 'module-turn', 'module-in', 'works-platform'],
	['module-splitter', 'module-merge', 'module-pack'],
	['module-pack', 'works-assembly', 'works-assembly-ram'],
	[
		'works-pg',
		'works-replica',
		'drawing-archive',
		'desk-postgresql',
		'desk-postgresql-replica',
		'works-writer',
	],
	['works-redis', 'desk-redis'],
	['works-queue-shutter', 'module-in', 'works-jack', 'works-pg', 'works-replica', 'works-store', 'works-redis', 'works-edge'],
	['works-instrument-plate', 'works-cron', 'desk-terminal', 'desk-otel', 'works-blender', 'works-ffmpeg'],
	['works-telemetry', 'desk-otel', 'works-pod-agent', 'works-pod-sidecar', 'works-rack', 'works-instrument-plate'],
	['works-quota', 'works-collet', 'works-checkpoint', 'works-local-celery'],
	['works-sign', 'works-fiber', 'works-teletype', 'works-checkpoint'],
	['works-mysql', 'desk-mysql'],
	['works-sqlite', 'works-local-sqlite', 'desk-sqlite'],
	['works-s3', 'desk-s3', 'works-jack'],
	['works-gate', 'desk-nginx'],
	['works-fiber', 'works-jack', 'works-switch', 'works-fabric', 'fabric-trunk', 'deck-tile'],
	['fiber-underpass', 'works-jack', 'fabric-trunk', 'deck-tile'],
	['api-cabinet', 'api-host', 'render-cabinet', 'renderer-host', 'works-fabric'],
	['fabric-trunk', 'fin-pallet', 'drawing-archive'],
	['works-broker', 'desk-rabbitmq', 'works-gate', 'works-service-press', 'works-platform', 'works-celery'],
	['works-celery', 'works-local-celery', 'desk-celery'],
	['works-blender', 'works-local-blender', 'desk-blender'],
	['works-ffmpeg', 'works-local-ffmpeg', 'desk-ffmpeg', 'works-film-pod', 'works-encoder'],
	['works-log', 'desk-kafka', 'cargo-kafka-log-entries'],
	['works-search', 'desk-elasticsearch', 'works-log', 'works-indexed'],
	['api-host', 'renderer-host', 'queue-magazine', 'pod-template'],
	['pod-memory', 'pod-clip', 'api-host', 'renderer-host', 'pod-template'],
	['pod-template', 'works-platform', 'works-pod-web', 'drawing-archive', 'fin-pallet'],
	['works-pod-web', 'works-rack', 'works-press', 'works-policy-4', 'works-controller', 'desk-kube-service'],
	['works-cron', 'works-pod-boot', 'works-pod-boot-support', 'works-pod-video', 'works-rack'],
];
const related = new Map<Entry, Set<Entry>>();
for (const family of families) {
	const members = family.map((id) => {
		const entry = byId.get(id);
		if (!entry) throw new Error('Unknown gallery reference ' + id);
		return entry;
	});
	for (const member of members) {
		const others = related.get(member) ?? new Set<Entry>();
		for (const other of members) if (other !== member) others.add(other);
		related.set(member, others);
	}
}
export function neighbors(entry: Entry) {
	return related.get(entry);
}
const normalize = (s: string) => s.toLowerCase().replaceAll(/[^a-z0-9]+/g, '');
const index = entries.map((entry) => ({
	entry,
	text: normalize(
		[
			entry.name,
			entry.family,
			entry.group,
			entry.id,
			entry.description,
			entry.source,
			entry.play?.label,
			...entry.art,
			...(entry.configurations ?? []).flatMap(c => c ? [c.id, c.source, c.play?.label ?? ''] : []),
			...(entry.variants ?? []),
		].join(' '),
	),
}));
export function findEntries(query: string, group: string) {
	const words = query.trim().split(/\s+/).map(normalize);
	return index
		.filter((row) => (!group || row.entry.group === group) && words.every((word) => row.text.includes(word)))
		.map((row) => row.entry);
}

const sheets: Record<string, HTMLImageElement> = {};
const loading = new Map<string, Promise<void>>();
let stock: Promise<void> | undefined;
async function load(url: string) {
	const image = new Image();
	image.src = url;
	await image.decode();
	sheets[url] = image;
}
export async function imagesFor(entry: Entry) {
	if (entry.id.startsWith('cargo-')) {
		stock ??= cargoImages().then((ready) => {
			Object.assign(sheets, ready);
		});
		await stock;
	} else {
		await Promise.all(
			entry.art.map((url) => {
				if (!loading.has(url)) loading.set(url, load(url));
				return loading.get(url);
			}),
		);
	}
	return sheets;
}
