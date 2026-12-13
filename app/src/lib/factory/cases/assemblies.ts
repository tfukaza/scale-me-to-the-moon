import type { Installation, Signal } from './recipe';

/** Public requests leave at edge.served. Name resolution and transit fail independently. */
export const publicEdge: Installation[] = [
	{
		id: 'transit',
		kind: 'transit',
		inputs: {
			age: 'clock.isolation',
			repair: '$crew',
			externalDns: '$authority',
			sites: '$sites',
			siteRate: 12,
		},
	},
	{
		id: 'dns',
		kind: 'resolver',
		inputs: { requests: 'traffic', authority: 'transit.authority', ttl: '$ttl' },
	},
	{
		id: 'edge',
		kind: 'servingSites',
		label: 'Serving sites',
		inputs: { requests: 'dns.resolved', sites: '$sites', mainOnline: 'transit.mainOnline', mainRate: 48, siteRate: 12 },
	},
];
/**
 * Downloads and uploads may enter through different paths. The region and the cell both take the downloads the
 * cache missed and the uploads in staging: the region is offered them first.
 */
export function photoStorage(downloads: Signal, uploadSource: Signal): Installation[] {
	return [
		{ id: 'uploads', kind: 'sampleEvery', label: 'Staff uploads', inputs: { requests: uploadSource, per: 6 } },
		{
			id: 'region',
			kind: 'storageRegion',
			inputs: { age: 'clock.restart', writeRate: 12, gets: 'reads', puts: 'writes' },
		},
		{
			id: 'cell',
			kind: 'storageCell',
			inputs: {
				capacity: '$replica',
				preferredFirst: '$uploadsFirst',
				primaryReads: 'region.index',
				gets: 'reads',
				puts: 'writes',
			},
		},
		{
			id: 'reads',
			kind: 'cachedRead',
			inputs: { requests: downloads, size: '$cache', hotShare: 0.84, hotKeys: 5, coldKeys: 256 },
		},
		{ id: 'writes', kind: 'stagedWrite', inputs: { arrivals: 'uploads.arrivals', buffer: '$spool' } },
	];
}
export const clickPipeline: Installation[] = [
	{
		id: 'fleet',
		kind: 'shardRouter',
		inputs: { age: 'clock.expansion', cells: '$cells', threads: '$threads' },
	},
	{ id: 'events', kind: 'producerLog', inputs: { arrivals: 'traffic', buffer: '$log' } },
	{
		id: 'workers',
		kind: 'consumers',
		inputs: { work: 'events', workers: '$workers', workerRate: 8, routeRate: 'fleet.rate' },
	},
];
