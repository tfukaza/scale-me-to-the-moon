import { byId } from './index';
import type { Entry } from './types';
import { blueprintTypes } from '../pallet/works/blueprint-catalog';
import { recipes, type Kind } from '../pallet/works/crafting';

export interface CraftPart {
	id: string;
	name: string;
	children?: readonly CraftPart[];
	optional?: boolean;
	detail?: string;
	variants?: readonly string[];
	art: { entry: Entry; variant: number } | { column: string };
}

const recipeParts = {
	tank: ['Fuel tank', 'cargo-loose-parts', 'Fuel tank', 'A copied tank is stored inside its engine plan. A shared key lets several plans fetch the same tank record.'],
	nozzle: ['Nozzle', 'cargo-loose-parts', 'Nozzle', 'Replacing a shared nozzle updates one record. Each engine that uses its key pays for a lookup.'],
	cone: ['Nose cone', 'cargo-blueprint-ingredients', 'Orange cone', 'The cone can be revised independently of the engine. Its record can be copied into the rocket plan or fetched by key.'],
	engine: ['Engine', 'cargo-blueprint-ingredients', 'Single', 'Repair crews can order an engine on its own. Press it on order or prepare it on save to shift work off the pickup path.'],
	rocket: ['Rocket', 'cargo-finished-rockets', 'Orange · Single', 'Fit Pack to turn the returned plan into a rocket. Launch crews need the requested revision by their deadline.'],
} satisfies Record<Kind, readonly [string, string, string, string]>;
const ingredients: Partial<Record<Kind, readonly Kind[]>> = recipes;

function recipePart(kind: Kind): CraftPart {
	const [name, entryId, sample, detail] = recipeParts[kind];
	const entry = byId.get(entryId);
	const variant = entry?.variants?.indexOf(sample) ?? -1;
	if (!entry || variant < 0) throw new Error('Missing gallery art for ' + sample);
	return {
		id: kind, name, detail, art: { entry, variant },
		children: ingredients[kind]?.map(recipePart),
	};
}

type BlueprintKind = keyof typeof blueprintTypes;
type BlueprintSlot = { name: string; kind: BlueprintKind; optional?: boolean };

const blueprintNames: Record<BlueprintKind, string> = {
	rocket: 'Rocket', engine: 'Engine', cone: 'Nose cone', body: 'Body',
	tank: 'Fuel tank', nozzle: 'Nozzle', pipe: 'Pipe', chamber: 'Chamber', valve: 'Relief valve',
};

function blueprintPart(kind: BlueprintKind, path: string, slot?: BlueprintSlot): CraftPart {
	const definition = blueprintTypes[kind];
	const name = slot?.name === 'chamberA' ? 'Chamber A' : slot?.name === 'chamberB' ? 'Chamber B' : blueprintNames[kind];
	return {
		id: path, name, optional: slot?.optional,
		art: { column: slot?.name ?? 'plans' },
		...('variants' in definition
			? { variants: definition.variants }
			: { children: definition.map(child => blueprintPart(child.kind, path + '.' + child.name, child)) }),
	};
}

export const craftingTrees = {
	campaign: {
		name: 'Six launch crews',
		description: 'Two assemblies turn stored parts into a rocket. Select a part to see what the crew can do with it.',
		play: '/campaign?chapter=launch-crews&goal=1',
		action: 'Play Six launch crews',
		root: recipePart('rocket'),
	},
	blueprint: {
		name: 'Blueprint Library preview',
		description: 'A customer’s drawing has named slots. Disassemble opens one assembly at a time and preserves every supplied part.',
		play: '/preview/blueprint-library/disassemble',
		action: 'Try Disassemble',
		root: blueprintPart('rocket', 'rocket'),
	},
};
