import { describe, expect, it } from 'vitest';
import { cableDropTarget } from '../cable-target';
import { project, rimEdge, rimPoint, rimSides, unproject } from '../isometric';
import { footprintRadius, type Machine } from '../topology';

const machine = (id: string, x = 240, y = 240): Machine =>
	({ id, x, y, kind: 'app', label: id, level: 1 });

// Step outward perpendicular to a rim by a distance in CSS pixels.
function outside(node: Machine, side: (typeof rimSides)[number], pixels: number, scale: number) {
	const radius = footprintRadius(node.kind, node.art);
	const middle = project(rimPoint(node, radius, { side, offset: 0 }));
	const center = project(node);
	const [a, b] = rimEdge(radius, side);
	let x = b.y - a.y, y = a.x - b.x;
	if (x * (middle.x - center.x) + y * (middle.y - center.y) < 0) { x = -x; y = -y; }
	const length = Math.hypot(x, y) * scale;
	return unproject({ x: middle.x + x * pixels / length, y: middle.y + y * pixels / length });
}

describe('cable drop targets', () => {
	it.each([0.25, 0.5, 1, 2, 3])('accepts close drops on every rim at scale %s', scale => {
		for (const node of [machine('app'), { ...machine('modem'), kind: 'client' as const }]) {
			for (const side of rimSides) {
				expect(cableDropTarget([node], outside(node, side, 10, scale), scale, 'source')).toBe(node);
				expect(cableDropTarget([node], outside(node, side, 13, scale), scale, 'source')).toBeUndefined();
			}
		}
	});

	it('accepts the whole footprint including the corners and interior', () => {
		const node = machine('target');
		for (const p of [node, { x: node.x + 48, y: node.y + 48 }, { x: node.x - 48, y: node.y - 48 }])
			expect(cableDropTarget([node], p, 1, 'source')).toBe(node);
	});

	it('gives touch drops more room while preserving intentional floor drops', () => {
		const node = machine('target');
		const p = outside(node, 'right', 20, 0.5);
		expect(cableDropTarget([node], p, 0.5, 'source')).toBeUndefined();
		expect(cableDropTarget([node], p, 0.5, 'source', { pointerType: 'touch' })).toBe(node);
		expect(cableDropTarget([node], outside(node, 'right', 24, 0.5), 0.5, 'source', { pointerType: 'touch' })).toBeUndefined();
	});

	it('chooses the closest footprint when snap regions overlap, regardless of board order', () => {
		const near = machine('near'), far = machine('far', near.x + 110, near.y);
		const p = { x: near.x + 52, y: near.y };
		expect(cableDropTarget([near, far], p, 1, 'source')).toBe(near);
		expect(cableDropTarget([far, near], p, 1, 'source')).toBe(near);
	});

	it('honors a direct sprite or socket hit even outside its floor footprint', () => {
		const node = machine('target'), other = machine('other', 200, 200);
		expect(cableDropTarget([node, other], other, 1, 'source', { directId: node.id })).toBe(node);
	});

	it('excludes the source, fixed machines and destinations outside the tutorial step', () => {
		const source = machine('source'), fixed = { ...machine('fixed'), fixed: true }, target = machine('target');
		expect(cableDropTarget([source, fixed], source, 1, source.id)).toBeUndefined();
		expect(cableDropTarget([target], target, 1, source.id, { guidedTo: 'other' })).toBeUndefined();
		expect(cableDropTarget([source], source, 1, source.id, { directId: source.id })).toBeUndefined();
		expect(cableDropTarget([fixed], fixed, 1, source.id, { directId: fixed.id })).toBeUndefined();
		expect(cableDropTarget([target], target, 1, source.id, { guidedTo: target.id })).toBe(target);
	});

	it('still finds the footprint under a sprite that cannot take the cable', () => {
		// The source stands in front of its neighbor, so its sprite covers part of the neighbor's floor.
		const source = machine('source', 336, 336), target = machine('target', 240, 240);
		const covered = { x: target.x + 40, y: target.y + 40 };
		expect(cableDropTarget([source, target], covered, 1, source.id, { directId: source.id })).toBe(target);
		const scenery = { ...machine('scenery', 336, 336), fixed: true };
		expect(cableDropTarget([scenery, target], covered, 1, source.id, { directId: scenery.id })).toBe(target);
		expect(cableDropTarget([source, target], { x: source.x, y: source.y }, 1, source.id, { directId: source.id })).toBeUndefined();
	});
});
