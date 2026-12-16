// Exercise construction through the same dock, placement preview and
// two-ended fiber tool as the player. No knowledge of pins or save data.
const click = (control) => control.click();
const pad = (page, i) => page.locator(`[data-pad="${i}"]`);

export async function buildMissing(page, tap = click) {
	const sites = await page.locator('[data-build]:visible').evaluateAll((buttons) =>
		buttons.map((button) => button.dataset.build),
	);
	for (const i of sites) {
		const tool = page.locator(`[data-build="${i}"]`);
		await tap(tool);
		await tap(page.locator(`[data-foundation="${i}"]`));
		await tool.waitFor({ state: 'hidden' });
	}
}

export async function wire(page, source, destination, tap = click) {
	const close = page.locator('[data-close-stock]');
	if (await close.isVisible()) await tap(close);
	const fiber = page.locator('[data-fiber]');
	if ((await fiber.getAttribute('aria-pressed')) !== 'true') await tap(fiber);
	await tap(pad(page, source));
	await tap(pad(page, destination));
}

export async function openRack(page, host = 1, tap = click) {
	const part = page.locator('[data-stock]:not([inert]) [data-module-part]').first();
	if (await part.isVisible()) return;
	await tap(pad(page, host));
	await part.waitFor();
}

export async function trace(page, tap = click) {
	const settings = page.locator('[data-settings]');
	const hidden = (await settings.getAttribute('aria-pressed')) !== 'true';
	if (hidden) await tap(settings);
	await tap(page.locator('[data-trace]'));
	if (hidden) await tap(settings);
}
