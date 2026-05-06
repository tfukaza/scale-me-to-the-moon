import { describe, it, expect } from 'vitest';
import { computePortPositions, resolvePortSpec } from '../grid';
import type { NodeDef, EdgeDef } from '../types';

function mkNode(overrides: Partial<NodeDef> & { id: string; x: number; y: number }): NodeDef {
	return {
		type: 'server',
		label: overrides.id,
		maxQueueSize: 16,
		...overrides,
	} as NodeDef;
}

function mkEdge(overrides: Partial<EdgeDef> & { id: string; from: string; to: string }): EdgeDef {
	return {
		linkType: 'lan',
		fromAdapterSpeed: 1000,
		toAdapterSpeed: 1000,
		fromAdapterIp: '10.0.0.1',
		toAdapterIp: '10.0.0.2',
		...overrides,
	} as EdgeDef;
}

describe('resolvePortSpec', () => {
	const node = mkNode({
		id: 'a', x: 100, y: 200,
		containerSize: { width: 400, height: 300 },
	});

	it('places a left-side port at the node\'s left edge with optional y align', () => {
		const info = resolvePortSpec(node, { kind: 'side', side: 'left', align: -50 });
		expect(info).toEqual({ x: -100, y: 150, side: 'left' });
	});

	it('places a right-side port at the node\'s right edge centered when no align', () => {
		const info = resolvePortSpec(node, { kind: 'side', side: 'right' });
		expect(info).toEqual({ x: 300, y: 200, side: 'right' });
	});

	it('places a top/bottom port using align as the x offset', () => {
		const top = resolvePortSpec(node, { kind: 'side', side: 'top', align: 20 });
		expect(top).toEqual({ x: 120, y: 50, side: 'top' });
		const bottom = resolvePortSpec(node, { kind: 'side', side: 'bottom' });
		expect(bottom).toEqual({ x: 100, y: 350, side: 'bottom' });
	});

	it('places an inside-kind port at the absolute offset from node center', () => {
		const info = resolvePortSpec(node, { kind: 'inside', x: 30, y: -40, side: 'right' });
		expect(info).toEqual({ x: 130, y: 160, side: 'right' });
	});

	it('places a corner-kind port at the matching corner', () => {
		// node center (100, 200), size 400x300 → tl=(-100, 50), tr=(300, 50), bl=(-100, 350), br=(300, 350)
		expect(resolvePortSpec(node, { kind: 'corner', corner: 'tl' })).toEqual({ x: -100, y: 50, side: 'top' });
		expect(resolvePortSpec(node, { kind: 'corner', corner: 'tr' })).toEqual({ x: 300, y: 50, side: 'top' });
		expect(resolvePortSpec(node, { kind: 'corner', corner: 'bl' })).toEqual({ x: -100, y: 350, side: 'bottom' });
		expect(resolvePortSpec(node, { kind: 'corner', corner: 'br' })).toEqual({ x: 300, y: 350, side: 'bottom' });
	});

	it('proxy-kind falls through to node center for now (Phase 5.2 wires resolution)', () => {
		const info = resolvePortSpec(node, { kind: 'proxy', through: 'other.outside' });
		expect(info).toEqual({ x: 100, y: 200, side: 'right' });
	});
});

describe('computePortPositions — declared ports', () => {
	it('uses node.ports[fromPortId/toPortId] when the edge references it', () => {
		const a = mkNode({
			id: 'a', x: 0, y: 0,
			containerSize: { width: 200, height: 200 },
			ports: { 'out': { kind: 'side', side: 'right', align: -25 } },
		});
		const b = mkNode({
			id: 'b', x: 600, y: 100,
			containerSize: { width: 200, height: 200 },
			ports: { 'in': { kind: 'side', side: 'left', align: 40 } },
		});
		const edge = mkEdge({ id: 'e', from: 'a', to: 'b', fromPortId: 'out', toPortId: 'in' });

		const ports = computePortPositions([a, b], [edge]);

		expect(ports.get('e-from')).toEqual({ x: 100, y: -25, side: 'right' });
		expect(ports.get('e-to')).toEqual({ x: 500, y: 140, side: 'left' });
	});

	it('falls back to default distribution when no port spec is referenced', () => {
		const a = mkNode({ id: 'a', x: 0, y: 0 });
		const b = mkNode({ id: 'b', x: 400, y: 0 });
		const edge = mkEdge({ id: 'e', from: 'a', to: 'b' });

		const ports = computePortPositions([a, b], [edge]);
		const fromInfo = ports.get('e-from');
		const toInfo = ports.get('e-to');

		expect(fromInfo?.side).toBe('right');
		expect(toInfo?.side).toBe('left');
		// Default distribution centers single-edge ports vertically (snapped).
		expect(fromInfo?.y).toBe(0);
		expect(toInfo?.y).toBe(0);
	});

	it('declared port on one end coexists with default distribution on the other', () => {
		const a = mkNode({
			id: 'a', x: 0, y: 0,
			containerSize: { width: 200, height: 200 },
			ports: { 'out': { kind: 'side', side: 'right', align: 30 } },
		});
		const b = mkNode({ id: 'b', x: 400, y: 0 });
		const edge = mkEdge({ id: 'e', from: 'a', to: 'b', fromPortId: 'out' });

		const ports = computePortPositions([a, b], [edge]);
		expect(ports.get('e-from')).toEqual({ x: 100, y: 30, side: 'right' });
		// 'to' end uses default distribution → centered on b's left side
		expect(ports.get('e-to')?.side).toBe('left');
	});
});
