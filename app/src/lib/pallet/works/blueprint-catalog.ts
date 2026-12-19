import { AssemblyCatalog, type Catalog } from '../../game/resources/assembly';

export const pipeColors = ['Purple', 'Green', 'Orange'] as const;
const pipeNames = new Map<string, string>(pipeColors.map(color => [color, color + ' pipe']));

export function pipeName(cargo?: string) {
	return cargo === undefined ? undefined : pipeNames.get(cargo);
}

const banded = { variants: pipeColors.flatMap(color => [1, 2, 3].map(n => color + ' × ' + n)) };
const grades = { variants: ['Standard', 'Reinforced'] } as const;

/** One vocabulary for the library. The order of the slots fixes the order
 * of the sockets, even when a caller leaves an optional part out. */
export const blueprintTypes = {
	pipe: banded, valve: banded,
	tank: { variants: [...grades.variants, 'Cryogenic'] }, nozzle: grades, chamber: grades, cone: grades, body: grades,
	engine: [
		{ name: 'tank', kind: 'tank' },
		{ name: 'nozzle', kind: 'nozzle' },
		{ name: 'pipe', kind: 'pipe' },
		{ name: 'chamberA', kind: 'chamber' },
		{ name: 'chamberB', kind: 'chamber', optional: true },
		{ name: 'valve', kind: 'valve', optional: true },
	] as const,
	rocket: [
		{ name: 'cone', kind: 'cone' },
		{ name: 'body', kind: 'body' },
		{ name: 'engine', kind: 'engine' },
	] as const,
} satisfies Catalog;
export const blueprintCatalog = new AssemblyCatalog(blueprintTypes);
