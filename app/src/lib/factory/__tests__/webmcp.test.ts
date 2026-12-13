import { afterEach, expect, it, vi } from 'vitest';
import { advanceSeconds } from '../clock';
import { Sandbox } from '../sandbox';
import { deckActions } from '../webmcp/deck';
import { available, command, executeBuild, flag, id, mountMoonTools, page, whole } from '../webmcp/tools';

afterEach(() => vi.unstubAllGlobals());

interface RegisteredTool {
	name: string;
	execute(input: unknown, options?: { signal: AbortSignal }): Promise<unknown>;
}

function browser() {
	const tools = new Map<string, RegisteredTool>();
	vi.stubGlobal('document', {
		modelContext: {
			async registerTool(tool: RegisteredTool, { signal }: { signal: AbortSignal }) {
				tools.set(tool.name, tool);
				signal.addEventListener('abort', () => tools.delete(tool.name), { once: true });
			},
		},
	});
	return tools;
}

it('validates an entire batch before running its first edit', () => {
	const install = vi.fn(() => ({ id: 'app1' }));
	const commands = {
		place: command('Install a machine.', {}, install),
		move: command('Move a machine.', { id, x: whole(0, 10) }, () => {}),
	};
	expect(() => executeBuild(commands, { edits: [
		{ action: 'place' }, { action: 'move', id: 'app1', x: 11 },
	] })).toThrow('x must be an integer');
	expect(install).not.toHaveBeenCalled();
});

it('wires new Sandbox equipment by alias and reports the applied edits when a later one fails', () => {
	const sandbox = Sandbox.workshop(7143);
	const actions = deckActions({
		board: () => sandbox.state.board,
		kinds: ['app'],
		place: (kind, point) => sandbox.install(kind, point.x, point.y),
		wire: (from, to, replace) => sandbox.connect(from, to, replace),
		unwire: ([from, to]) => sandbox.disconnect(from, to),
		move: () => {}, resize: () => {}, remove: () => {}, undo: () => {},
	});
	const result = executeBuild(actions, { edits: [
		{ action: 'place', kind: 'app', x: 204, y: 310, as: 'new' },
		{ action: 'wire', from: 'clients', to: '$new' },
		{ action: 'wire', from: 'clients', to: '$new' },
		{ action: 'unwire', id: 'wire-1' },
	] });
	expect(result).toMatchObject({ ok: false, failedIndex: 2, error: { code: 'unavailable' } });
	expect(result.applied).toHaveLength(2);
	const installed = sandbox.state.board.nodes.at(-1)!;
	expect(sandbox.state.board.links.some(([from, to]) => from === 'clients' && to === installed.id)).toBe(true);
	expect(result.applied[1]).toMatchObject({ from: 'clients', to: installed.id });
});

it('bounds pagination and leaves game records untouched', () => {
	const records = Array.from({ length: 30 }, (_, index) => index);
	expect(page(records, 20, 7)).toEqual({ items: [20, 21, 22, 23, 24, 25, 26], total: 30, nextOffset: 27 });
	expect(page(records, 31, 10)).toEqual({ items: [], total: 30, nextOffset: null });
	expect(records).toHaveLength(30);
});

it('registers the active mode, validates stepping, and detaches tools on route exit', async () => {
	const tools = browser();
	const navigate = vi.fn(async () => {});
	const sandbox = Sandbox.workshop(800);
	const expected = Sandbox.restore(JSON.stringify(sandbox.save()))!;
	const unmount = mountMoonTools('tutorial', navigate, {
		state: () => ({ seconds: sandbox.state.time }),
		inspect: { topology: () => sandbox.state.board },
		build: { undo: command('Undo.', {}, () => {}) },
		configure: { incidents: command('Control incidents.', { enabled: flag }, ({ enabled }) => sandbox.setIncidents(enabled)) },
		play: { confirm: command('Check a prerequisite.', {}, () => available(false, 'Complete the step first.')) },
		advance: seconds => advanceSeconds(sandbox, seconds),
	});
	expect(tools.size).toBe(7);
	const advance = tools.get('moon_advance')!;
	expect(await advance.execute({ seconds: 61 })).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
	expect(sandbox.state.time).toBe(0);
	expect(await advance.execute({ seconds: 60 })).toEqual({ ok: true, data: null });
	for (let second = 0; second < 60; second++) expected.tick();
	expect(sandbox.state.lastWave).toEqual(expected.state.lastWave);
	expect(sandbox.state.time).toBe(expected.state.time);

	expect(await tools.get('moon_play')!.execute({ action: 'confirm' }))
		.toMatchObject({ ok: false, error: { code: 'unavailable', message: 'Complete the step first.' } });
	const cancelled = new AbortController();
	cancelled.abort();
	expect(await advance.execute({ seconds: 1 }, { signal: cancelled.signal }))
		.toMatchObject({ ok: false, error: { code: 'cancelled' } });
	unmount();
	expect(tools.size).toBe(0);
	expect(await advance.execute({ seconds: 1 })).toMatchObject({ ok: false, error: { code: 'cancelled' } });
	const unmountHome = mountMoonTools('home', navigate);
	expect([...tools.keys()].sort()).toEqual(['moon_get_state', 'moon_open_mode']);
	expect(await tools.get('moon_get_state')!.execute({})).toMatchObject({ data: { availableModes: ['tutorial', 'factory'] } });
	expect(await tools.get('moon_open_mode')!.execute({ mode: 'sandbox' })).toMatchObject({ ok: false });
	expect(await tools.get('moon_open_mode')!.execute({ mode: 'everything' })).toMatchObject({ ok: false });
	expect(navigate).not.toHaveBeenCalled();
	expect(await tools.get('moon_open_mode')!.execute({ mode: 'factory' })).toMatchObject({ ok: true });
	expect(navigate).toHaveBeenCalledExactlyOnceWith('/factory?desk=contracts');
	unmountHome();
});

it('works without a browser WebMCP implementation', () => {
	vi.stubGlobal('document', {});
	expect(() => mountMoonTools('home', async () => {})()).not.toThrow();
});
