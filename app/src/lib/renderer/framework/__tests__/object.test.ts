import { describe, it, expect, vi } from 'vitest';
import { CanvasObject } from '../object';

// CanvasObject creates a Pixi `Container` in its constructor; Pixi
// instantiation is cheap (no DOM/WebGL) so we can exercise it directly
// in node env. We only test the pure-state surface here — pointer
// dispatch is verified in browser via dev-server smoke tests.

describe('CanvasObject — state', () => {
	it('assigns auto-ids and respects explicit ids', () => {
		const a = new CanvasObject();
		const b = new CanvasObject({ id: 'custom' });
		expect(a.id).toMatch(/^obj-\d+$/);
		expect(b.id).toBe('custom');
	});

	it('fires onSelectChanged only on actual transitions', () => {
		const obj = new CanvasObject();
		const fn = vi.fn();
		obj.onSelectChanged = fn;
		obj.setSelected(true);
		obj.setSelected(true); // no-op
		obj.setSelected(false);
		expect(fn).toHaveBeenCalledTimes(2);
		expect(fn).toHaveBeenNthCalledWith(1, true);
		expect(fn).toHaveBeenNthCalledWith(2, false);
	});

	it('fires onFocusChanged only on actual transitions', () => {
		const obj = new CanvasObject();
		const fn = vi.fn();
		obj.onFocusChanged = fn;
		obj.setFocused(true);
		obj.setFocused(true);
		obj.setFocused(false);
		expect(fn).toHaveBeenCalledTimes(2);
	});

	it('initializes zIndex from config and updates on setZIndex', () => {
		const obj = new CanvasObject({ zIndex: 5 });
		expect(obj.zIndex).toBe(5);
		obj.setZIndex(10);
		expect(obj.zIndex).toBe(10);
	});
});

describe('CanvasObject — children', () => {
	it('addChild moves the child under the parent', () => {
		const parent = new CanvasObject();
		const child = new CanvasObject();
		parent.addChild(child);
		expect(child.parent).toBe(parent);
		expect(parent.children).toContain(child);
		expect(parent.container.children).toContain(child.container);
	});

	it('addChild reparents from a previous parent', () => {
		const oldParent = new CanvasObject();
		const newParent = new CanvasObject();
		const child = new CanvasObject();
		oldParent.addChild(child);
		newParent.addChild(child);
		expect(oldParent.children).not.toContain(child);
		expect(newParent.children).toContain(child);
		expect(child.parent).toBe(newParent);
	});

	it('removeChild detaches', () => {
		const parent = new CanvasObject();
		const child = new CanvasObject();
		parent.addChild(child);
		parent.removeChild(child);
		expect(child.parent).toBeNull();
		expect(parent.children).not.toContain(child);
	});
});

describe('CanvasObject — update snapshot', () => {
	it('default update is a no-op', () => {
		const obj = new CanvasObject();
		expect(() => obj.update({ anything: true })).not.toThrow();
	});

	it('subclasses can override update', () => {
		class CountingObject extends CanvasObject {
			calls = 0;
			override update(_snapshot: unknown): void { this.calls++; }
		}
		const o = new CountingObject();
		o.update({});
		o.update({});
		expect(o.calls).toBe(2);
	});
});
