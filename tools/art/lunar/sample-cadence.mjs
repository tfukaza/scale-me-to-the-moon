import assert from 'node:assert/strict';

export async function sample(page, layers, duration, paused = false) {
	const result = await page.evaluate(async ({ layers, duration }) => {
		const tick = () => new Promise(requestAnimationFrame);
		const start = await tick();
		// One full surface clear begins each paint. The workshop presents its
		// raster through WebGL on supported devices and falls back to Canvas 2D.
		const probes = layers.map((selector) => {
			const canvas = document.querySelector(selector);
			const ctx = canvas.getContext('2d') || canvas.getContext('webgl2') || canvas.getContext('webgl');
			const method = ctx.clearRect ? 'clearRect' : 'clear';
			const original = ctx[method];
			const frames = [];
			ctx[method] = function (...args) {
				frames.push(document.timeline.currentTime);
				return original.apply(this, args);
			};
			return { frames, restore: () => delete ctx[method] };
		});
		let end = start;
		let refreshes = 0;
		const clock = document.querySelector('input[aria-label="Replay"]');
		const ticks = [];
		let last = clock?.valueAsNumber;
		while (end - start < duration) {
			end = await tick();
			refreshes++;
			if (clock && last !== clock.valueAsNumber) {
				last = clock.valueAsNumber;
				ticks.push(end);
			}
		}
		for (const probe of probes) probe.restore();
		return { elapsed: end - start, refreshes, paints: probes.map((p) => p.frames), ticks };
	}, { layers, duration });
	const { paints: [floor, inspector], elapsed, refreshes } = result;
	if (inspector) {
		assert.deepEqual(inspector, floor, 'packet and floor painted on different frames');
		assert.deepEqual(result.ticks, floor, 'replay clock and floor advanced on different frames');
	}
	if (paused) {
		assert.equal(floor.length, 0, 'paused floor is still repainting');
		return;
	}
	const fps = (1000 * floor.length) / elapsed;
	const hz = (1000 * refreshes) / elapsed;
	const gaps = floor.slice(1).map((at, i) => at - floor[i]).sort((a, b) => a - b);
	const p95 = gaps[Math.floor(gaps.length * 0.95)];
	console.log(
		`  ${floor.length} paints / ${refreshes} refreshes · ${fps.toFixed(1)} fps at ${hz.toFixed(1)} Hz · p95 gap ${p95?.toFixed(1)} ms`,
	);
	assert(hz >= 29, 'host refresh below 29 Hz, cannot measure the requested cadence');
	assert(fps >= 27 && fps <= 31.5, 'expected sustained 30 fps');
	assert(p95 < 52, 'uneven spacing between paints');
	assert.equal(new Set(floor).size, floor.length, 'painted the same frame twice');
	return elapsed;
}
