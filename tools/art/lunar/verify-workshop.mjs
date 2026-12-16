// The campaign scrolls inside the floor. The fixed dock must leave each
// connector reachable on small phones and after resizing a live puzzle.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const site = process.env.YARD_URL || 'http://127.0.0.1:5197';
const browser = await chromium.launch();
const page = await browser.newPage({
	viewport: { width: 320, height: 568 },
	hasTouch: true,
	deviceScaleFactor: 2.625,
});
await page.routeWebSocket('**/*', () => {});
page.setDefaultTimeout(5000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.stack));
page.on('console', (m) => {
	if (m.type() === 'error') errors.push(m.text());
});
const flight = page.locator('main.flight');
const button = (name) => page.getByRole('button', { name, exact: true });
const hit = (name) => button(name).tap();

async function floor() {
	const problems = await flight.evaluate(async (main) => {
		main.scrollTop = main.scrollHeight;
		await new Promise(requestAnimationFrame);
		const panels = main.querySelectorAll('[data-stock], .transport .row');
		const bottom = main.getBoundingClientRect().bottom;
		const blocked = [];
		for (const panel of panels) {
			const rect = panel.getBoundingClientRect();
			if (rect.left < 0 || rect.right > innerWidth || rect.bottom > innerHeight || rect.top < bottom)
				blocked.push('dock outside its reserved space');
		}
		for (const target of main.querySelectorAll(
			'[data-connector], [data-module-slot], [data-module-part], .transport button',
		)) {
			const r = target.getBoundingClientRect();
			if (!target.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
				blocked.push(target.ariaLabel);
		}
		return blocked;
	});
	assert.deepEqual(problems, [], 'obscured controls at ' + page.viewportSize().width);
}
async function resize(width, height) {
	await page.setViewportSize({ width, height });
	await page.waitForTimeout(160); // allow the native ResizeObserver and pixel grid to settle
	await floor();
}
async function verdict(passed) {
	await hit('Hide goal');
	assert.equal(await button('Targets').count(), 0);
	await floor();
	await hit('Finish');
	await page.locator('.result').waitFor();
	assert.equal(await page.locator('.result.passed').count(), Number(passed));
	assert.equal(await button('Hide goal').getAttribute('aria-expanded'), 'true');
	const order = await page.locator('.brief .order').boundingBox();
	assert(
		order && order.y >= 0 && order.y + order.height <= (await flight.boundingBox()).height,
		'hidden verdict',
	);
}

try {
	await page.goto(site + '/campaign', {
		waitUntil: 'networkidle',
	});
	await floor();
	await verdict(false);
	assert.match(await page.locator('.inspect').innerText(), /No outbound fiber/);
	await button('Enlarge packet').press('Enter');
	await button('Reduce packet').waitFor();
	assert.equal(await page.locator('[data-stock]').isVisible(), false);
	await page.keyboard.press('Escape');
	await button('Enlarge packet').waitFor();
	assert(await button('Enlarge packet').evaluate((button) => document.activeElement === button));
	assert.equal(await page.locator('.brief canvas').count(), 0);
	await floor();

	// Begin by touch. Preserve the first cable and Store through desktop resize.
	await resize(390, 844);
	await page.locator('[data-connector="0"]').tap();
	await page.locator('[data-pad="1"]').tap();
	await hit('Store');
	await page.locator('[data-module-slot="2"]').tap();
	await resize(1366, 768);
	await page.locator('[data-connector="1"]').click();
	await page.locator('[data-pad="2"]').click();
	await button('Clone').click();
	await page.locator('[data-module-slot="3"]').click();
	await verdict(true);
	await button('Next chapter →').click();
	assert.equal(await page.locator('h1').innerText(), 'Twelve different kits');
	// Six goals, a previous build and the widest speed label used to
	// push Finish off the right edge of a small phone.
	await page.setViewportSize({ width: 320, height: 568 });
	await page.goto(site + '/campaign?chapter=video-site&goal=5', { waitUntil: 'networkidle' });
	await hit('Choose goal');
	await hit('Goal 6');
	assert.equal(await page.locator('h1').innerText(), 'The final countdown');
	for (let i = 0; i < 3; i++) await hit('Speed');
	assert.equal(await button('Speed').innerText(), '0.25×');
	await hit('Chapters');
	await hit('Try prior build');
	assert(await button('Finish').evaluate((el) => el.getBoundingClientRect().right <= innerWidth));
	await hit('Finish');
	await page.locator('.result').waitFor();
	assert.deepEqual(errors, []);
	console.log('Workshop HUD passed at 320×568, 390×844 and 1366×768');
} finally {
	await browser.close();
}
