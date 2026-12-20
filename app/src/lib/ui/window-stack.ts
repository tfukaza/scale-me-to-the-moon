const inspectors = new WeakMap<HTMLDialogElement, () => void>();

export function trackInspector(dialog: HTMLDialogElement, dismiss: () => void) {
	inspectors.set(dialog, dismiss);
	return () => { inspectors.delete(dialog); };
}

export function dismissOtherInspectors(active: HTMLDialogElement) {
	const session = active.closest('.game-session');
	for (const dialog of session?.querySelectorAll<HTMLDialogElement>('dialog.inspection[open]') ?? []) {
		if (dialog === active) continue;
		inspectors.get(dialog)?.();
		dialog.close();
	}
}

/**
 * Shared stacking order for windows that come to the front when pressed. Raised
 * windows share the band from 10 to 19, under the measure frame (20) and the
 * tutorial prompts (40), and keep their order among themselves.
 */
const BOTTOM = 10;
const stack: HTMLElement[] = [];

export function raiseWindow(window: HTMLElement) {
	if (stack.at(-1) === window && window.style.zIndex) return;
	let keep = 0;
	for (const other of stack) if (other !== window && other.isConnected) stack[keep++] = other;
	stack.length = keep;
	stack.push(window);
	if (stack.length > 10) stack.splice(0, stack.length - 10).forEach(old => { old.style.zIndex = ''; });
	stack.forEach((each, index) => { each.style.zIndex = String(BOTTOM + index); });
}
