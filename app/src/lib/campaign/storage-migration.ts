import type { Installation } from './equipment';
import { recipeControl } from './workshop-design';

/** Preserve the selected layout, cables and copy policy from a dual-store board. */
export function restoreStorage(chapter: string, board: Installation) {
	if (chapter === 'marketplace') {
		const s = board.nodes.find(n => n.tool === 'app')?.settings;
		if (!s || s.productStore) return board;
		const db = board.nodes.find(n => n.tool === 'db');
		const events = s.events;
		s.productStore = s.product === 'MongoDB document' ? 'MongoDB' : 'PostgreSQL';
		if (db) Object.assign(db.settings, {
			product: s.productStore === 'MongoDB' ? 'Category tables' : s.product ?? 'Book columns',
			eventIndex: events === 'SQL ordered index' ? 'Enabled' : 'Disabled',
			friendIndex: s.network === 'SQL index' ? 'Enabled' : 'Disabled',
		});
		s.events = events === 'Cassandra by user' ? 'Cassandra' : events === 'DynamoDB by event' ? 'DynamoDB' : 'PostgreSQL';
		for (const n of board.nodes) if (n.tool === 'cassandra' || n.tool === 'dynamo')
			Object.assign(n.settings, {historyKey: n.tool === 'cassandra' ? 'User' : 'Event', historyOrder:'Newest first'});
		s.contacts = s.network === 'Neo4j' ? 'Neo4j' : 'PostgreSQL';
		s.neighborLimit = s.depth?.includes('cap') ? '8' : 'All';
		if (s.neighborLimit === '8') s.depth = '2 hops';
		delete s.network;
		delete s.product;
		return board;
	}
	if (chapter !== 'blog-data' && chapter !== 'byline') return board;
	const app = board.nodes.find((n) => n.tool === 'app');
	const db = board.nodes.find((n) => n.tool === 'db');
	const mongo = board.nodes.find((n) => n.tool === 'mongo');
	if (!mongo) return board;
	const keepMongo = !db || app?.settings.schemaStore === 'MongoDB';
	const drop = keepMongo ? db : mongo;
	if (drop) {
		board.nodes = board.nodes.filter((n) => n !== drop);
		board.links = board.links.filter(([a, b]) => a !== drop.id && b !== drop.id);
	}
	if (keepMongo) {
		Object.assign(mongo, { tool: 'db', art: 'postgresql', label: 'PostgreSQL' });
		const old = 'blogSchema/layout/Schema layout';
		mongo.settings[recipeControl('blog-schema-design', 'layout')] =
			mongo.settings[old] === 'MongoDB embedded author' ? 'Copy author name' : 'PostgreSQL tables';
		delete mongo.settings[old];
	}
	if (app) delete app.settings.schemaStore;
	return board;
}
