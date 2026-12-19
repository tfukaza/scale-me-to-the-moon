type Slot = { name: string; kind: string; optional?: boolean };
export type Catalog = Readonly<Record<string, readonly Slot[] | { variants: readonly string[] }>>;
export type Part =
	| { kind: string; variant: string }
	| { kind: string; slots: Readonly<Record<string, Part>> };
export type ContractError = { path: string; expected: string; received: string };

type Failure = { ok: false; error: ContractError };
type Built = Failure | { ok: true; part: Part };
type Output = { name: string; kind: string; optional: boolean; part: Part | undefined };

function record(value: unknown): value is Record<string, unknown> {
	if (!value || typeof value !== 'object') return false;
	const prototype = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}

function reject(path: string, expected: string, value: unknown): Failure {
	const received = record(value) ? (typeof value.kind === 'string' ? value.kind : 'object')
		: Array.isArray(value) ? 'array' : value === undefined ? 'missing' : String(value);
	return { ok: false, error: { path, expected, received } };
}

/** Bad catalog definitions are authoring errors. Bad deliveries are ordinary
 * outcomes. Both directions validate the whole tree before releasing parts. */
export class AssemblyCatalog {
	private readonly shapes = new Map<string, ReadonlyMap<string, Slot>>();
	private readonly leaves = new Map<string, Set<string>>();

	constructor(catalog: Catalog) {
		const pending = new Set<string>();
		const register = (kind: string) => {
			if (this.shapes.has(kind) || this.leaves.has(kind)) return;
			if (!kind || !Object.hasOwn(catalog, kind)) throw new RangeError('Unknown kind ' + kind);
			if (pending.has(kind)) throw new RangeError('Cyclic assembly ' + kind);
			const definition = catalog[kind];
			if ('variants' in definition) {
				const variants = new Set(definition.variants);
				if (!variants.size || variants.size !== definition.variants.length ||
					definition.variants.some(value => typeof value !== 'string' || !value))
					throw new RangeError('Invalid variants for ' + kind);
				this.leaves.set(kind, variants);
				return;
			}
			pending.add(kind);
			const slots = new Map<string, Slot>();
			if (!definition.length) throw new RangeError('Empty assembly ' + kind);
			for (const slot of definition) {
				if (!slot.name || slots.has(slot.name) || (slot.optional !== undefined && typeof slot.optional !== 'boolean'))
					throw new RangeError('Invalid slot ' + kind + '.' + slot.name);
				slots.set(slot.name, { ...slot });
				register(slot.kind);
			}
			this.shapes.set(kind, slots);
			pending.delete(kind);
		};
		for (const kind of Object.keys(catalog)) register(kind);
	}

	private build(kind: string, input: unknown, path: string, ancestors: Set<object>): Built {
		const slots = this.shapes.get(kind);
		if (!slots && !ancestors.size) return reject(path, 'assembly', kind);
		if (!record(input)) return reject(path, kind, input);
		if (ancestors.has(input)) return reject(path, kind, 'cycle');
		if (input.kind !== kind) return reject(path, kind, input);
		const field = slots ? 'slots' : 'variant';
		for (const key of Object.keys(input))
			if (key !== 'kind' && key !== field) return reject(path + '.' + key, 'no field', input[key]);
		if (!slots) {
			const variants = this.leaves.get(kind)!;
			const variant = input.variant;
			if (typeof variant !== 'string' || !variants.has(variant))
				return reject(path + '.variant', [...variants].join(' | '), variant);
			return { ok: true, part: { kind, variant } };
		}
		const values = input.slots;
		if (!record(values)) return reject(path + '.slots', 'slots', values);
		for (const name of Object.keys(values))
			if (!slots.has(name)) return reject(path + '.' + name, 'no slot', values[name]);
		ancestors.add(input);
		const parts = new Map<string, Part>();
		for (const slot of slots.values()) {
			const supplied = Object.hasOwn(values, slot.name);
			if (!supplied && slot.optional) continue;
			const child = this.build(slot.kind, supplied ? values[slot.name] : undefined, path + '.' + slot.name, ancestors);
			if (!child.ok) return child;
			parts.set(slot.name, child.part);
		}
		ancestors.delete(input);
		return { ok: true, part: { kind, slots: Object.fromEntries(parts) } };
	}

	assemble(expected: string, parts: Readonly<Record<string, Part>>): Built {
		return this.build(expected, { kind: expected, slots: parts }, expected, new Set());
	}

	disassemble(expected: string, input: unknown): Failure | { ok: true; outputs: readonly Output[] } {
		const result = this.build(expected, input, expected, new Set());
		if (!result.ok) return result;
		if (!('slots' in result.part)) return reject(expected, 'assembly', expected);
		const { slots } = result.part;
		const outputs = Array.from(this.shapes.get(expected)!.values(), ({ name, kind, optional = false }) => ({
			name, kind, optional, part: Object.hasOwn(slots, name) ? slots[name] : undefined,
		}));
		return { ok: true, outputs };
	}
}
