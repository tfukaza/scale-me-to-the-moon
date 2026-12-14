import { describe, expect, it } from 'vitest';
import { blogCopyOptions, blogIndexOptions, blogInterval, blogLayouts, blogSimulation } from '../blog-schema';
import { blogJobCosts, blogWorkloads } from '../blog-workloads';
import { modelMission } from './model-run';
import { initialSettings, measure, type Settings } from '../runtime';
import { ModelRun } from '../../game/model-run';

const [tables, references, embedded] = blogLayouts;
const [scan, indexed] = blogIndexOptions;
const [background, wait] = blogCopyOptions;

function run(id: string, settings: Settings) {
	const mission = modelMission(id);
	return measure(mission, { ...initialSettings(mission), ...settings });
}

describe('blog schema chapters', () => {
	it('lets a typed workload change a job cost independently of the records the query reads', () => {
		const design = { layout: tables, indexed: true, waitForCopies: false };
		const workload = { demand: blogWorkloads.Browse, costs: blogJobCosts, seed: 7143 };
		const standard = new ModelRun(blogSimulation(design, workload), blogInterval, 4000);
		const slow = new ModelRun(blogSimulation(design, {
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
			'Post pages records examined per reply': layout === embedded || layout === blogLayouts[3] ? 1 : 2,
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
		expect(run('blog-schema-design',{...design, layout:blogLayouts[3]}).metrics).toEqual(copied.metrics);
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

describe('the shared database queue', () => {
	const design = { layout: tables, indexed: false, waitForCopies: false };
	const everyStep = (trial: ReturnType<typeof blogSimulation>, until: number) => {
		for (let time = blogInterval; time <= until; time += blogInterval) trial.advanceTo(time);
	};

	it('takes operations in arrival order and reads each one’s cost as the database starts on it', () => {
		// One author page arrives at 603 ms, while the publish that arrived at 600 ms is still being written.
		const trial = blogSimulation(design, { costs: blogJobCosts, seed: 7143, demand: {
			openingPosts: 3, authorForPost: () => 1, readerCount: 1, readerTime: () => 603, authorPageEvery: 1, publishes: 1, verifyAt: 950,
		} });
		everyStep(trial, 1000);
		const row = trial.evidence?.()[0].rows.find(cells => cells[0].startsWith('Author page')) ?? [];
		// It starts when the publish ends at 606 ms and scans four posts, the new one included: 3 × (4 + 1) ms.
		expect(row.slice(1, 4)).toEqual(['603 → 621', 'posts · scan and sort', '4']);
		expect(trial.metrics()['Published posts verified']).toBe(1);
	});

	it('counts work that ends on an interval mark in the interval that ends there, and an arrival on the mark in the next', () => {
		const trial = blogSimulation(design, { costs: blogJobCosts, seed: 7143, demand: {
			openingPosts: 12, authorForPost: () => 1, readerCount: 2, readerTime: reader => reader ? 50 : 44, authorPageEvery: 99, publishes: 1, verifyAt: 950,
		} });
		trial.advanceTo(blogInterval);
		// The page asked for at 44 ms takes 6 ms and is delivered at 50 ms exactly. The reader arriving at 50 ms has not been seen.
		expect(trial.metrics()).toMatchObject({ 'Post pages offered': 1, 'Post pages missing': 0 });
		trial.advanceTo(2 * blogInterval);
		expect(trial.metrics()).toMatchObject({ 'Post pages offered': 2, 'Post pages missing': 0 });
	});

	it('gives the same result whatever the size of the steps', () => {
		const workload = { demand: blogWorkloads['Read surge'], costs: blogJobCosts, seed: 7143 };
		const fine = blogSimulation(design, workload), coarse = blogSimulation(design, workload);
		everyStep(fine, 4000);
		for (let time = 1000; time <= 4000; time += 1000) coarse.advanceTo(time);
		expect(coarse.metrics()).toEqual(fine.metrics());
		expect(coarse.evidence?.()).toEqual(fine.evidence?.());
		expect(fine.evidence?.()[0].rows.length).toBeGreaterThan(0);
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

});
