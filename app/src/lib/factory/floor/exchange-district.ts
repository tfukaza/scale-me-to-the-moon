import { LinkExchange, exchangeWaves, preset, type LinkLayout } from '../link-exchange';
import { exchangeArt } from '../link-index';
import { exchangeBoard } from '../link-exchange-board';
import type { Machine } from '../topology';
import { choice, panel, type FloorTrial } from './trial';

export class ExchangeDistrict implements FloorTrial {
	board: ReturnType<typeof exchangeBoard>;
	private sim: LinkExchange;
	constructor(wave = 2, layout = preset('Key-value')) {
		this.sim = new LinkExchange(wave, layout);
		this.board = exchangeBoard('Link service', 'Link database', exchangeArt(layout.family));
	}
	get time() {
		return this.sim.time;
	}
	get now() {
		return this.sim.now;
	}
	get done() {
		return this.sim.done;
	}
	get flow() {
		return this.sim.flow;
	}
	get replyFlow() {
		return this.sim.replyFlow;
	}
	get traffic() {
		return this.sim.traffic;
	}
	advanceTo(ms: number) {
		this.sim.advanceTo(ms);
	}
	queue(n: Machine) {
		return /^p[0-3]$/.test(n.id) ? this.sim.queue(Number(n.id[1])) : 0;
	}
	condition(_id: string) {
		return '';
	}
	view() {
		const s = this.sim.snapshot(),
			{ layout, wave } = this.sim;
		const reset = (change: Partial<LinkLayout>) => {
			this.sim = new LinkExchange(wave, { ...layout, ...change });
			this.board = exchangeBoard('Link service', 'Link database', exchangeArt(this.sim.layout.family));
		};
		return panel(
			exchangeWaves[wave].request,
			[
				{ label: 'Redirects on time', value: s.redirects?.toFixed(1) ?? '—', unit: '%' },
				{ label: 'Stale pages', value: s.stalePages },
				{ label: 'Pending index writes', value: s.pendingIndex },
				{ label: 'Storage lease', value: s.cost, unit: '/hr' },
			],
			[
				choice(
					'Traffic wave',
					exchangeWaves[wave].name,
					exchangeWaves.map((w) => w.name),
					(v) => {
						this.sim = new LinkExchange(
							exchangeWaves.findIndex((w) => w.name === v),
							layout,
						);
					},
				),
				choice('Database engine', layout.family, ['Key-value', 'Indexed SQL'], (v) =>
					reset({ family: v === 'Indexed SQL' ? 'Indexed SQL' : 'Key-value' }),
				),
				choice('Partition key', layout.group, ['Short code', 'Creator'], (v) =>
					reset({ group: v === 'Creator' ? 'Creator' : 'Short code' }),
				),
				choice('Sort order', layout.order, ['Creation time', 'Short code'], (v) =>
					reset({ order: v === 'Short code' ? 'Short code' : 'Creation time' }),
				),
				choice('Secondary index', layout.secondary ? 'On' : 'Off', ['On', 'Off'], (v) =>
					reset({ secondary: v === 'On' }),
				),
				choice('Buckets', layout.buckets, [1, 4], (v) => reset({ buckets: v === '4' ? 4 : 1 })),
				choice('Disk capacity', layout.capacity, ['Standard', 'Expanded'], (v) =>
					reset({ capacity: v === 'Expanded' ? 'Expanded' : 'Standard' }),
				),
			],
			'Changing the storage layout starts a new run with the same catalog.',
		);
	}
	inspect(n: Machine) {
		return panel(n.label, [{ label: 'Queued disk work', value: this.queue(n) }]);
	}
	replay(keep: boolean) {
		return new ExchangeDistrict(this.sim.wave, keep ? this.sim.layout : undefined);
	}
}
