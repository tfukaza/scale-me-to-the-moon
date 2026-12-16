import { expect, it, vi } from 'vitest';
import { cargoArt } from '../../cargo';
import { receiptArt } from '../../receipt-art';
import { paper, paperPadding } from '../../receipts.json';
import { kitShifts } from '../catalog';
import { platformsFor } from '../platform';
import { deckPainter, platformFloor } from '../platform-floor';
import { Playback } from '../playback';

// Only the jacket colorizer needs a browser canvas.
vi.mock('../../../factory/ethernet-jack', async (load) => ({
	...(await load<typeof import('../../../factory/ethernet-jack')>()),
	drawCable: vi.fn(),
}));

function bench() {
	const shift = kitShifts.find((s) => s.key === 'kits/first-server/1')!;
	const pins = [1, 1, 1, 1, 1];
	const play = new Playback(shift, pins);
	const host = platformsFor(shift.card)[0];
	const drawImage = vi.fn<(image: CanvasImageSource, ...coords: number[]) => void>();
	const ctx = { drawImage, fillRect: vi.fn() } as unknown as CanvasRenderingContext2D;
	const images = { [cargoArt]: {} as HTMLImageElement, [receiptArt]: {} as HTMLImageElement };
	const origin = { x: 0, y: 0 };
	const fixed = platformFloor(ctx, images, origin, host, pins, shift.card);
	const compact = deckPainter(ctx, images, origin, host.pad, false, host.bays, [], () => 'unwired');
	const ticket = () => drawImage.mock.calls.filter(([img]) => img === images[receiptArt]).map(([, ...coords]) => coords);
	return { play, host, fixed, compact, ticket, drawImage };
}

it('raises one shared ticket through the fixed rollers during a measured reply, including on rewind', () => {
	const { play, fixed, drawImage, ticket } = bench();
	const [sx, sy, w] = paper[0];
	for (const [at, h] of [[48, 0], [49.5, 4], [50, 10], [51, 15], [52, 12], [52.5, 5], [53, 0], [51, 15]]) {
		play.seek(at);
		drawImage.mockClear();
		fixed(play.modules!, false, undefined, play.pace.screenAt(at));
		const visible = h + paperPadding;
		expect(ticket()).toEqual(h ? [[sx, sy, w, visible, -7 - paperPadding, 17 - visible, w, visible]] : []);
	}
});

it('keeps the compact printer empty on failure or when a guide already carries the returned item', () => {
	const { play, host, compact, drawImage, ticket } = bench();
	play.seek(51);
	const frame = play.modules!;
	const [sx, sy, w] = paper[0];
	for (const [i, change] of [{}, { offline: true }, { returns: [undefined, undefined] }].entries()) {
		const hosts = frame.hosts.map((h, pad) => pad !== host.pad ? h : { ...h, returning: true, returnPhase: 3, ...change });
		drawImage.mockClear();
		compact({ ...frame, hosts }, false, undefined, play.pace.screenAt(51));
		const visible = 10 + paperPadding;
		expect(ticket()).toEqual(i ? [] : [[sx, sy, w, visible, -7 - paperPadding, 32 - visible, w, visible]]);
	}
});
