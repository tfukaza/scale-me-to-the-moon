import { sandboxEnabled, standaloneLevelsEnabled } from '../../release';

type Schema = Record<string, unknown>;
type Field<T> = {
	schema: Schema;
	parse: (value: unknown, name: string) => T;
	optional?: true;
};
type Fields = Record<string, Field<unknown>>;
type Values<F extends Fields> = { [K in keyof F]: ReturnType<F[K]['parse']> };

class ToolError extends Error {
	constructor(readonly code: 'invalid_input' | 'unavailable' | 'not_found' | 'cancelled', message: string) {
		super(message);
	}
}

export function available(value: unknown, message: string): asserts value {
	if (!value) throw new ToolError('unavailable', message);
}

export function find<T>(value: T | undefined, kind: string, id: string): T {
	if (value === undefined) throw new ToolError('not_found', `No ${kind} with ID "${id}".`);
	return value;
}

function invalid(message: string): never {
	throw new ToolError('invalid_input', message);
}

function record(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('Expected an input object.');
	return value as Record<string, unknown>;
}

function number(minimum: number, maximum: number, integer: boolean): Field<number> {
	return {
		schema: { type: integer ? 'integer' : 'number', minimum, maximum },
		parse(value, name) {
			if (typeof value !== 'number' || !Number.isFinite(value) || (integer && !Number.isSafeInteger(value))
				|| value < minimum || value > maximum) invalid(`${name} must be ${integer ? 'an integer' : 'a number'} from ${minimum} to ${maximum}.`);
			return value;
		},
	};
}
export const whole = (min: number, max: number) => number(min, max, true);
export const coordinate = number(-100_000, 100_000, false);
export const position = { x: coordinate, y: coordinate };
export function string(maxLength: number): Field<string> {
	return {
		schema: { type: 'string', minLength: 1, maxLength },
		parse(value, name) {
			if (typeof value !== 'string' || !value.trim() || value.length > maxLength)
				invalid(`${name} must be a nonblank string of at most ${maxLength} characters.`);
			return value;
		},
	};
}
export const id = string(120);
export const flag: Field<boolean> = {
	schema: { type: 'boolean' },
	parse(value, name) {
		if (typeof value !== 'boolean') invalid(`${name} must be a boolean.`);
		return value;
	},
};

export function choices<const T extends string | number>(options: readonly T[]): Field<T> {
	return {
		schema: { type: typeof options[0], enum: options },
		parse(value, name) {
			const match = options.find((option) => option === value);
			if (match === undefined) invalid(`${name} must be one of: ${options.join(', ')}.`);
			return match;
		},
	};
}

export function optional<T>(field: Field<T>): Field<T | undefined> {
	return {
		schema: field.schema, optional: true,
		parse: (value, name) => value === undefined ? undefined : field.parse(value, name),
	};
}

function object(fields: Fields): Schema {
	return {
		type: 'object',
		properties: Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.schema])),
		required: Object.keys(fields).filter(key => !fields[key].optional),
		additionalProperties: false,
	};
}

function parse<F extends Fields>(input: Record<string, unknown>, fields: F): Values<F> {
	for (const key of Object.keys(input)) {
		if (!Object.hasOwn(fields, key)) invalid(`Unexpected field "${key}".`);
	}
	return Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.parse(input[key], key)])) as Values<F>;
}

type Command = {
	schema: Schema;
	prepare: (input: Record<string, unknown>) => (references: ReadonlyMap<string, string>) => unknown;
};
type Commands = Record<string, Command>;
type Inspectors = Record<string, (input: { id?: string; offset: number; limit: number }) => unknown>;

export function command<F extends Fields>(description: string, fields: F, run: (value: Values<F>) => unknown): Command {
	return {
		schema: { ...object(fields), description },
		prepare(input) {
			const values = parse(input, fields);
			return references => {
				const resolved = { ...values };
				for (const key of Object.keys(fields) as (keyof F)[]) {
					const field = fields[key];
					const value = values[key];
					// Only ID fields can interpolate references. Setting values and labels are literal.
					if (field.schema === id.schema && typeof value === 'string' && value.startsWith('$')) {
						resolved[key] = find(references.get(value.slice(1)), 'earlier build result', value) as Values<F>[keyof F];
					}
				}
				return run(resolved);
			};
		},
	};
}

