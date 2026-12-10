export const districts = [
	{
		id: 'publishing', name: 'Publishing & Catalog',
		brief: 'Warm Redis on a hot article. Switch to the catalog and watch what happens to the primary.',
		drills: [
			{ id: 'blog', name: 'Hot article', coverage: 'Fiber, load balancing, Redis, write acknowledgements, read replicas, and freshness' },
			{ id: 'catalog', name: 'Broad catalog', coverage: 'Cold keys, cache eviction, storage queueing, vertical scaling, and read routing' },
			{ id: 'growth', name: 'Service growth', coverage: 'Product launches, cohort satisfaction, wave reports, leases, connection pools, and uptime' },
		],
	},
	{
		id: 'video', name: 'Video & Object Storage',
		brief: 'Make previews playable by opening night, then recover from an object-index restart.',
		drills: [
			{ id: 'render', name: 'Opening night', coverage: 'Worker pools, job priorities, preview deadlines, and HD completion' },
			{ id: 'objects', name: 'Missing object index', coverage: 'Object storage, upload staging, edge cache, and independent storage cells' },
		],
	},
	{
		id: 'clickstream', name: 'Clickstream & Analytics',
		brief: 'Keep redirects fast and count accepted clicks even when the reporting path goes down.',
		drills: [
			{ id: 'clicks', name: 'Reporting link outage', coverage: 'Inline and buffered delivery, backpressure, reporting mirrors, duplicates, and late settlement' },
		],
	},
	{
		id: 'history', name: 'Activity History',
		brief: 'Pause history consumption and compare visible history with accepted events.',
		drills: [
			{ id: 'activity', name: 'Recent activity', coverage: 'Kafka partitions, retention, consumer offsets and replay, Cassandra partition keys and consistency' },
		],
	},
	{
		id: 'compute', name: 'Compute & Kubernetes',
		brief: 'Place worker nodes, handle a Web surge, and reserve capacity for Render Pods.',
		drills: [
			{ id: 'deployment', name: 'Deploy through a surge', coverage: 'Nodes, resource requests, scheduling, taints, tolerations, labels, HPA, readiness, and rolling updates' },
		],
	},
	{
		id: 'network', name: 'Network & Recovery',
		brief: 'Lease a second public IP and find the next bottleneck after the fiber.',
		drills: [
			{ id: 'fiber', name: 'Public fiber surge', coverage: 'Multiple public IPs, weighted DNS, cached addresses, independent fiber capacity, and link cuts' },
			{ id: 'backbone', name: 'Backbone isolation', coverage: 'DNS authority, resolver TTL, independent transit, and repair access' },
			{ id: 'objects', name: 'Object-index restart', coverage: 'Read and write recovery, staging, and fallback priorities' },
			{ id: 'shards', name: 'Shard-map ceiling', coverage: 'Routing cells, peer thread limits, producer buffering, and delivery budgets' },
			{ id: 'photo-wire', name: 'Compound recovery', coverage: 'Interacting failures on public reads and a private write path' },
		],
	},
] as const;

export type District = typeof districts[number];
export type DistrictId = District['id'];
export const coverageGaps = [
	{ label: 'Packet simulator', detail: 'Practice gateways, firewalls, CDN delivery and packet queues in Scenarios.' },
	{ label: 'Standalone play', detail: 'The guided tutorial and campaign rewards are available from the main menu.' },
	{ label: 'Design backlog', detail: 'Service mesh, service discovery and additional database engines.' },
	{ label: 'Recovery', detail: 'Practice private replication, writer failover and backup restoration in dedicated scenarios.' },
] as const;
