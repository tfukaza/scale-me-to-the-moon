import { untrack } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { raiseWindow } from '$lib/ui/window-stack';

export interface DragWindowOptions {
	/** Selector for the grip inside the window. Defaults to its title bar. */
	handle?: string;
	/** Session key for the remembered offset. Defaults to the title bar's text when the window opens. */
	key?: string | (() => string);
	/** False opens the window at its default position every time. */
	remember?: boolean;
}

interface Offset { x: number; y: number }

/** Offsets that windows were left at this session, by key. */
const offsets = new Map<string, Offset>();
/** Pixels of the title bar that must stay on screen sideways. */
const REACH = 64;
const PHONE = '(max-width: 680px)';
const CONTROLS = 'button, a[href], input, select, textarea, label, summary, [role=button], [role=tab], [contenteditable]';

/**
 * Lets a window move by its title bar like a Windows 98 window.
 *
 * The window follows the pointer through the CSS `translate` property, so its own
 * positioning, transform and layout stay untouched. The title bar always stays
 * reachable, the offset is remembered per key for the session, and pressing a
 * non-modal window brings it to the front. Phones show windows as full-width
 * sheets, so dragging is off below 681px.
 */
export function dragWindow(options: DragWindowOptions = {}): Attachment<HTMLElement> {
	const { handle = '.title-bar', key, remember = true } = options;
	return node => untrack(() => {
		const media = window.matchMedia(PHONE);
		let offset: Offset = { x: 0, y: 0 };
		let drag: { id: number; grip: HTMLElement; x: number; y: number; from: Offset } | undefined;

		const keyOf = () => {
			const named = typeof key === 'function' ? key() : key;
			if (named) return named;
			const grip = gripOf();
			const text = grip?.querySelector('h1, h2, h3, .title-bar-text') ?? grip;
			return text?.textContent?.trim().replace(/\s+/g, ' ') ?? '';
		};
		const gripOf = () => {
			for (const grip of node.querySelectorAll<HTMLElement>(handle)) if (owns(grip)) return grip;
			return undefined;
		};
		const owns = (grip: Element) => grip.closest('[data-drag-window]') === node;
		const mark = () => {
			for (const grip of node.querySelectorAll<HTMLElement>(handle)) if (owns(grip)) grip.dataset.dragHandle = '';
		};

		const paint = () => { node.style.translate = offset.x || offset.y ? `${offset.x}px ${offset.y}px` : ''; };
		const clamp = (want: Offset): Offset => {
			const grip = gripOf() ?? node;
			const rect = grip.getBoundingClientRect();
			if (!rect.width && !rect.height) return want;
			const left = rect.left - offset.x, top = rect.top - offset.y;
			const width = window.innerWidth, height = window.innerHeight;
			const reach = Math.min(REACH, rect.width);
			const x = Math.min(Math.max(want.x, reach - rect.width - left), width - reach - left);
			const y = Math.min(Math.max(want.y, -top), height - rect.height - top);
			return { x: Math.round(x), y: Math.round(Math.max(y, -top)) }; // the title bar's top wins on a short screen
		};
		const place = (want: Offset) => {
			offset = clamp(want);
			paint();
		};
		const store = () => {
			const name = keyOf();
			if (remember && name) offsets.set(name, offset);
		};
		const restore = () => {
			if (media.matches) return;
			const saved = remember ? offsets.get(keyOf()) : undefined;
			offset = { x: 0, y: 0 };
			paint();
			if (saved) place(saved);
		};

		const modal = () => node instanceof HTMLDialogElement && node.matches(':modal');
		const raise = () => {
			if (media.matches || modal() || getComputedStyle(node).position === 'static') return;
			raiseWindow(node);
		};

		const down = (event: PointerEvent) => {
			raise();
			if (media.matches || event.button !== 0 || !(event.target instanceof Element)) return;
			const grip = event.target.closest<HTMLElement>(handle);
			if (!grip || !owns(grip)) return;
			const control = event.target.closest(CONTROLS);
			if (control && grip.contains(control)) return;
			event.preventDefault();
			grip.setPointerCapture(event.pointerId);
			drag = { id: event.pointerId, grip, x: event.clientX, y: event.clientY, from: offset };
			grip.addEventListener('pointermove', move);
			grip.addEventListener('pointerup', up);
			grip.addEventListener('pointercancel', up);
			grip.addEventListener('lostpointercapture', up);
		};
		const move = (event: PointerEvent) => {
			if (!drag || event.pointerId !== drag.id) return;
			place({ x: drag.from.x + event.clientX - drag.x, y: drag.from.y + event.clientY - drag.y });
		};
		const up = (event: PointerEvent) => {
			if (!drag || event.pointerId !== drag.id) return;
			const { grip } = drag;
			drag = undefined;
			grip.removeEventListener('pointermove', move);
			grip.removeEventListener('pointerup', up);
			grip.removeEventListener('pointercancel', up);
			grip.removeEventListener('lostpointercapture', up);
			if (grip.hasPointerCapture(event.pointerId)) grip.releasePointerCapture(event.pointerId);
			store();
		};

		const refit = () => { if (!media.matches && !drag && (offset.x || offset.y)) place(offset); };
		const phone = () => {
			if (media.matches) { offset = { x: 0, y: 0 }; paint(); }
			else restore();
		};

		node.dataset.dragWindow = '';
		mark();
		node.addEventListener('pointerdown', down);
		node.addEventListener('pointerover', mark);
		window.addEventListener('resize', refit);
		media.addEventListener('change', phone);
		const sized = new ResizeObserver(refit);
		sized.observe(node);

		// A dialog stays mounted while closed, so it restores on every open.
		let opened = false;
		const watch = node instanceof HTMLDialogElement ? new MutationObserver(() => {
			const open = (node as HTMLDialogElement).open;
			if (open && !opened) requestAnimationFrame(restore);
			opened = open;
		}) : undefined;
		watch?.observe(node, { attributes: true, attributeFilter: ['open'] });
		if (!(node instanceof HTMLDialogElement) || node.open) {
			opened = true;
			requestAnimationFrame(restore);
		}

		return () => {
			node.removeEventListener('pointerdown', down);
			node.removeEventListener('pointerover', mark);
			window.removeEventListener('resize', refit);
			media.removeEventListener('change', phone);
			sized.disconnect();
			watch?.disconnect();
			delete node.dataset.dragWindow;
			node.style.translate = '';
			node.style.zIndex = '';
		};
	});
}
