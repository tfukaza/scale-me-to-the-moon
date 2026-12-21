import { AnimationFrames } from './animation-frames';

/** Shows stage time `ms` on `node` as the CSS variable `--stage`, in seconds. The sky's loops are all read from it. */
export function showStage(node: HTMLElement, ms: number) {
	node.style.setProperty('--stage', (ms / 1000).toFixed(4));
}

/**
 * Plays stage time at 1× on `node`, on the shared 30 fps grid. For a page with no service to follow, such as the
 * main menu: a floor shows its own clock's stage time instead.
 */
export function stageClock(node: HTMLElement) {
	const frames = new AnimationFrames();
	let raf = requestAnimationFrame(function frame(timestamp) {
		raf = requestAnimationFrame(frame);
		const now = frames.sample(timestamp);
		if (now !== undefined) showStage(node, now);
	});
	return { destroy: () => cancelAnimationFrame(raf) };
}
