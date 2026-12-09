/** Realtime, fast-forward and manual steps execute the same sequence of simulated seconds. */
export function advanceSeconds(world: { tick(): void }, seconds: number) {
	for (let i = 0; i < seconds; i++) world.tick();
}
