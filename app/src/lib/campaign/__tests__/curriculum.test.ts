import { cheapestPrimary, evictionWinner } from '../workshop-comparisons';
import { describe, expect, it } from 'vitest';
import { missionById, missions } from '../catalog';
import { initialSettings, measure } from '../runtime';
import { HttpService } from '../../factory/http-service';

const reference: Record<string, Record<string,string>> = {
	backbone: { sites:'2', authority:'1' }, objects: {replica:'32'}, shards: {threads:'4'},
	'photo-wire':{sites:'2', authority:'1', replica:'32'},
	'market-day-policy':{write:'Listing owner'}, 'members-preview-policy':{read:'Members',cacheOrder:'Before cache lookup'},
	'the-night-shift-policy':{read:'Report worker for this resource',write:'Listing owner'},
};
describe('campaign recipes', () => {
	it('assigns a unique address to every exercise', () => {
		expect(new Set(missions.map(m => m.id)).size).toBe(missions.length);
	});
	for (const mission of missions.filter(mission => mission.targets.length)) it(mission.id, () => {
		const initial = initialSettings(mission);
		const base = measure(mission, initial);
		expect(base.passed, JSON.stringify(base.metrics)).toBe(false);
		const options = reference[mission.id] ? [{...initial,...reference[mission.id]}] :
			mission.dials.reduce<Record<string,string>[]>((drafts,dial) => drafts.flatMap(draft =>
				dial.choices.map(choice => ({...draft,[dial.key]:choice}))), [{}]);
		expect(options.some(settings => measure(mission,settings).passed),JSON.stringify(base.metrics)).toBe(true);
	});
});

describe('Mid-level architecture decisions', () => {
	it('requires timely replies to both kinds of traffic and accepts two admission limits', () => {
		const mission = missionById.get('ingress-rate-limit')!;
		const [unlimited, tight, balanced, loose] = mission.dials[0].choices.map(limit => measure(mission, { limit }));
		expect(unlimited.metrics['Redirects within 200 ms']).toBeGreaterThanOrEqual(30);
		expect(unlimited.metrics['Article reads within 200 ms']).toBeLessThan(18);
		expect(tight.metrics['Article reads within 200 ms']).toBe(20);
		expect(tight.metrics['Redirects within 200 ms']).toBeLessThan(30);
		expect([unlimited.passed, tight.passed, balanced.passed, loose.passed]).toEqual([false, false, true, true]);
		expect(balanced.metrics['Refusals at ingress']).toBeGreaterThan(loose.metrics['Refusals at ingress']);
		expect(balanced.metrics['Other request failures']).toBeLessThan(loose.metrics['Other request failures']);
		expect(measure(mission, { limit: '4' })).toEqual(balanced);
	});

	it('checks the surviving copy after the locally acknowledged edit is exposed to writer loss', () => {
		const mission = missionById.get('remote-commit')!;
		const local = measure(mission, { commit: 'Acknowledge locally' });
		const remote = measure(mission, { commit: 'Wait for replica' });
		expect(local).toMatchObject({ passed: false, metrics: {
			'Healthy edit recovered': 1, 'Edits acknowledged during the cut': 1, 'Acknowledged edits lost': 1,
		} });
		expect(remote).toMatchObject({ passed: true, metrics: {
			'Healthy edit recovered': 1, 'Edits acknowledged during the cut': 0, 'Acknowledged edits lost': 0,
		} });
	});

	it('distinguishes scan deadlines even when each dispatch policy completes all the work', () => {
		const mission = missionById.get('priority-fairness')!;
		const [arrival, urgent, weighted] = mission.dials[0].choices.map(priority => measure(mission, { priority }));
		expect([arrival, urgent, weighted].map(result => result.metrics['Jobs completed'])).toEqual([18, 18, 18]);
		expect(urgent.metrics['Urgent scans within 2 s']).toBeGreaterThan(weighted.metrics['Urgent scans within 2 s']);
		expect(urgent.metrics['Routine scans within 6 s']).toBeLessThan(weighted.metrics['Routine scans within 6 s']);
		expect([arrival.passed, urgent.passed, weighted.passed]).toEqual([false, false, true]);
	});

	it('prices earlier capacity and a higher warm minimum on the same two surges', () => {
		const mission = missionById.get('warm-capacity')!;
		const reactive = measure(mission, { minimum: '1', provision: 'React to traffic' });
		const prewarm = measure(mission, { minimum: '1', provision: 'Prewarm before each surge' });
		const steady = measure(mission, { minimum: '2', provision: 'React to traffic' });
		expect(prewarm.metrics['On time (%)']).toBeGreaterThan(reactive.metrics['On time (%)']);
		expect(prewarm.metrics['Lease credits']).toBeGreaterThan(steady.metrics['Lease credits']);
		expect([reactive.passed, prewarm.passed, steady.passed]).toEqual([false, false, true]);
	});

	it('drains the same copy the immediate termination would remove and preserves its accepted work', () => {
		const mission = missionById.get('graceful-drain')!;
		const terminate = measure(mission, { remove: 'Terminate immediately' });
		const drain = measure(mission, { remove: 'Drain outstanding work' });
		expect(terminate).toMatchObject({ passed: false, metrics: {'In-flight replies lost': 1, 'Ready instances': 2} });
		expect(drain).toMatchObject({ passed: true, metrics: {'In-flight replies lost': 0, 'Ready instances': 2} });
		expect(drain.metrics['Lease credits']).toBeGreaterThan(terminate.metrics['Lease credits']);
	});
});

