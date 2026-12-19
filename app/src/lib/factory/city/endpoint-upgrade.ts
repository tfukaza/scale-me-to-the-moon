import type { Grid } from '../../game/resources/module-grid';
import { defaultRoof, lookupGrid, type RoofSize } from '../../game/resources/node-program';
import { canonicalEndpoint, installedEndpoints, legacyOperations } from './app-program';
import type { Programs } from './application-roof';
import type { Layout, Unit } from './network';
import type { Operation } from './operations';

export interface HandlerImport {
	readonly source: Operation;
	readonly size: RoofSize;
	readonly grid: Grid;
}

/** Old installs eagerly fitted even disabled handlers. Compare against those
 * original sockets, including each host's source and footprint. An empty
 * circuit, redirected Call or changed exit is a deliberate edit. */
function original(source: 'feed' | 'briefing' | 'read' | 'replica', size: RoofSize, host?: Unit) {
	if (source === 'read')
		return lookupGrid(host?.replicaShare === 100 ? 'reader' : 'writer',
			host?.cacheReads === false ? undefined : 'cache', false, size);
	return lookupGrid(source === 'replica' ? 'reader' :
		source === 'feed' && host?.feedSource !== 'posts' ? 'chat' : 'writer', undefined, false, size);
}

function migrate(saved: Programs, host?: Unit) {
	const size = host?.roofSize ?? defaultRoof;
	const programs = { ...saved };
	const imports: HandlerImport[] = [];
	const blocked = new Set(host?.roofRepairs);
	delete programs['private-report'];
	for (const source of legacyOperations) {
		const old = programs[source];
		if (!old) continue;
		delete programs[source];
		const endpoint = canonicalEndpoint(source);
		const current = programs[endpoint];
		const oldGrid = JSON.stringify(old);
		const currentGrid = JSON.stringify(current);
		const oldEdited = oldGrid !== JSON.stringify(original(source, size, host));
		const currentEdited = current && currentGrid !== JSON.stringify(original(endpoint, size, host));
		if (current && currentEdited && oldEdited && currentGrid !== oldGrid)
			imports.push({ source: endpoint, size, grid: current }, { source, size, grid: old });
		const onlyLegacy = host?.operations?.includes(source) && !host.operations.includes(endpoint);
		if (!current || (!currentEdited && (oldEdited || onlyLegacy))) {
			programs[endpoint] = old;
			if (blocked.has(source)) blocked.add(endpoint);
			else blocked.delete(endpoint);
		}
		blocked.delete(source);
	}
	return { programs, imports, blocked };
}

/** Normalize a design before fitting defaults. Keep the actual grids by
 * reference so old requests finish on the program they entered. */
export function upgradeEndpoints(layout: Layout) {
	const template = layout.appTemplate;
	if (template && (template.briefing || template.replica || template['private-report'])) {
		const { programs, imports } = migrate(template);
		layout.appTemplate = programs;
		if (imports.length) layout.appTemplateImports = imports;
	}
	for (const host of layout.units) {
		if (host.role !== 'app') continue;
		const saved = host.programs;
		if (saved && (saved.briefing || saved.replica || saved['private-report'])) {
			const { programs, imports, blocked } = migrate(saved, host);
			host.programs = programs;
			if (imports.length) host.handlerImports = imports;
			if (host.roofRepairs) host.roofRepairs = [...blocked];
		}
		if (host.operations) host.operations = installedEndpoints(host.operations);
		if (host.roofRepairs) host.roofRepairs = installedEndpoints(host.roofRepairs);
	}
}
