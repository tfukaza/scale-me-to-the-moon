import familiesData from '../../../app/src/lib/floor/buildings/machine-families.json' with { type: 'json' };
/** The arts whose sheets live in `machines/stack/`. */
export const stacks = [
	'nodejs',
	'redis',
	'postgresql',
	'postgresql-replica',
	'nginx',
	'kafka',
	'cassandra',
	'mongodb',
	'sqlite',
	'rabbitmq',
	's3',
	'elasticsearch',
	'clickhouse',
	'ffmpeg',
	'pgbouncer',
	'otel',
	'dynamodb',
	'frr',
	'cloudflare',
	'nftables',
	'mysql',
	'celery',
	'envoy',
	'blender', 'neo4j',
];
export const { aliases } = familiesData;
export const families = {
	containers: ['docker'],
	workshop: [
		'client',
		'nodejs',
		'postgresql',
		'postgresql-replica',
		'postgresql-read',
		'sqlite',
		'sqlite-read',
		'celery',
		'rabbitmq',
		'node-mount',
		'node-server',
		'node-cloud',
		'pod',
	],
	network: [
		'nginx',
		'frr',
		'cloudflare',
		'nftables',
		'pgbouncer',
		'envoy',
		'otel',
		'kube-service',
		'dish',
		'terminal',
		'chat',
	],
	storage: [
		'redis',
		'kafka',
		'cassandra',
		'mongodb',
		's3',
		'elasticsearch',
		'clickhouse',
		'ffmpeg',
		'dynamodb',
		'mysql',
		'blender', 'neo4j',
		'vault',
		'virtual-db',
	],
};
/** Models the floor draws with painters of their own (the dock, the server platform, PostgreSQL) or not at all:
 * they keep their place in a family for the menu's exhibits, and have no machine sheet. */
export const unsheeted = new Set(['client', 'nodejs', 'postgresql', 'postgresql-replica', 'postgresql-read', 'sqlite-read']);
export const pitch = (art) => familiesData.steps[art.replace(/-read$/, '')] ?? 0;
export const key = (art, tier) => art + (tier > 1 ? '-' + tier : '');
export const out = '../../../app/static/machines/';
export const prefix = (art) => (stacks.includes(art) || art.endsWith('-read') ? 'stack/' : '');
