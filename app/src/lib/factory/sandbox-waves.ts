import { finishQualificationWave, grow } from './app-growth';
import { sampleService } from './service';
import type { NetworkTally } from './sandbox-network';
import { newWaveMeter, totals, waveSeconds, type ObservedUptime, type Save, type Totals } from './sandbox-state';

export const waves = [
	{ name: 'The viral blog', detail: 'A front-page feature concentrates reads on the same post.' },
	{ name: 'Catalog launch', detail: 'A product launch spreads reads across the catalog.' },
	{ name: 'Premiere night', detail: 'Eight festival uploads arrive together at 00:10.' },
	{ name: 'Orbital relay', detail: 'Broadcast viewers arrive together to follow the live feed.' },
	{
		name: 'Archive night',
		detail: 'Readers rediscover a popular dispatch in the archive.',
	},
	{
		name: 'Clickstream relay',
		detail: 'A link campaign sends a burst of events to the reporting store.',
	},
];
function sampleUptime(sample: ObservedUptime, offered: number, replied: number) {
	if (!offered) return;
	sample.demandSeconds++;
	if (replied) sample.replySeconds++;
}
export function featureAt(wave: number, seed: number) {
	const cycle = Math.floor(wave / waves.length);
	// Rotate and reverse later tours. Every six-wave tour still visits every customer.
	const offset = cycle ? (Math.imul(cycle, 2654435761) ^ seed) >>> 0 : 0;
	return ((offset % 6) + (cycle % 2 ? 5 : 1) * (wave % 6)) % 6;
}

/**
 * The Sandbox's economy. It reads what each closed second offered and served, keeps the wave's meters, and at the
 * end of a wave grows the audience and checks the customer promises. The second's tallies are its only input: it
 * never reaches into the network or the click pipeline.
 */
export class WaveEconomy {
	constructor(private readonly state: Save, private readonly note: (text: string) => void) {}
	get wave() { return Math.floor(this.state.time / waveSeconds); }
	get phase() { return this.state.time % waveSeconds; }
	get feature() { return featureAt(this.wave, this.state.seed); }
	get current() { return waves[this.feature]; }
	get next() { return waves[featureAt(this.wave + 1, this.state.seed)]; }

	/** A wave begins: its meters start from nothing. */
	begin() {
		const s = this.state;
		s.since = totals();
		s.waveMeter = newWaveMeter();
		s.waveFirstUpload = s.nextUpload;
		s.featuredStart = 0;
		s.openingPreviews = 0;
		s.openingHd = 0;
		s.openingChecked = false;
		this.note('Wave ' + (this.wave + 1) + ' · ' + this.current.name);
	}

	/**
	 * Adds the second that just ended to the wave under way, before the clock moves on. `uploadReplies` is how many
	 * uploads were answered and `backlog` how many clicks still wait to be counted.
	 */
	tally(second: Totals, finished: NetworkTally, uploadReplies: number, backlog: number) {
		const s = this.state;
		s.lastWeb = second.web;
		s.lastServed = second.served;
		sampleService(s.service, second.served);
		if (second.served > 0 && s.growthFromWave === null) s.growthFromWave = this.wave + 1;
		const uptime = s.waveMeter.uptime;
		if (uptime) {
			sampleUptime(uptime.feed, second.web - second.shopReads, second.served - second.shopServed);
			sampleUptime(uptime.shop, second.shopReads, second.shopServed);
			sampleUptime(uptime.links, second.clicks, second.accepted);
			sampleUptime(uptime.video, second.uploads, uploadReplies);
		}
		for (const k of Object.keys(second) as (keyof Totals)[]) {
			s.total[k] += second[k];
			s.since[k] += second[k];
		}
		// A reply to a visitor of the wave before belongs to that wave's record, not to this one's.
		if (finished.previousReads) {
			s.since.served -= finished.previousReads;
			s.since.shopServed -= finished.previousShop;
			const previous = s.recent.find(r => r.wave === this.wave);
			if (previous) previous.lateReads = (previous.lateReads ?? 0) + finished.previousReads;
		}
		s.trend.push(second.served);
		if (s.trend.length > 60) s.trend.shift();
		if (this.phase !== waveSeconds - 1) return;
		s.recent.unshift({
			wave: this.wave + 1,
			name: this.current.name,
			served: s.since.served,
			reads: s.since.web,
			previews: s.since.previews,
			hd: s.since.hd,
			accepted: s.since.accepted,
			counted: s.since.counted,
			backlog,
			lateReads: 0,
			lateDelivered: 0,
			lastLateWave: 0,
		});
		const openWaves = new Set(Object.values(s.journeys.origins));
		s.recent = s.recent.filter(
			(r, i) =>
				i < 8 || openWaves.has(r.wave) || (r.lastLateWave >= this.wave && r.lastLateWave > 0),
		);
	}

	/**
	 * The clock stands on the first second of a new wave: the wave that ended, whose workload was `feature`, grows
	 * the audience, is checked against the customer promises and is put on record. Then the new wave begins.
	 */
	settle(feature: number) {
		const s = this.state;
		const achieved = s.product.achieved;
		const qualified = s.qualification.achieved;
		if (s.growthFromWave !== null && this.wave - 1 >= s.growthFromWave) grow(s.product, s.since);
		if (!achieved && s.product.achieved)
			this.note('Population milestone · 10,000 users and all four services live.');
		const standard = s.qualification.waveEligible;
		finishQualificationWave(s.qualification, s.since, s.product.users);
		if (!qualified && s.qualification.achieved)
			this.note('Standard service qualification · All six customer promises met.');
		s.lastWave = { ...s.waveMeter, modelVersion: s.modelVersion, wave: this.wave, workload: waves[feature].name, seed: s.seed,
			demand: s.demand, incidents: s.incidents,
			design: s.board.nodes.filter(n => n.kind !== 'client').map(n => n.id + ' L' + n.level).join(' · ')
				+ ' · ' + s.videoSlots + ' render workers · ' + s.pipeline.workers + ' click workers · '
				+ (s.board.links.map(([from, to]) => from + ' → ' + to).join(', ') || 'No cables'),
			outcomes: s.since, standard, qualified: s.qualification.achieved };
		this.begin();
	}
}