describe('New Grad architecture decisions', () => {
	it('requires a delivered acknowledgement and the same record back at the visitor', () => {
		const guestbook = missionById.get('embedded-store')!;
		const local = measure(guestbook, { destination: 'Local loopback' });
		const remote = measure(guestbook, { destination: 'Remote database' });
		expect(local).toMatchObject({ passed: true, metrics: { 'Write acknowledgements delivered': 1, 'Matching records read back': 1, 'Separate database servers': 0 } });
		expect(remote).toMatchObject({ passed: false, metrics: { 'Write acknowledgements delivered': 1, 'Matching records read back': 1, 'Separate database servers': 1 } });
		const service = new HttpService({ storage: 'local' });
		const write = service.request({ path: '/posts', key: 'signature-1', method: 'POST' });
		service.advanceTo(500);
		const missing = service.request({ path: '/posts', key: 'other-signature', method: 'GET' });
		service.advanceTo(1000);
		expect(write).toMatchObject({ status: 200, record: 'signature-1' });
		expect(missing.status).toBe(404);
		expect(missing.record).toBeUndefined();
	});

	it('shares the catalog lease limit and charges for unused capacity', () => {
		const mission = missionById.get('primary-capacity')!;
		const [base, sized, oversized] = ['1', '2', '4'].map(primary => measure(mission, { primary }));
		expect(base).toMatchObject({ passed: false, metrics: { 'Peak primary queue': 120, 'On-time public reads': 18 } });
		expect(sized).toMatchObject({ passed: true, metrics: { 'Peak primary queue': 0, 'On-time reads (%)': 100, 'Peak lease ($/hr)': 40 } });
		expect(oversized).toMatchObject({ passed: false, metrics: { 'On-time reads (%)': 100, 'Peak lease ($/hr)': 64 } });
		const larger = measure(mission, { primary: '3' });
		expect(larger.metrics['Public reads offered']).toBe(sized.metrics['Public reads offered']);
		expect(cheapestPrimary({ 1: base, 2: sized })).toBeUndefined();
		expect(cheapestPrimary({ 1: base, 2: sized, 3: larger })).toBe('2');
		expect(cheapestPrimary({ 1: base, 2: sized, 4: oversized })).toBe('2');
	});

	it('shows the freshness cost of extra cache misses under identical demand', () => {
		const mission = missionById.get('redis-hot-key')!;
		const long = measure(mission, { cache: 'Cache popular posts', ttl: '8' });
		const short = measure(mission, { cache: 'Cache popular posts', ttl: '2' });
		expect([long.passed, short.passed]).toEqual([false, true]);
		expect(long.metrics['Public reads offered']).toBe(short.metrics['Public reads offered']);
		expect(short.metrics['Cache misses during peak']).toBeGreaterThan(long.metrics['Cache misses during peak']);
		expect(short.metrics['Stale public replies']).toBeLessThan(long.metrics['Stale public replies']);
	});

	it('reverses the eviction advantage when only the last key changes', () => {
		const mission = missionById.get('cache-eviction')!;
		const [fifo, lru] = mission.dials[0].choices.map(eviction => measure(mission, { eviction }));
		expect(fifo.metrics).toMatchObject({ 'Cache hits': 1, 'Cache hits with archive last': 2 });
		expect(lru.metrics).toMatchObject({ 'Cache hits': 2, 'Cache hits with archive last': 1 });
		const runs = { 'First in, first out': fifo, 'Least recently used': lru };
		expect(evictionWinner({ 'First in, first out': fifo }, 0)).toBeUndefined();
		expect(evictionWinner(runs, 0)).toBe('Least recently used');
		expect(evictionWinner(runs, 1)).toBe('First in, first out');
		expect(lru.evidence?.[0].rows[3]).toEqual(['new', 'Origin fetch', 'archive', 'featured', 'new']);
	});

	it('shows only the featured replay on the eviction floor and contacts origin only on a miss', () => {
		const mission = missionById.get('cache-eviction')!;
		const run = mission.start({ eviction: 'Least recently used' });
		const initial = run.floor()!;
		expect(initial.board.links).toEqual([['app', 'cache'], ['cache', 'origin']]);
		expect(initial.controlOwners?.get('eviction')).toBe('cache');
		expect(initial.condition('cache')).toBe('0/2 slots');
		expect(initial.flow.size).toBe(0);

		run.step();
		expect(run.floor()?.flow.get('cache>origin')).toBe(1);
		expect(run.floor()?.condition('cache')).toBe('Miss · 1/2 slots');
		expect(run.events()).toMatchObject([{ label: 'featured · Origin fetch' }]);

		run.step();
		run.step();
		expect(run.floor()?.flow.get('app>cache')).toBe(1);
		expect(run.floor()?.flow.has('cache>origin')).toBe(false);
		expect(run.floor()?.condition('cache')).toBe('Hit · 2/2 slots');
	});

	it('compares opening work and batch close while enforcing the lease limit', () => {
		const mission = missionById.get('worker-capacity')!;
		const [small, large] = ['2', '4'].map(workers => measure(mission, { workers, order: 'Previews first' }));
		expect(small).toMatchObject({ passed: true, metrics: { 'HD copies ready at 6 s': 0, 'Batch finish (s)': 20, 'Worker lease ($/hr)': 16 } });
		expect(large).toMatchObject({ passed: false, metrics: { 'HD copies ready at 6 s': 4, 'Batch finish (s)': 10, 'Worker lease ($/hr)': 32 } });
	});
});

