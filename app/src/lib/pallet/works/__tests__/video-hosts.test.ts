import { expect, it } from 'vitest';
import { videoMetrics as m } from '../../../campaign/video-acts';
import { videoPlan } from '../../../campaign/video-plan';
import { trafficMarks } from '../flight-trace';
import { Playback } from '../playback';
import { seniorVideo } from '../senior-video';
import { assemble, type ArchiveCard, type InstallationParts } from '../senior-video-line';
import { seniorVideoWins as wins } from './senior-video-wins';

const { cards, run } = seniorVideo;
const a = 1, b = 6;
const split = cards[0].start.with(2, 1);

function replay(card: ArchiveCard, pins: readonly number[], seed = 7143) {
	return new Playback(
		{
			card, rank: 'Senior', chapter: card.title, key: card.id, total: cards.length,
			measure: (p) => run(card, p, seed),
		},
		pins,
	);
}

it('charges for a second host and its gateway, then speeds only the upgraded CPU', () => {
	const starter = replay(cards[0], cards[0].start);
	const vertical = replay(cards[0], wins[0]);
	const pair = replay(cards[0], split);
	const faster = replay(cards[0], split.with(2, 2));
	const values = (p: Playback) => p.receipt.checks.map((c) => c.value);
	expect(values(starter)).toEqual([240, 203, 0, 0, 35.5, 7]);
	expect(values(vertical)).toEqual([105, 63, 0, 0, 43.64, 8]);
	expect(values(pair)).toEqual([134, 62, 0, 0, 47.57, 7]);
	expect(values(faster)).toEqual([77, 40, 0, 0, 55.57, 7]);
	expect([starter, vertical, pair, faster].map((p) => p.passed)).toEqual([false, true, true, false]);
	expect(vertical.receipt.fitted![a].tier).toBe(2);
	expect(vertical.receipt.fitted![b].offline).toBe(true);
	expect(vertical.wires.some((wire) => wire.includes(b))).toBe(false);
	expect(pair.wires).toContainEqual([0, b]);
	for (const pad of [a, b]) {
		expect(pair.bays[pad]).toMatchObject({ installed: true, machine: 'ffmpeg' });
		expect(pair.receipt.fitted![pad].tier).toBe(1);
		expect(faster.receipt.fitted![pad].tier).toBe(pad === b ? 2 : 1);
		const first = (p: Playback) =>
			trafficMarks(p.receipt).find((m) => m.pad === pad && m.localWorkKind === 'ffmpeg')!;
		const work = first(pair), upgraded = first(faster);
		expect(upgraded.until! - upgraded.at).toBeCloseTo((work.until! - work.at) / (pad === b ? 2 : 1));
		pair.seek(work.at);
		expect(pair.stations[pad].local?.mark).toBe(work);
		expect(pair.stations[pad === b ? a : b].local).toBeUndefined();
	}
});

it('attributes interrupted requests to B without inventing a host when no spare is fitted', () => {
	const card = cards[4];
	const drill = card.load.drill!.filter((cut) => cut.site === 'Site B');
	const onlyB = { ...card, load: { ...card.load, drill } };
	const absent = replay(onlyB, card.start);
	expect(absent.receipt.fitted![b].offline).toBe(true);
	expect(trafficMarks(absent.receipt).some((x) => x.from === b || x.pad === b)).toBe(false);
	const pair = replay(onlyB, wins[4]);
	const cut = drill[0].from * 1000;
	const lost = pair.receipt.marks.find((x) =>
		x.op === 'drop' && x.pad === 0 && x.request && x.request.at < cut && x.at >= cut,
	);
	expect(lost).toMatchObject({ from: b, diagnosis: { pad: b } });
	pair.seek(lost!.at);
	expect(pair.stations[b].loss?.at).toBe(cut);
	expect(pair.stations[a].loss).toBeUndefined();
});

// Re-run the actual service from the intended hardware, independently of the
// workshop settings. A display name or a round-robin guess cannot identify a host.
function observe(card: ArchiveCard, parts: InstallationParts, seed: number) {
	const board = assemble(parts);
	const host = new Map(board.nodes.filter((n) => n.tool === 'app')
		.map((n) => [n.id, n.settings.site === 'Site B' ? b : a]));
	const uploads = new Map<number, number>(), pages = new Map<number, number>();
	const { model, duration } = videoPlan(card.load, board, seed, (trace) => {
		if (!trace.ok || (trace.op !== 'page' && trace.op !== 'upload')) return;
		const node = trace.steps.find((step) => step.kind === 'app')?.node;
		const pad = node && host.get(node);
		if (!pad) throw new Error('Missing installed app for request ' + trace.id);
		if (trace.op === 'upload') uploads.set(trace.id, pad);
		else pages.set(trace.start, pad);
	});
	model.advanceTo(duration);
	return { uploads, pages, metrics: model.metrics() };
}

const inline: InstallationParts = {
	edge: false, app: 1, spare: 1, writer: 1, reader: 0, redis: 0,
	queue: false, workers: 0, log: false, report: false,
};
const protectedSite: InstallationParts = {
	edge: true, app: 2, spare: 2, writer: 1, reader: 1, redis: 3,
	queue: true, workers: 2, log: true, report: true,
};

for (const [i, pins, parts] of [
	[0, split, inline],
	[4, wins[4], protectedSite],
	[5, wins[5], { ...protectedSite, workers: 3 }],
] as const) {
	it(cards[i].title + ' shows the serving host on both legs, including through each power cut', () => {
		const card = cards[i];
		for (const seed of [7143, 4919]) {
			const { uploads, pages, metrics } = observe(card, parts, seed);
			const p = replay({
				...card, id: 'renamed', title: 'Workshop',
				pads: card.pads.map((pad) => ({ ...pad, name: 'Machine' })),
				sockets: card.sockets.map((s) => ({ ...s, title: 'Dial', options: s.options.map(() => '?') })),
			}, pins, seed);
			expect(p.passed).toBe(true);
			for (const [index, { metric }] of card.load.targets.entries())
				if (metric === m.failed || metric === m.cost || metric === m.monthly)
					expect(p.receipt.checks[index].value).toBe(metrics[metric]);
			const traffic = trafficMarks(p.receipt);
			for (const inbound of [true, false]) {
				const hops = traffic.filter((x) => x.deliveryId !== undefined &&
					(inbound ? x.from === 0 : x.pad === 0 && x.op === 'reply'));
				expect(hops).toHaveLength(uploads.size);
				expect(new Map(hops.map((x) => [x.deliveryId, inbound ? x.pad : x.from]))).toEqual(uploads);
			}
			const reads = p.receipt.marks.filter((x) => x.op === 'reply' && x.request?.object === 'Blueprint');
			expect(new Set(reads.map((x) => x.from))).toEqual(new Set([a, b]));
			for (const read of reads) expect(read.from).toBe(pages.get(read.request!.at));
			for (const cut of card.load.drill ?? []) {
				const [down, live] = cut.site === 'Site B' ? [b, a] : [a, b];
				const at = cut.from * 1000, until = cut.until * 1000;
				const during = reads.filter((x) => x.request!.at >= at && x.at < until);
				expect(new Set(during.map((x) => x.from))).toEqual(new Set([live]));
				for (const time of [at - 1, at, until - 1, until, at]) {
					p.seek(time);
					expect(p.stations[live].loss).toBeUndefined();
					if (time >= at && time < until)
						expect(p.stations[down].loss).toMatchObject({ op: 'off', at, until });
					else expect(p.stations[down].loss).toBeUndefined();
				}
			}
		}
	});
}