function commandSchema(commands: Commands): Schema {
	return {
		type: 'object',
		oneOf: Object.entries(commands).map(([action, definition]) => ({
			...definition.schema,
			properties: { action: { type: 'string', const: action }, ...record(definition.schema.properties) },
			required: ['action', ...(definition.schema.required as string[])],
		})),
	};
}

function prepare(commands: Commands, input: Record<string, unknown>) {
	const { action, ...args } = input;
	if (typeof action !== 'string' || !Object.hasOwn(commands, action))
		invalid(`Choose an action: ${Object.keys(commands).join(', ')}.`);
	return commands[action].prepare(args);
}

function checkAbort(signal: AbortSignal, request?: AbortSignal) {
	if (signal.aborted || request?.aborted) throw new ToolError('cancelled', 'This game tool call was cancelled.');
}

function failure(error: unknown) {
	if (error instanceof ToolError) return { code: error.code, message: error.message };
	console.error('Scale Me to the Moon WebMCP tool failed', error);
	return { code: 'internal', message: 'The game could not complete the action. Check the current state before retrying.' };
}

export function executeBuild(commands: Commands, input: unknown, check = () => {}) {
	const args = record(input);
	if (Object.keys(args).some(key => key !== 'edits') || !Array.isArray(args.edits)
		|| args.edits.length < 1 || args.edits.length > 12) invalid('Provide between 1 and 12 edits.');
	const aliases = new Set<string>();
	const prepared = args.edits.map(item => {
		const { as, ...edit } = record(item);
		if (as === undefined) return { run: prepare(commands, edit) };
		const alias = string(32).parse(as, 'as');
		if (!['place', 'build_platform', 'import_platform', 'wire', 'reroute'].includes(String(edit.action))
			|| !/^[a-zA-Z][\w-]*$/.test(alias) || aliases.has(alias))
			invalid('Use a unique alias starting with a letter on an edit that returns an ID.');
		aliases.add(alias);
		return { run: prepare(commands, edit), alias };
	});
	const references = new Map<string, string>();
	const applied: unknown[] = [];
	for (const [index, edit] of prepared.entries()) {
		try {
			check();
			const result = edit.run(references);
			if (edit.alias && result && typeof result === 'object' && 'id' in result && typeof result.id === 'string')
				references.set(edit.alias, result.id);
			applied.push(result ?? null);
		} catch (error) {
			return { ok: false, error: failure(error), failedIndex: index, applied };
		}
	}
	return { ok: true, applied };
}

export function page<T>(items: readonly T[], offset: number, limit: number, newestFirst = false) {
	const end = Math.min(items.length, offset + limit);
	const results = newestFirst
		? items.slice(items.length - end, Math.max(0, items.length - offset)).reverse()
		: items.slice(offset, end);
	return { items: results, total: items.length, nextOffset: end < items.length ? end : null };
}

const routes = {
	home: '/', tutorial: '/tutorial/news', factory: '/factory?desk=contracts',
	sandbox: '/sandbox', everything: '/everything',
} as const;
export type Mode = keyof typeof routes;
const availableModes = (Object.keys(routes) as Mode[]).filter(mode => {
	if (mode === 'sandbox') return sandboxEnabled;
	if (mode === 'everything') return standaloneLevelsEnabled;
	return true;
});

interface Tool {
	name: string;
	description: string;
	inputSchema: Schema;
	annotations: { readOnlyHint: boolean; untrustedContentHint: boolean };
	execute: (input: unknown, options?: { signal: AbortSignal }) => Promise<unknown>;
}

interface ModelContext {
	registerTool(tool: Tool, options: { signal: AbortSignal }): Promise<void> | void;
	waitForToolsUntil?(promise: Promise<void>): void;
}
interface Game {
	state: () => Record<string, unknown>;
	inspect: Inspectors;
	build: Commands;
	configure: Commands;
	play: Commands;
	advance: (seconds: number) => unknown;
}

