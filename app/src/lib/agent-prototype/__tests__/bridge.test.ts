import { describe, it, expect, beforeEach } from 'vitest';
import { RequestBridge } from '../bridge';
import type { Simulation } from '../../game/simulation-v2';
import type { Packet, PacketMeta } from '../../game/types';
import { DISPLAY_TIME_SCALE } from '../../game/types';
import type { Result } from '../MockBackend';

/**
 * Lightweight stub of `Simulation` exposing only what RequestBridge touches.
 * Captures emitted packets so tests can drive the response side manually.
 */
class FakeSim {
	emitted: { meta: PacketMeta; requestId: string }[] = [];
	emitAccepts: boolean = true;
	onResponseArrival: ((requestId: string, packet: Packet) => void) | null = null;

	emitRequest(meta: PacketMeta, requestId: string): boolean {
		if (!this.emitAccepts) return false;
		this.emitted.push({ meta: { ...meta, userRequestId: requestId }, requestId });
		return true;
	}

	deliverResponse(requestId: string, status = 200): void {
		const stamped = this.emitted.find((e) => e.requestId === requestId);
		const meta: PacketMeta = stamped
			? { ...stamped.meta, purpose: 'response', httpStatus: status as 200 }
			: { userRequestId: requestId, requestType: 'register', purpose: 'response', httpStatus: status as 200 };
		const pkt: Packet = {
			id: `pkt-${requestId}`, edgeId: 'e1', progress: 1,
			direction: 'reverse', size: 1, meta,
		};
		this.onResponseArrival?.(requestId, pkt);
	}
}

const okMock: Result<{ username: string }> = { ok: true, data: { username: 'alice' }, latency_ms: 0 };

function makeBridge(sim: FakeSim, opts?: { timeoutMs?: number }): RequestBridge {
	return new RequestBridge(sim as unknown as Simulation, opts);
}

