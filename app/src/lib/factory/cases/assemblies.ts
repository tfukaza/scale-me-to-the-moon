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
		inputs: { requests: 'dns.resolved', sites: '$sites', mainOnline: 'transit.mainOnline',
			mainRate: 48, siteRate: 12, arrivalWindowMs: 800 },
	},
];
/** Downloads and uploads may enter through different paths. Both share the fallback cell. */
export function photoStorage(downloads: Signal, uploadSource: Signal): Installation[] {
	return [
		{ id: 'uploads', kind: 'sampleEvery', inputs: { requests: uploadSource, per: 6 } },
		{ id: 'region', kind: 'storageRegion', inputs: { age: 'clock.restart', writeRate: 12 } },
		{
			id: 'cell',
			kind: 'reservation',
			inputs: {
				capacity: '$replica',
				preferredFirst: '$uploadsFirst',
				primaryRate: 'region.placementRate',
				primaryReads: 'region.index',
				arrivals: 'uploads.arrivals',
				pending: { previous: 'writes.pending' },
			},
		},
		{
			id: 'reads',
			kind: 'cachedRead',
			inputs: {
				offered: 'traffic',
				requests: downloads,
				primary: 'region.index',
				fallback: 'cell.available',
				size: '$cache',
				hotShare: 0.84,
				hotKeys: 5,
				coldKeys: 256,
			},
		},
		{
			id: 'writes',
			kind: 'stagedWrite',
			inputs: {
				arrivals: 'uploads.arrivals',
				primaryRate: 'region.placementRate',
				reserved: 'cell.reserved',
				remaining: 'reads.remaining',
				buffer: '$spool',
			},
		},
	];
}
export const clickPipeline: Installation[] = [
	{
		id: 'fleet',
		kind: 'shardRouter',
		inputs: { age: 'clock.expansion', cells: '$cells', threads: '$threads' },
	},
	{
		id: 'events',
		kind: 'eventDelivery',
		inputs: { arrivals: 'traffic', routeRate: 'fleet.rate', workers: '$workers', buffer: '$log' },
	},
];
