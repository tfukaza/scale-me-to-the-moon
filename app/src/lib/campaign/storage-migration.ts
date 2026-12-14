import type { Installation } from './equipment';
import { recipeControl } from './workshop-design';

/** Preserve the selected layout, cables and copy policy from a dual-store board. */
export function restoreStorage(chapter: string, board: Installation) {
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
