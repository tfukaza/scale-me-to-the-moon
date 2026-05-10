import { describe, it, expect } from 'vitest';
import { resolveSlots, slotCenterY } from '../slots';

describe('resolveSlots — basic regions', () => {
	const SIZE = { width: 1000, height: 800 };

	it('places a top slot at the top, consuming its height', () => {
		const slots = resolveSlots(SIZE, { header: { region: 'top', height: 32 } });
		expect(slots.get('header')?.bounds).toEqual({ x: 0, y: 0, width: 1000, height: 32 });
	});

	it('places a bottom slot at the bottom edge', () => {
		const slots = resolveSlots(SIZE, { footer: { region: 'bottom', height: 60 } });
		expect(slots.get('footer')?.bounds).toEqual({ x: 0, y: 740, width: 1000, height: 60 });
	});

	it('middle consumes everything between top and bottom', () => {
		const slots = resolveSlots(SIZE, {
			header: { region: 'top', height: 32 },
			body:   { region: 'middle' },
			footer: { region: 'bottom', height: 60 },
		});
		expect(slots.get('body')?.bounds).toEqual({
			x: 0, y: 32, width: 1000, height: 800 - 32 - 60,
		});
	});

	it('multiple top slots stack in declaration order', () => {
		const slots = resolveSlots(SIZE, {
			a: { region: 'top', height: 20 },
			b: { region: 'top', height: 30 },
		});
		expect(slots.get('a')?.bounds).toEqual({ x: 0, y: 0, width: 1000, height: 20 });
		expect(slots.get('b')?.bounds).toEqual({ x: 0, y: 20, width: 1000, height: 30 });
	});
});

describe('resolveSlots — edge regions', () => {
	const SIZE = { width: 1000, height: 800 };

	it('left-edge slot sits at x=0 with zero default width', () => {
		const slots = resolveSlots(SIZE, {
			adapter: { region: 'left-edge', height: 100 },
		});
		const adapter = slots.get('adapter');
		expect(adapter?.bounds.x).toBe(0);
		expect(adapter?.bounds.width).toBe(0);
	});

	it('right-edge slot sits at x=containerWidth', () => {
		const slots = resolveSlots(SIZE, {
			adapter: { region: 'right-edge', height: 100 },
		});
		expect(slots.get('adapter')?.bounds.x).toBe(1000);
	});

	it('alignWith centers the edge slot to another slot\'s middle', () => {
		const slots = resolveSlots(SIZE, {
			middle: { region: 'middle' },
			port:   { region: 'left-edge', height: 50, alignWith: 'middle' },
		});
		const middle = slots.get('middle')!;
		const port = slots.get('port')!;
		// Center of port (y + h/2) should equal center of middle.
		expect(port.bounds.y + port.bounds.height / 2).toBe(middle.bounds.y + middle.bounds.height / 2);
	});
});

describe('slotCenterY', () => {
	it('returns the center Y of the bounds', () => {
		const slot = { name: 'x', bounds: { x: 0, y: 100, width: 50, height: 80 } };
		expect(slotCenterY(slot)).toBe(140);
	});
});

describe('resolveSlots — server-like layout', () => {
	it('mirrors the Moonberry Pi server layout', () => {
		const slots = resolveSlots({ width: 1080, height: 1300 }, {
			header:       { region: 'top', height: 32 },
			storage:      { region: 'bottom', height: 200 },
			pipelines:    { region: 'middle', layout: 'flow-rows' },
			'adapter-in': { region: 'left-edge', height: 100, alignWith: 'pipelines' },
		});
		const pipelines = slots.get('pipelines')!;
		expect(pipelines.bounds).toEqual({
			x: 0, y: 32, width: 1080, height: 1300 - 32 - 200,
		});
		const adapter = slots.get('adapter-in')!;
		// Adapter is centered with the pipelines slot's center.
		expect(adapter.bounds.y + adapter.bounds.height / 2).toBe(
			pipelines.bounds.y + pipelines.bounds.height / 2,
		);
		expect(adapter.bounds.x).toBe(0);
	});
});
