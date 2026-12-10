import type { Recipe } from './recipe';
import { publicEdge, photoStorage, clickPipeline } from './assemblies';
export interface Dial {
	key: string;
	label: string;
	unit: string;
	options?: string[];
	max: number;
	min?: number;
	step: number;
	price: number;
	initial: number;
	detail: string;
}
export interface CaseBrief {
	id: string;
	name: string;
	workload: string;
	recipe: Recipe;
	brief: string;
	source: string;
	incident: string;
	finding: string;
	prompt: string;
	assumptions: string;
	additionalSource?: { label: string; url: string };
	budget: number;
	dials: Dial[];
}
const edgeControls: Dial[] = [
	{
		key: 'sites',
		label: 'Independent serving sites',
		unit: 'sites',
		max: 3,
		step: 1,
		price: 7,
		initial: 0,
		detail: 'Each has a separate transit path and can serve 12 feed pages/s.',
	},
	{
		key: 'authority',
		label: 'External DNS authority',
		unit: 'sites',
		max: 1,
		step: 1,
		price: 5,
		initial: 0,
		detail: 'Keeps answering fresh lookups even after the main DNS route is withdrawn.',
	},
	{
		key: 'ttl',
		label: 'Resolver cache lifetime',
		unit: 's',
		max: 36,
		step: 6,
		price: 0,
		initial: 6,
		detail:
			'Resolvers reuse the service address until expiry. A cached address still needs a working path.',
	},
	{
		key: 'crew',
		label: 'Independent repair access',
		unit: 'teams',
		max: 3,
		step: 1,
		price: 7,
		initial: 0,
		detail: 'Prepositioned teams shorten backbone isolation from 22s to 14s, 7s or 3s.',
	},
];
const storageControls: Dial[] = [
	{
		key: 'cache',
		label: 'Edge cache',
		unit: 'objects',
		max: 32,
		step: 8,
		price: 3,
		initial: 0,
		detail: 'Keeps recently downloaded objects at the edge. A cache miss still needs the index.',
	},
	{
		key: 'spool',
		label: 'Durable upload staging',
		unit: 'files',
		max: 160,
		step: 40,
		price: 3,
		initial: 0,
		detail: 'Buffers new files until placement returns. A full spool rejects the next upload.',
	},
	{
		key: 'replica',
		label: 'Independent storage cell',
		unit: 'ops/s',
		max: 32,
		step: 8,
		price: 5,
		initial: 0,
		detail:
			'Serves cache misses and places uploads over its own index. Downloads and uploads share the cell’s capacity.',
	},
	{
		key: 'uploadsFirst',
		label: 'Independent cell scheduling',
		unit: '',
		max: 1,
		step: 1,
		price: 0,
		initial: 0,
		options: ['Downloads first', 'Uploads first'],
		detail: 'Choose who gets scarce fallback capacity while regional operations are unavailable.',
	},
];
const streamControls: Dial[] = [
	{
		key: 'cells',
		min: 1,
		label: 'Routing cells',
		unit: 'cells',
		max: 3,
		step: 1,
		price: 6,
		initial: 1,
		detail: 'Split fleet membership across independent cells. Streams are evenly distributed.',
	},
	{
		key: 'threads',
		label: 'Extra peer threads per host',
		unit: 'threads',
		max: 8,
		step: 2,
		price: 3,
		initial: 0,
		detail: 'Each front end has eight peer threads before this upgrade.',
	},
	{
		key: 'log',
		label: 'Durable producer log',
		unit: 'events',
		max: 384,
		step: 64,
		price: 3,
		initial: 0,
		detail: 'Accepts events locally when shard routing stalls. Consumers still owe each report.',
	},
	{
		key: 'workers',
		min: 1,
		label: 'Click consumers',
		unit: 'workers',
		max: 4,
		step: 1,
		price: 3,
		initial: 2,
		detail: 'Each worker can settle eight events/s if the front ends can route them.',
	},
];
const readTraffic: Recipe['traffic'] = { base: 14, peak: 23, surge: [12, 44] };
const downloads = {
	label: 'Downloads served on arrival',
	goal: 92,
	served: 'reads.served',
	offered: 'traffic',
};
const uploadSettlement = {
	settleByClose: true,
	label: 'Uploads placed by close',
	goal: 98,
	counter: 'Uploads placed',
	served: 'writes.placed',
	offered: 'uploads.arrivals',
};
export const cases: CaseBrief[] = [
	{
		id: 'backbone',
		name: 'The disappearing feed',
		workload: 'News feed',
		recipe: {
			traffic: readTraffic,
			events: { isolation: 0 },
			parts: publicEdge,
			promises: [
				{
					label: 'Readers resolving the name',
					goal: 90,
					served: 'dns.resolved',
					offered: 'traffic',
				},
				{
					label: 'Feed pages served on arrival',
					goal: 90,
					counter: 'Feed pages served',
					served: 'edge.served',
					offered: 'traffic',
					maxBlackoutSeconds: 1,
				},
			],
		},
		brief:
			'Keep readers connected while maintenance isolates the main data center. Follow a lookup all the way to a feed response.',
		source: 'https://engineering.fb.com/2021/10/05/networking-traffic/outage-details/',
		incident: 'Facebook backbone outage · October 2021',
		finding:
			'A maintenance command disconnected the backbone. Healthy authoritative DNS sites withdrew their BGP advertisements when they lost contact with the data centers. Internal tools and remote access were also impaired.',
		prompt: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/fb-news-feed',
		assumptions:
			'Twelve resolver cohorts cache a stable service address. Independently reachable serving sites already hold feed copies. Each repair crew improves access time. Feed ranking and BGP convergence are abstracted.',
		budget: 24,
		dials: edgeControls,
	},
	{
		id: 'objects',
		name: 'The missing object index',
		workload: 'File storage',
		recipe: {
			traffic: readTraffic,
			events: { restart: 0 },
			parts: photoStorage('traffic', 'traffic'),
			promises: [downloads, uploadSettlement],
			gauges: [{ label: 'Pending uploads', signal: 'writes.pending' }, { label: 'Rejected uploads / s', signal: 'writes.rejected' }],
		},
		brief:
			'Serve downloads from a shared photo library and keep incoming uploads safe while regional storage restarts.',
		source: 'https://aws.amazon.com/message/41926/',
		incident: 'Amazon S3 disruption · February 2017',
		finding:
			'A maintenance operation removed too much capacity. The regional index had to restart. Reads recovered first. New writes also depended on the placement subsystem, which recovered later.',
		prompt: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/dropbox',
		assumptions:
			'Downloads mix popular and long-tail immutable objects. A second cell starts with a full copy. Uploads wait in durable staging until a cell can place them. The index and placement recovery intervals are compressed.',
		budget: 24,
		dials: storageControls,
	},
	{
		id: 'shards',
		name: 'The shard map ceiling',
		workload: 'Ad click aggregation',
		recipe: {
			traffic: { base: 6, peak: 14, surge: [12, 44] },
			events: { expansion: 0 },
			parts: clickPipeline,
			promises: [
				{
					label: 'Clicks accepted on arrival',
					goal: 99,
					served: 'events.accepted',
					offered: 'traffic',
				},
				{
					label: 'Clicks counted by close',
					settleByClose: true,
					goal: 99,
					counter: 'Clicks counted',
					served: 'events.settled',
					offered: 'traffic',
				},
			],
			gauges: [{ label: 'Pending events', signal: 'events.pending' }, { label: 'Rejected events / s', signal: 'events.rejected' }],
		},
		brief:
			'A campaign is scaling out. Keep accepting clicks and settle the advertiser’s count while the front-end fleet discovers new peers.',
		source: 'https://aws.amazon.com/message/11201/',
		incident: 'Amazon Kinesis disruption · November 2020',
		finding:
			'After a capacity addition, front ends hit a thread limit as they learned about peers. They could no longer maintain shard maps. Recovery required carefully restarting front ends. Dependent services accumulated backlogs.',
		prompt:
			'https://www.hellointerview.com/learn/system-design/problem-breakdowns/ad-click-aggregator',
		assumptions:
			'The fleet grows from four to seven. Peers need two threads per neighbor in their cell. A saturated cell rolls back and rebuilds its map. Routing and consumer slots jointly limit flush throughput. Raw events have unique IDs.',
		budget: 30,
		dials: streamControls,
	},
	{
		id: 'photo-wire',
		name: 'The photo wire',
		workload: 'Photo wire',
		brief:
			'A breaking story sends readers to the photo desk as its backbone goes dark. Nine seconds later, storage restarts. Staff keep filing photos over a private upload path.',
		incident: 'Compound exercise · backbone and storage recovery',
		source: 'https://engineering.fb.com/2021/10/05/networking-traffic/outage-details/',
		additionalSource: { label: 'S3 incident report', url: 'https://aws.amazon.com/message/41926/' },
		prompt: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/dropbox',
		finding:
			'This fictional drill combines the backbone isolation and storage restart from two separate incident reports.',
		assumptions:
			'Readers must reach the edge before checking its photo cache. Staff uploads bypass public transit but still need storage placement. Both cohorts compete for independent storage capacity.',
		recipe: {
			traffic: readTraffic,
			events: { isolation: 0, restart: 9 },
			parts: [...publicEdge, ...photoStorage('edge.served', 'traffic')],
			promises: [
				{ ...downloads, goal: 90, maxBlackoutSeconds: 1 },
				uploadSettlement,
				{
					label: 'Readers resolving the photo desk',
					goal: 90,
					served: 'dns.resolved',
					offered: 'traffic',
				},
			],
			gauges: [
				{ label: 'Pending uploads', signal: 'writes.pending' },
				{ label: 'Rejected uploads / s', signal: 'writes.rejected' },
				{ label: 'Requests reaching the edge / s', signal: 'edge.served' },
			],
		},
		budget: 45,
		dials: [...edgeControls, ...storageControls],
	},
];
export type Design = Record<string, number>;
export function designFor(brief: CaseBrief, saved: Design = {}): Design {
	return Object.fromEntries(
		brief.dials.map((d) => {
			const n = saved?.[d.key],
				min = d.min ?? 0;
			return [
				d.key,
				Number.isInteger(n) && n >= min && n <= d.max && n % d.step === 0 ? n : d.initial,
			];
		}),
	);
}
export function lease(brief: CaseBrief, design: Design) {
	return brief.dials.reduce((sum, d) => sum + (d.price * design[d.key]) / d.step, 0);
}