describe('RequestBridge', () => {
	let sim: FakeSim;

	beforeEach(() => {
		sim = new FakeSim();
	});

	it('dispatch returns an unresolved handle and emits a packet', () => {
		const bridge = makeBridge(sim);
		const handle = bridge.dispatch({
			button: 'register', agentId: 'a1',
			requestType: 'register', httpMethod: 'POST', endpoint: '/api/register',
			clickArgs: { username: 'alice' },
			mockResult: okMock,
		});

		expect(handle.resolved).toBe(false);
		expect(handle.button).toBe('register');
		expect(sim.emitted.length).toBe(1);
		expect(sim.emitted[0].meta.endpoint).toBe('/api/register');
		expect(bridge.pendingCount).toBe(1);
	});

	it('onResponseArrival resolves the handle with the mock data and observed latency', () => {
		const bridge = makeBridge(sim);
		const handle = bridge.dispatch<{ username: string }>({
			button: 'register', agentId: 'a1',
			requestType: 'register', httpMethod: 'POST', endpoint: '/api/register',
			clickArgs: {}, mockResult: okMock,
		});

		// Advance bridge time, then deliver the response.
		bridge.advanceTime(500); // 500 game-ms = 5ms display
		sim.deliverResponse(handle.requestId, 200);

		expect(handle.resolved).toBe(true);
		expect(handle.result?.ok).toBe(true);
		if (handle.result?.ok) {
			expect(handle.result.data.username).toBe('alice');
			expect(handle.result.latency_ms).toBeCloseTo(500 / DISPLAY_TIME_SCALE, 5);
		}
		expect(bridge.pendingCount).toBe(0);
	});

	it('500 response resolves as ok:false with http_500 reason', () => {
		// Note: 404 specifically is now promoted to success when mockResult.ok=true
		// (see the dedicated test below). Other non-200 statuses still fail.
		const bridge = makeBridge(sim);
		const handle = bridge.dispatch({
			button: 'fetch_post', agentId: 'a1',
			requestType: 'fetch_post', httpMethod: 'GET', endpoint: '/api/posts',
			clickArgs: {}, mockResult: okMock,
		});

		sim.deliverResponse(handle.requestId, 500);

		expect(handle.resolved).toBe(true);
		expect(handle.result?.ok).toBe(false);
		if (!handle.result?.ok) expect(handle.result?.reason).toBe('http_500');
	});

	it('404 with mockResult.ok=true is promoted to success (sim store divergence)', () => {
		// publish_post might admit-drop, leaving MockBackend with the post but
		// the simulation store without it. fetch_post then 404s. Since
		// MockBackend is the source of truth for typed payloads, the bridge
		// promotes the 404 to success and delivers the mock data.
		const bridge = makeBridge(sim);
		const handle = bridge.dispatch<{ username: string }>({
			button: 'fetch_post', agentId: 'a1',
			requestType: 'fetch_post', httpMethod: 'GET', endpoint: '/api/posts',
			clickArgs: {}, mockResult: okMock,
		});

		sim.deliverResponse(handle.requestId, 404);

		expect(handle.resolved).toBe(true);
		expect(handle.result?.ok).toBe(true);
		if (handle.result?.ok) {
			expect(handle.result.data.username).toBe('alice');
		}
	});

	it('404 with mockResult.ok=false stays failed (real not-found)', () => {
		const bridge = makeBridge(sim);
		const handle = bridge.dispatch({
			button: 'fetch_post', agentId: 'a1',
			requestType: 'fetch_post', httpMethod: 'GET', endpoint: '/api/posts',
			clickArgs: {},
			mockResult: { ok: false, reason: 'no_such_post', latency_ms: 0 },
		});

		sim.deliverResponse(handle.requestId, 404);

		expect(handle.resolved).toBe(true);
		expect(handle.result?.ok).toBe(false);
		if (!handle.result?.ok) expect(handle.result?.reason).toBe('http_404');
	});

	it('timeout sweep resolves stale pending entries', () => {
		const bridge = makeBridge(sim, { timeoutMs: 1000 });
		const handle = bridge.dispatch({
			button: 'login', agentId: 'a1',
			requestType: 'login', httpMethod: 'POST', endpoint: '/api/login',
			clickArgs: {}, mockResult: okMock,
		});

		// Advance past the timeout. Bridge runs the sweep on every advanceTime.
		bridge.advanceTime(1500);

		expect(handle.resolved).toBe(true);
		expect(handle.result?.ok).toBe(false);
		if (!handle.result?.ok) expect(handle.result?.reason).toBe('timeout');
		expect(bridge.pendingCount).toBe(0);
	});

	it('admit-drop (sim refused the packet) resolves the handle immediately', () => {
		sim.emitAccepts = false;
		const bridge = makeBridge(sim);
		const handle = bridge.dispatch({
			button: 'register', agentId: 'a1',
			requestType: 'register', httpMethod: 'POST', endpoint: '/api/register',
			clickArgs: {}, mockResult: okMock,
		});

		expect(handle.resolved).toBe(true);
		expect(handle.result?.ok).toBe(false);
		if (!handle.result?.ok) expect(handle.result?.reason).toBe('admit_dropped');
	});

	it('fires click listeners only when handle resolves, with measured latency', () => {
		const bridge = makeBridge(sim);
		const clicks: { button: string; ok: boolean; latency_ms: number }[] = [];
		bridge.onClick((c) => clicks.push({ button: c.button, ok: c.ok, latency_ms: c.latency_ms }));

		const h = bridge.dispatch({
			button: 'search', agentId: 'a1',
			requestType: 'search', httpMethod: 'GET', endpoint: '/api/search',
			clickArgs: {}, mockResult: okMock,
		});

		// Issue alone shouldn't fire a click.
		expect(clicks.length).toBe(0);

		bridge.advanceTime(800);
		sim.deliverResponse(h.requestId, 200);

		expect(clicks.length).toBe(1);
		expect(clicks[0].ok).toBe(true);
		expect(clicks[0].latency_ms).toBeCloseTo(8, 5);
	});

	it('out-of-order responses resolve their respective handles correctly', () => {
		const bridge = makeBridge(sim);
		const h1 = bridge.dispatch({
			button: 'register', agentId: 'a1',
			requestType: 'register', httpMethod: 'POST', endpoint: '/api/register',
			clickArgs: {}, mockResult: okMock,
		});
		const h2 = bridge.dispatch({
			button: 'login', agentId: 'a1',
			requestType: 'login', httpMethod: 'POST', endpoint: '/api/login',
			clickArgs: {}, mockResult: okMock,
		});

		// Resolve in reverse order.
		sim.deliverResponse(h2.requestId, 200);
		sim.deliverResponse(h1.requestId, 200);

		expect(h1.resolved && h2.resolved).toBe(true);
		expect(bridge.pendingCount).toBe(0);
	});
});
