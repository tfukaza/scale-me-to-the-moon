import { readFileSync } from 'node:fs';

const rate = new URL('../../../app/src/lib/ui/animation-rate.json', import.meta.url);
export const { fps } = JSON.parse(readFileSync(rate, 'utf8'));

// Schedule the editor's cues by elapsed time, independent of the output rate.
export const frameAt = (ms) => Math.round((ms * fps) / 1000);

// Playwright's clock advances in whole milliseconds. Round the timestamps
// first so 30 steps always advance exactly 1000 ms, including across cuts.
const timeAt = (frame) => Math.round((frame * 1000) / fps);
export const frameStep = (frame) => timeAt(frame + 1) - timeAt(frame);

const start = Date.UTC(2026, 0, 1, 10);
export const installCaptureClock = (page) => page.clock.install({ time: new Date(start) });

// The simulated browser refreshes every 16 ms. Sample halfway through each
// slot so its first refresh has already painted, even after a reload resets
// performance.now(). Align before pressing Run so no gameplay is skipped.
export async function pauseForCapture(page) {
	await page.clock.pauseAt(new Date(start + 60000));
	const now = await page.evaluate(() => performance.now());
	const frame = Math.floor((now * fps) / 1000);
	await page.clock.runFor(timeAt(frame + 1.5) - now);
}
