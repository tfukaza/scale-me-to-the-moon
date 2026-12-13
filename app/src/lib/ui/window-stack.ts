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

export function dismissOpenWindows() {
	for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) {
		inspectors.get(dialog)?.();
		dialog.close();
	}
}