export function mountMoonTools(mode: Mode, navigate: (url: string) => Promise<void>, game?: Game) {
	if (!availableModes.includes(mode)) return () => {};
	const context = (document as Document & { modelContext?: ModelContext }).modelContext;
	if (!context?.registerTool) return () => {};
	const lifetime = new AbortController();
	const definitions: Tool[] = [];
	function tool(name: string, description: string, inputSchema: Schema, readOnlyHint: boolean,
		run: (input: unknown, check: () => void) => unknown) {
		definitions.push({
			name: 'moon_' + name, description, inputSchema,
			annotations: { readOnlyHint, untrustedContentHint: name !== 'open_mode' },
			async execute(input, options) {
				const check = () => checkAbort(lifetime.signal, options?.signal);
				try {
					check();
					const result = await run(input ?? {}, check);
					// Return detached JSON, including for data backed by Svelte state proxies.
					return JSON.parse(JSON.stringify(result));
				} catch (error) {
					return { ok: false, error: failure(error) };
				}
			},
		});
	}
	const wrap = (data: unknown) => ({ ok: true, data: data ?? null });
	const destination = { mode: choices(availableModes) };
	tool('open_mode', 'Open a game mode on this tab. Discover the tools again after navigation.',
		object(destination), false, async input => {
			const next = parse(record(input), destination).mode;
			if (next !== mode) await navigate(routes[next]);
			return wrap({ mode: next, path: routes[next] });
		});
	tool('get_state', 'Read the current game objective, clock, and next actions. Start here.', object({}), true, input => {
		parse(record(input), {});
		return wrap({ mode, ...(game?.state() ?? { availableModes: availableModes.filter(mode => mode !== 'home') }) });
	});
	if (game) {
		const query = {
			topic: choices(Object.keys(game.inspect)), id: optional(id),
			offset: optional(whole(0, Number.MAX_SAFE_INTEGER)), limit: optional(whole(1, 50)),
		};
		tool('inspect', 'Inspect a game topic. Use IDs from state and topology, and nextOffset to page through records.',
			object(query), true, input => {
				const { topic, id, offset = 0, limit = 10 } = parse(record(input), query);
				return wrap(game.inspect[topic]({ id, offset, limit }));
			});
		const edits = commandSchema(game.build);
		for (const branch of edits.oneOf as Schema[]) {
			const properties = record(branch.properties);
			const action = record(properties.action).const;
			if (['place', 'build_platform', 'import_platform', 'wire', 'reroute'].includes(String(action)))
				properties.as = { type: 'string', description: 'Optional alias for this result ID. Refer to it as $alias in later edits.' };
		}
		tool('build', 'Apply up to 12 ordered construction edits. Use board coordinates and IDs. Stops at the first rejected edit.',
			{ type: 'object', properties: { edits: { type: 'array', minItems: 1, maxItems: 12, items: edits } },
				required: ['edits'], additionalProperties: false }, false,
			(input, check) => executeBuild(game.build, input, check));
		for (const group of ['configure', 'play'] as const) {
			const description = group === 'configure' ? 'Apply a game setting for this mode.' : 'Perform a gameplay action for this mode.';
			tool(group, description, commandSchema(game[group]), false, async input =>
				wrap(await prepare(game[group], record(input))(new Map())));
		}
		const step = { seconds: whole(1, 60) };
		tool('advance', 'Pause the clock and run a bounded number of simulated seconds immediately.', object(step), false,
			input => wrap(game.advance(parse(record(input), step).seconds)));
	}
	const registered = Promise.all(definitions.map(async definition => {
		await context.registerTool(definition, { signal: lifetime.signal });
	})).then(() => {}).catch(error => {
		if (!lifetime.signal.aborted) console.warn('Scale Me to the Moon could not register WebMCP tools', error);
		lifetime.abort();
	});
	context.waitForToolsUntil?.(registered);
	return () => lifetime.abort();
}
