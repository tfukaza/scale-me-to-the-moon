const workshops = {
	'primary-capacity': { label: 'Size a PostgreSQL primary', href: '/scenarios/primary-capacity' },
	'cache-eviction': { label: 'Choose a cache eviction policy', href: '/scenarios/cache-eviction' },
	'redis-hot-key': { label: 'Practice Redis on the Factory floor', href: '/scenarios/redis-hot-key' },
	'worker-capacity': { label: 'Practice FFmpeg scheduling', href: '/scenarios/worker-capacity' },
};

const contracts = [
	{ id: 'blog', label: 'The viral blog', href: '/factory?contract=blog', workshops: [workshops['redis-hot-key']] },
	{ id: 'catalog', label: 'Catalog launch', href: '/factory?contract=catalog', workshops: [workshops['primary-capacity'], workshops['cache-eviction']] },
	{ id: 'watch-party', label: 'Watch Party', href: '/factory?contract=watch-party', workshops: [workshops['redis-hot-key']] },
	{ id: 'transit-alerts', label: 'Transit Alerts', href: '/factory?contract=transit-alerts', workshops: [workshops['redis-hot-key']] },
	{ id: 'video', label: 'Premiere Night', href: '/video', workshops: [workshops['worker-capacity']] },
];

export function preparationFor(contract: string) {
	return contracts.find(item => item.id === contract)?.workshops ?? [];
}
