import { HttpService, type HttpDesign } from '../http-service';
import type { Machine } from '../topology';
import { choice, panel, type FloorTrial } from './trial';

interface ServiceBay {
	id: string;
	title: string;
	description: string;
	design: HttpDesign;
	readsPerWrite: number;
}
export const serviceBays: readonly ServiceBay[] = [
	{ id: 'local-guestbook', title: 'Guestbook', description: 'Sign and read a record on one web server.',
		design: { storage: 'local' }, readsPerWrite: 1 },
	{ id: 'embedded-blog', title: 'Embedded blog', description: 'Serve frequent reads from the app’s local store.',
		design: { storage: 'local' }, readsPerWrite: 8 },
	{ id: 'database-blog', title: 'Three-tier blog', description: 'Follow an acknowledgement from a separate database back through the gateway.',
		design: { storage: 'remote', gateway: true }, readsPerWrite: 4 },
	{ id: 'endpoint-services', title: 'Feed and search', description: 'Route feed and search traffic to the service that owns each endpoint.',
		design: { gateway: true, matchEndpoints: true }, readsPerWrite: 0 },
];

const runMs = 90_000;

export class HttpDistrict implements FloorTrial {
	private readonly service: HttpService;
	private rate = 1;
	private nextArrival = 0;
	private offered = 0;
	private key = 'opening-post';
	constructor(private readonly bay: ServiceBay) { this.service = new HttpService(bay.design); }
	get board() { return this.service.board; }
	get time() { return this.service.time / 1000; }
	get now() { return this.service.time; }
	get done() { return this.service.time >= runMs; }
	get flow() { return this.service.flow; }
	get replyFlow() { return this.service.replyFlow; }
	get traffic() { return this.service.traffic; }
	/** Requests due before `ms` are sent, and the service plays up to `ms`. */
	advanceTo(ms: number) {
		const end = Math.min(ms, runMs);
		while (this.nextArrival < end) {
			const write = !!this.bay.readsPerWrite && this.offered % (1 + this.bay.readsPerWrite) === 0;
			if (write) this.key = 'post-' + this.offered;
			const path = this.bay.design.matchEndpoints ? (this.offered % 2 ? '/api/feed' : '/api/search') : '/posts';
			this.service.request({ path, key: this.key, method: write ? 'POST' : 'GET' }, this.nextArrival);
			this.offered++;
			this.nextArrival += 1000 / this.rate;
		}
		this.service.advanceTo(end);
	}
	queue(node: Machine) { return this.service.queue(node.id); }
	condition() { return ''; }
	view() {
		const s = this.service;
		return panel(this.bay.description, [
			{ label: 'In flight', value: s.inFlight }, { label: 'Delivered', value: s.delivered },
			{ label: 'Lost replies', value: s.lost }, { label: 'Mean latency', value: s.delivered ? Math.round(s.totalLatency / s.delivered) : 0, unit: ' ms' },
		], [choice('Traffic multiplier', this.rate, [0.5, 1, 2, 4], v => {
			this.rate = Number(v);
			this.nextArrival = s.time;
		})]);
	}
	inspect(node: Machine) {
		return panel(node.label, [{ label: 'Queue', value: this.queue(node) },
			{ label: 'Processed', value: this.service.processed.get(node.id) ?? 0 },
			...(node.kind === 'primary' || (node.kind === 'app' && this.bay.design.storage === 'local') ?
				[{ label: 'Stored entries', value: this.service.entries }] : [])]);
	}
	replay() { return new HttpDistrict(this.bay); }
}
