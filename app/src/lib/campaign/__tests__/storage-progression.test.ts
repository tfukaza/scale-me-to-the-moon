import { expect, it } from 'vitest';
import { measure } from '../runtime';
import { installedMission } from '../workshop-run';
import { starter, solve } from '../storage-design';
import * as links from '../links-design';
import { Relationships, historyRead, productRead, supplierUpdate, checkout } from '../storage-operations';
import { restoreStorage } from '../storage-migration';
import { recipeControl } from '../workshop-design';
import { inspectorSettings } from '../inspector-profiles';

it('serves both flexible product layouts under identical load', () => {
	const id = 'product-page',
		b = starter(id);
	const tryLayout = (product: string) => {
		b.nodes.find((n) => n.tool === 'app')!.settings.product = product;
		return measure(installedMission(id, b), {}, 7143);
	};
	expect(tryLayout('Book columns').passed).toBe(false);
	expect(tryLayout('Category tables').passed).toBe(false);
	expect(tryLayout('PostgreSQL JSONB').passed).toBe(true);
	expect(tryLayout('PostgreSQL JSONB').metrics).toEqual(tryLayout('MongoDB document').metrics);
	expect(productRead('Book columns', 'shirt', false).valid).toBe(false);
});
it('merges months and stops at ten', () => {
	const bucket = historyRead('User + month', true, 365);
	expect(bucket).toMatchObject({ largest: 30, visits: 2, rows: 10 });
	expect(bucket.found).toEqual(historyRead('User', false, 365).found);
	expect(historyRead('User + month', true, 360).visits).toBe(1);
});
it('excludes existing contacts, deduplicates cycles and can miss a path under a cap', () => {
	const g = new Relationships();
	for (const name of ['a', 'b']) {
		g.connect('Jo', name);
		g.connect(name, 'Jo');
		g.connect(name, 'c');
	}
	g.connect('a', 'b');
	g.connect('other', 'unrelated');
	for (const mode of ['SQL scan', 'SQL index', 'Neo4j']) {
		expect(g.query('Jo', 2, mode)).toMatchObject({ result: ['c'], mutual: 2 });
		expect(g.query('Jo', 3, mode, 1).result).toEqual([]);
	}
});
it('supports two independent passing marketplace designs, with a real lease limit', () => {
	const id = 'market-storage',
		b = starter(id);
	solve(id, b);
	const s = b.nodes.find((n) => n.tool === 'app')!.settings;
	const run = () => measure(installedMission(id, b), {}, 7143);
	expect(run().passed).toBe(true);
	s.productStore = 'MongoDB';
	expect(run().passed).toBe(false);
	s.events = 'PostgreSQL';
	expect(run().passed).toBe(false);
	b.nodes.find(n=>n.tool === 'db')!.settings.eventIndex = 'Enabled';
	expect(run().passed).toBe(true);
	s.orders = 'Separate writes';
	expect(run().passed).toBe(false);
});
it('shows the index at acknowledgement for both link storage paths', () => {
	const id = 'creator-links',
		b = links.starter(id);
	for (const store of ['PostgreSQL', 'DynamoDB']) {
		b.nodes.find((n) => n.tool === 'app')!.settings.linkStore = store;

		const r = measure(installedMission(id, b), {}, 7143);
		expect(JSON.stringify(r.evidence)).toContain(
			store === 'DynamoDB' ? 'New code still missing' : 'New code visible',
		);
		expect(r.passed, JSON.stringify(r.metrics)).toBe(store === 'PostgreSQL');
		expect(r.metrics['Visible at confirmation (%)']).toBe(store === 'DynamoDB' ? 0 : 100);
	}
});


it('validates document fields and changes every shared supplier copy', () => {
	expect(productRead('MongoDB document', 'laptop', false, { ram_gb: '16', screen_inches: 14 }).valid).toBe(false);
	expect(productRead('PostgreSQL JSONB', 'laptop', false, { rma_gb: 16, screen_inches: 14 }).valid).toBe(false);
	expect(supplierUpdate(100, false)).toBe(101);
	expect(supplierUpdate(100, true)).toBe(1);
	expect(checkout(true, false)).toMatchObject({ placed: true, reserved: true });
	expect(checkout(true, true)).toMatchObject({ placed: false, reserved: false });
	expect(checkout(false, true)).toMatchObject({ placed: true, reserved: false });
});

it('keeps the active layout, index and cable on a legacy publishing board', () => {
	const b = starter('product-page');
	const app = b.nodes.find((n) => n.tool === 'app')!,
		mongo = b.nodes.find((n) => n.tool === 'mongo')!;
	app.settings.schemaStore = 'MongoDB';
	mongo.settings['blogSchema/layout/Schema layout'] = 'MongoDB embedded author';
	const index = recipeControl('blog-schema-design', 'index');
	mongo.settings[index] = 'No author index';
	restoreStorage('blog-data', b);
	expect(b.nodes.filter((n) => n.tool === 'db')).toEqual([mongo]);
	expect(b.links.some(([a, z]) => a === app.id && z === mongo.id)).toBe(true);
	expect(mongo.settings[index]).toBe('No author index');
	expect(mongo.settings[recipeControl('blog-schema-design', 'layout')]).toBe('Copy author name');
});


it('changes only the store, then isolates shard count on the festival board', () => {
	for (const id of ['follow-link', 'creator-links', 'split-links']) {
		const board = links.starter(id);
		const fields = board.nodes.flatMap(n => inspectorSettings(id, 'New Grad', n, board).editable.map(f => f.key));
		expect(fields).toEqual(id === 'split-links' ? [] : ['linkStore']);
		for (const solved of [false, true]) {
			if (solved) links.solve(id, board);
			for (const seed of [7143, 4919, 2, 3, 5]) {
				const result = measure(installedMission(id, board), {}, seed);
				expect(result.passed).toBe(solved);
				if (id === 'split-links') continue;
				expect(JSON.stringify(result.evidence)).not.toMatch(/shard/i);
				const fast = board.nodes.find(n => n.tool === 'app')!.settings.linkStore === 'DynamoDB';
				expect(result.metrics['Publishes within 60 ms (%)']).toBe(fast ? 100 : 0);
				expect(result.metrics['Visible at confirmation (%)']).toBe(fast ? 0 : 100);
			}
		}
	}
});

it('restores the old marketplace routing and keeps the selected physical layout on reload', () => {
	const board = starter('market-storage');
	const app = board.nodes.find(n => n.tool === 'app')!;
	delete app.settings.productStore;
	Object.assign(app.settings, {product:'PostgreSQL JSONB', orders:'Transaction', events:'Cassandra by user',
		network:'Neo4j', depth:'2 hops · cap 8'});
	restoreStorage('marketplace', board);
	const run = () => measure(installedMission('market-storage',board), {},7143);
	expect(run().passed).toBe(true);
	const cassandra = board.nodes.find(n=>n.tool==='cassandra')!;
	cassandra.settings.historyKey = 'Event';
	restoreStorage('marketplace', board);
	expect(run().passed).toBe(false);
	expect(run().metrics['Events examined']).toBeGreaterThan(10);
	app.settings.events = 'DynamoDB';
	const dynamo = board.nodes.find(n=>n.tool==='dynamo')!;
	dynamo.settings.historyKey = 'User';
	expect(run().passed).toBe(true);
	app.settings.neighborLimit = 'All';
	expect(run().passed).toBe(false);
});
