import type { OnNavigate } from '@sveltejs/kit';

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * Resolves once the new factory floor has decoded its art and attached a renderer, or after `timeout` ms.
 * Uses timers, not requestAnimationFrame: the browser suspends frames while a view transition holds the old page.
 */
async function boardReady(timeout = 1500) {
	const start = performance.now();
	while (performance.now() - start < timeout) {
		if (document.querySelector('.map-panel [data-renderer]')) return;
		await wait(16);
	}
}

/**
 * Switching goals within a scenario rebuilds the game, including its canvas. Hold the previous
 * frame with a view transition until the new board is ready, so the swap never shows a blank floor.
 */
export function holdBoardDuringNavigation(navigation: OnNavigate) {
	const from = navigation.from?.route.id, to = navigation.to?.route.id;
	if (!document.startViewTransition || !from || from !== to || !to.startsWith('/workshops/')) return;
	return new Promise<void>(resolve => {
		document.startViewTransition(async () => {
			resolve();
			await navigation.complete;
			await boardReady();
		});
	});
}
