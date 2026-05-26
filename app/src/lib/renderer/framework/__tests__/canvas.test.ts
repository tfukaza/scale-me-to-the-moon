import { describe, it, expect, vi } from 'vitest';
import { Container } from 'pixi.js';
import { CanvasObject } from '../object';
import { Canvas } from '../canvas';

function makeCanvas(): Canvas {
	return new Canvas({ worldContainer: new Container() });
}

describe('Canvas — registration', () => {
	it('register adopts an object and mounts it on the world container', () => {
		const canvas = makeCanvas();
		const obj = new CanvasObject();
		canvas.register(obj);
		expect(canvas.objects.has(obj)).toBe(true);
		expect(obj.canvas).toBe(canvas);
		expect(canvas.worldContainer.children).toContain(obj.container);
	});

	it('children are adopted automatically when their parent is registered', () => {
		const canvas = makeCanvas();
		const parent = new CanvasObject();
		const child = new CanvasObject();
		parent.addChild(child);
		canvas.register(parent);
		expect(canvas.objects.has(child)).toBe(true);
		expect(child.canvas).toBe(canvas);
	});

	it('destroy removes the object from the canvas', () => {
		const canvas = makeCanvas();
		const obj = new CanvasObject();
		canvas.register(obj);
		obj.destroy();
		expect(canvas.objects.has(obj)).toBe(false);
	});
});

describe('Canvas — selection', () => {
	it('select swaps the previous selection out', () => {
		const canvas = makeCanvas();
		const a = new CanvasObject();
		const b = new CanvasObject();
		canvas.register(a);
		canvas.register(b);
		const aFn = vi.fn();
		const bFn = vi.fn();
		a.onSelectChanged = aFn;
		b.onSelectChanged = bFn;

		canvas.select(a);
		expect(a.selected).toBe(true);
		expect(b.selected).toBe(false);
		expect(aFn).toHaveBeenLastCalledWith(true);

		canvas.select(b);
		expect(a.selected).toBe(false);
		expect(b.selected).toBe(true);
		expect(aFn).toHaveBeenLastCalledWith(false);
		expect(bFn).toHaveBeenLastCalledWith(true);
	});

	it('select(null) deselects without crashing on no current selection', () => {
		const canvas = makeCanvas();
		canvas.select(null);
		expect(canvas.selected).toBeNull();
	});
});

describe('Canvas — z-order', () => {
	it('reorderNow stably sorts top-level children by zIndex', () => {
		const canvas = makeCanvas();
		const lo = new CanvasObject({ zIndex: 0 });
		const hi = new CanvasObject({ zIndex: 5 });
		const mid = new CanvasObject({ zIndex: 2 });
		canvas.register(lo);
		canvas.register(hi);
		canvas.register(mid);
		// Insertion order: lo, hi, mid → after sort by z: lo, mid, hi.
		canvas.reorderNow();
		const wc = canvas.worldContainer;
		expect(wc.getChildIndex(lo.container)).toBeLessThan(wc.getChildIndex(mid.container));
		expect(wc.getChildIndex(mid.container)).toBeLessThan(wc.getChildIndex(hi.container));
	});

	it('selecting an object lifts it above its unselected peers', () => {
		const canvas = makeCanvas();
		const lo = new CanvasObject({ zIndex: 0 });
		const hi = new CanvasObject({ zIndex: 100 });
		canvas.register(lo);
		canvas.register(hi);
		canvas.reorderNow();
		expect(canvas.worldContainer.getChildIndex(lo.container))
			.toBeLessThan(canvas.worldContainer.getChildIndex(hi.container));

		canvas.select(lo);
		canvas.reorderNow();
		// Selected `lo` should now sit above `hi` despite lower zIndex.
		expect(canvas.worldContainer.getChildIndex(lo.container))
			.toBeGreaterThan(canvas.worldContainer.getChildIndex(hi.container));
	});

	it('changing zIndex requests a reorder', () => {
		const canvas = makeCanvas();
		const a = new CanvasObject({ zIndex: 0 });
		const b = new CanvasObject({ zIndex: 5 });
		canvas.register(a);
		canvas.register(b);
		canvas.reorderNow();
		expect(canvas.worldContainer.getChildIndex(a.container))
			.toBeLessThan(canvas.worldContainer.getChildIndex(b.container));
		a.setZIndex(10);
		canvas.reorderNow();
		expect(canvas.worldContainer.getChildIndex(a.container))
			.toBeGreaterThan(canvas.worldContainer.getChildIndex(b.container));
	});
});
