const inspectors = new WeakMap<HTMLDialogElement, () => void>();

export function trackInspector(dialog: HTMLDialogElement, dismiss: () => void) {
	inspectors.set(dialog, dismiss);
	return () => { inspectors.delete(dialog); };
}

export function dismissOpenWindows() {
	for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) {
		inspectors.get(dialog)?.();
		dialog.close();
	}
}
