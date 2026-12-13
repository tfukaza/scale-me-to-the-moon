import { describe, expect, it } from 'vitest';
import { blogCopyOptions, blogIndexOptions, blogInterval, blogLayouts, blogSimulation } from '../blog-schema';
import { blogJobCosts, blogWorkloads } from '../blog-workloads';
import { missionById } from '../catalog';
import { initialSettings, measure, SimulationRun, type Settings } from '../runtime';

const [tables, references, embedded] = blogLayouts;
const [scan, indexed] = blogIndexOptions;
const [background, wait] = blogCopyOptions;

function run(id: string, settings: Settings) {
	const mission = missionById.get(id)!;
	return measure(mission, { ...initialSettings(mission), ...settings });
}

describe('blog schema chapters', () => {
	it('lets a typed workload change a job cost independently of the records the query reads', () => {
		const design = { layout: tables, indexed: true, waitForCopies: false };
		const workload = { demand: blogWorkloads.Browse, costs: blogJobCosts, seed: 7143 };
		const standard = new SimulationRun(blogSimulation(design, workload), blogInterval, 4000);
		const slow = new SimulationRun(blogSimulation(design, {
			...workload, costs: { ...blogJobCosts, postPage: () => 250 },
		}), blogInterval, 4000);
		standard.finish();
		slow.finish();
		expect(slow.snapshot()['Post pages records examined per reply']).toBe(standard.snapshot()['Post pages records examined per reply']);
		expect(slow.snapshot()['Post pages correct and on time (%)']).toBe(0);
		expect(standard.snapshot()['Post pages correct and on time (%)']).toBe(100);
	});
	it.each(blogLayouts)('serves the same indexed workload with %s', layout => {
		const settings = { layout, index: indexed };
		const result = run('blog-schema-design', settings);
		expect(result).toEqual(run('blog-schema-design', settings));
		expect(result).toMatchObject({ passed: true, metrics: {
			'Published posts verified': 1, 'Index writes on publish': 1,
			'Post pages offered': 49, 'Post pages correct and on time (%)': 100,
			'Post pages records examined per reply': layout === embedded ? 1 : 2,
			'Author pages offered': 16, 'Author pages correct and on time (%)': 100,
			'Author pages records examined per reply': 5,
		} });
		expect(result.evidence?.[0].rows.find(([name]) => name.startsWith('Published post'))?.[4]).toContain('Observing the moon');
	});

	it('counts the work and missed deadlines when the author query scans the collection', () => {
		const result = run('blog-schema-design', { layout: tables, index: scan });
		expect(result).toMatchObject({ passed: false, metrics: {
			'Author pages offered': 16, 'Author pages correct and on time (%)': 0, 'Index writes on publish': 0,
		} });
		expect(result.metrics['Author pages records examined per reply']).toBeGreaterThanOrEqual(120);
		expect(result.metrics['Author pages late'] + result.metrics['Author pages missing']).toBe(16);
	});

	it('measures the maintenance cost of the author index during a small blog import', () => {
		const design = { layout: tables, profile: 'Small blog import' };
		const unindexed = run('blog-schema-design', { ...design, index: scan });
		const maintained = run('blog-schema-design', { ...design, index: indexed });
		expect(unindexed).toMatchObject({ passed: true, metrics: {
			'Publishes offered': 34, 'Publishes within 200 ms (%)': 100, 'Index writes on publish': 0,
		} });
		expect(maintained).toMatchObject({ passed: false, metrics: {
			'Publishes offered': 34, 'Index writes on publish': 34, 'Author pages correct and on time (%)': 100,
		} });
		expect(maintained.metrics['Publishes within 200 ms (%)']).toBeCloseTo(100 * 24 / 34);
		expect(maintained.evidence?.[1].rows).toContainEqual([
			'Find newest posts', '(posts.author_id, published_at DESC, posts.id DESC)', 'Publishing',
		]);
	});

	it('makes embedding advantageous under a read surge while keeping matched reference layouts equivalent', () => {
		const design = { profile: 'Read surge', index: indexed };
		const join = run('blog-schema-design', { ...design, layout: tables });
		const reference = run('blog-schema-design', { ...design, layout: references });
		const copied = run('blog-schema-design', { ...design, layout: embedded });
		expect(join.passed).toBe(false);
		expect(join.metrics).toEqual(reference.metrics);
		expect(copied).toMatchObject({ passed: true, metrics: {
			'Post pages offered': join.metrics['Post pages offered'], 'Post pages correct and on time (%)': 100,
			'Post pages records examined per reply': 1,
		} });
	});

	it.each([tables, references])('represents a rename as one write with %s', layout => {
		const result = run('blog-author-rename', { layout, index: indexed });
		expect(result).toMatchObject({ passed: true, metrics: {
			'Stale post pages': 0, 'Renames acknowledged within 200 ms': 1, 'Writes per rename': 1,
		} });
		expect(result.evidence?.[0].rows.find(([name]) => name.startsWith('After acknowledgement'))).toEqual(
			expect.arrayContaining(['Ada Moon · v2', 'Correct and on time']));
	});

	it('exposes a post-acknowledgement stale copy and keeps the expected version from admission', () => {
		const result = run('blog-author-rename', { layout: embedded, index: indexed, copies: background });
		expect(result).toMatchObject({ passed: false, metrics: {
			'Renames acknowledged within 200 ms': 1, 'Writes per rename': 74, 'Post pages late': 0, 'Post pages missing': 0,
		} });
		expect(result.metrics['Stale post pages']).toBeGreaterThan(0);
		const rows = result.evidence?.[0].rows ?? [];
		expect(rows.find(([name]) => name.startsWith('Before acknowledgement'))?.slice(4)).toEqual([
			'Ada · v1', 'Ada · v1', 'Correct and on time',
		]);
		expect(rows.find(([name]) => name.startsWith('Stale post page'))?.slice(4)).toEqual([
			'Ada · v1', 'Ada Moon · v2', 'Stale',
		]);
		expect(result.evidence?.find(table => table.title === 'Author rename')?.rows.slice(-2).map(row => row[0])).toEqual(['Rename acknowledged', 'Last copy updated']);
	});

	it('holds the acknowledgement until all copies are current and misses the rename deadline', () => {
		const result = run('blog-author-rename', { layout: embedded, index: indexed, copies: wait });
		expect(result.passed).toBe(false);
		expect(result.metrics).toMatchObject({
			'Stale post pages': 0, 'Renames acknowledged within 200 ms': 0, 'Writes per rename': 74,
		});
		expect(result.metrics['Rename acknowledgement (ms)']).toBeGreaterThan(200);
		const ending = result.evidence?.find(table => table.title === 'Author rename')?.rows.slice(-2) ?? [];
		expect(ending.map(row => row[0])).toEqual(['Last copy updated', 'Rename acknowledged']);
		expect(ending[0][1]).toEqual(ending[1][1]);
	});
});

describe('existing database lesson evidence', () => {
	it('shows only the requested after-ack probe, even when later requests use the same short code', () => {
		for (const [family, correct] of [['Key-value', 0], ['Indexed SQL', 1]] as const) {
			const result = run('index-consistency', { family });
			expect(result.metrics['Immediate redirects correct']).toBe(correct);
			const rows = result.evidence?.[0].rows ?? [];
			expect(rows.map(row => row[0])).toEqual(['Publish acknowledged', 'Short-code lookup started', 'Redirect replied']);
			expect(rows[2][2]).toEqual(correct ? '/story/' + rows[0][2] : 'Missing destination');
		}
	});

	it('shows the expected and returned editions on a stale Redis hit', () => {
		const result = run('redis-hot-key', { cache: 'Cache popular posts', ttl: '8' });
		expect(result.metrics['On-time public reads']).toBe(result.metrics['Public reads offered']);
		expect(result.metrics['Stale public replies']).toBeGreaterThan(0);
		const rows = result.evidence?.[0].rows ?? [];
		expect(rows[0].slice(1, 3)).toEqual(['v2', 'v3']);
	});
});