it('keeps each difficulty available and maps every active floor district to playable scenarios', async () => {
	const { districts } = await import('../../factory/floor/catalog');
	const { difficulties } = await import('../../factory/scenario-menu');
	const coverage: Record<string,string> = {
		blog:'redis-hot-key', catalog:'primary-capacity', growth:'service-growth', render:'worker-capacity',
		objects:'objects', clicks:'click-buffer', activity:'recent-activity', deployment:'kubernetes-capacity',
		fiber:'weighted-dns', backbone:'backbone', shards:'shards', 'photo-wire':'photo-wire',
	};
	const ids = new Set(missions.map(mission => mission.id));
	for (const district of districts) for (const drill of district.drills) expect(ids.has(coverage[drill.id]),drill.name).toBe(true);
	for (const tier of difficulties) expect(missions.some(mission => mission.tier === tier)).toBe(true);
});

describe('Junior customer promises', () => {
	it('shows how maintaining the feed index changes write latency during the import', () => {
		const mission = missionById.get('three-tier-blog')!;
		const indexed = measure(mission, { index: 'Index newest posts by author' });
		expect(indexed.passed).toBe(false);
		expect(indexed.metrics['Index writes on publish']).toBe(34);
		expect(indexed.evidence?.[0].issue).toMatch(/Publish.*Late/);
		const scanned = measure(mission, { index: 'No author index' });
		expect(scanned).toMatchObject({passed: true, metrics:{ 'Publishes offered':34, 'Publishes within 200 ms (%)':100 }});
	});

	it('identifies stale edge hits under the same eight requests', () => {
		const mission = missionById.get('edge-cdn')!;
		const results = mission.dials[0].choices.map(assets => measure(mission, { assets, regions: 'One location' }));
		expect(results.map(result => result.passed)).toEqual([false, false, true, true]);
		expect(results.map(result => result.metrics['Origin fetches'])).toEqual([8, 2, 3, 3]);
		expect(results.map(result => result.metrics['Stale viewer replies'])).toEqual([0, 2, 0, 0]);
	});

	it('warms each edge separately and keeps versioned URLs fresh through a delayed purge', () => {
		const mission = missionById.get('edge-cdn')!;
		const purge = measure(mission, { assets: 'CDN + invalidate', regions: 'Two locations' });
		const versioned = measure(mission, { assets: 'CDN + versioned URLs', regions: 'Two locations' });
		expect(purge).toMatchObject({ passed: false, metrics: { 'Stale viewer replies': 1, 'Viewer requests offered': 13 } });
		expect(purge.evidence?.[0].rows).toContainEqual(['Far', 'Poster', 'Edge hit', 'v2', 'v1', '50 ms']);
		expect(versioned).toMatchObject({ passed: true, metrics: {
			'Viewer replies delivered': 13, 'Stale viewer replies': 0, 'Origin fetches': 5, 'Most origin fetches per location': 3,
		} });
		expect(versioned.evidence?.[0].rows).toContainEqual(['Far', 'Poster-v2', 'Edge miss → origin', 'v2', 'v2', '270 ms']);
		expect(versioned.evidence?.[1].rows).toEqual([['Near', '3'], ['Far', '2']]);
	});

	it('grades HTTP gateway allowlisting on delivered replies and requests crossing the boundary', () => {
		const mission = missionById.get('firewall-rules')!;
		const open = measure(mission, { filter: 'Forward everything' });
		const filtered = measure(mission, { filter: 'Public routes only' });
		expect(open).toMatchObject({ passed: false, metrics: { 'Public replies delivered': 4, 'Staff requests crossed boundary': 2 } });
		expect(filtered).toMatchObject({ passed: true, metrics: { 'Public replies delivered': 4, 'Requests rejected at gateway': 2 } });
	});

	it('reports worker acknowledgement separately from a committed write that was quarantined', () => {
		const result = measure(missionById.get('dead-letters')!, { deliveries: '1' });
		expect(result.metrics).toMatchObject({ 'Distinct valid writes committed': 5, 'Valid jobs acknowledged by workers': 4,
			'Valid jobs committed and acknowledged by 12 s': 4, 'Valid jobs quarantined': 2 });
		expect(result.metrics).not.toHaveProperty('Jobs completed');
		expect(result.evidence?.[0].rows).toContainEqual(['Write 2', 'Yes', 'None', 'Dead letter']);
	});

	it('keeps the render slots when films need them and lends them back in time for web traffic', () => {
		const mission = missionById.get('shared-workers-opening')!;
		const fixed = measure(mission, { ...initialSettings(mission), slots: '2', allocation: 'Fixed reservation' });
		const flexible = measure(mission, { ...initialSettings(mission), slots: '2', allocation: 'Lend idle slots' });
		expect(fixed).toMatchObject({ passed: false, metrics: {
			'Regular previews by 2 s': 2, 'Premiere previews by 2 s': 4, 'Premiere late or unfinished web requests': 71,
		} });
		expect(flexible).toMatchObject({ passed: true, metrics: {
			'Regular previews by 2 s': 2, 'Premiere previews by 2 s': 4, 'Premiere late or unfinished web requests': 0,
		} });
	});

	it('requires spare web capacity when the premiere rush overlaps the render jobs', () => {
		const mission = missionById.get('shared-workers')!;
		const design = { slots: '2', allocation: 'Lend idle slots', rush: 'Overlaps rendering' };
		const shared = measure(mission, { ...design, pool: '3' });
		const extra = measure(mission, { ...design, pool: '4' });
		expect(shared).toMatchObject({ passed: false, metrics: { 'Premiere previews by 2 s': 4,
			'Premiere web requests offered': 85, 'Premiere late or unfinished web requests': 74, 'Worker lease (credits)': 3 } });
		expect(extra).toMatchObject({ passed: true, metrics: { 'Premiere previews by 2 s': 4,
			'Premiere web requests offered': 85, 'Premiere late or unfinished web requests': 0, 'Worker lease (credits)': 4 } });
	});

	it('replays a sharp burst against the same packet design and budget', () => {
		const mission = missionById.get('packet-budget')!;
		const design = { bandwidth: '128', buffer: '4', depth: '16', threads: '8' };
		const paced = measure(mission, { ...design, arrivals: 'Paced' });
		const sharp = measure(mission, { ...design, arrivals: 'Sharp burst' });
		const buffered = measure(mission, { ...design, arrivals: 'Sharp burst', buffer: '16' });
		expect(paced).toMatchObject({ passed: true, metrics: { 'Lease credits': 13, 'Requests completed': 16 } });
		expect(sharp).toMatchObject({ passed: false, metrics: { 'Lease credits': 13, 'Requests completed': 4, 'Rejected at adapter': 12 } });
		expect(buffered).toMatchObject({ passed: true, metrics: { 'Lease credits': 16, 'Requests completed': 16 } });
	});

	it('separates slow delivery from rejection at each packet stage', () => {
		const network = measure(missionById.get('network-bandwidth')!, { bandwidth: '128', threads: '2' });
		const send = measure(missionById.get('send-buffer')!, { buffer: '8', arrivals: 'Sharp burst' });
		const server = measure(missionById.get('server-queue')!, {depth:'8', bandwidth:'128', buffer:'16', threads:'16'});
		expect([network, send, server].map(({ metrics }) => [
			metrics['Packets transmitted'], metrics['Rejected at adapter'], metrics['Rejected at server'], metrics['Finished after deadline'],
		// Two threads calibrate the first two exposures on time; the rest wait their turn and finish late.
		])).toEqual([[16, 0, 0, 14], [8, 8, 0, 0], [16, 0, 8, 0]]);
	});
});
