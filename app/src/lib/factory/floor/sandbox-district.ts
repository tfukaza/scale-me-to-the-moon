import { cohortKeys, cohortNames, services } from '../app-growth';
import { worldDrills } from '../world-events';
import { changeService, serviceSnapshot } from '../service';
import { Sandbox } from '../sandbox';
import { copyBoard, machines, type Machine } from '../topology';
import { action, choice, panel, type FloorTrial } from './trial';

const runSeconds = 360;

export class GrowthDistrict implements FloorTrial {
	readonly sim = new Sandbox(7143);
	readonly palette = ['router', 'balance', 'app', 'primary', 'replica', 'cache'] as const;
	constructor(previous?: GrowthDistrict) {
		const state = this.sim.state;
		if (previous) {
			const design = previous.sim.state;
			state.board = copyBoard(design.board);
			state.pipeline = { ...design.pipeline };
			state.policy = design.policy;
			state.videoSlots = design.videoSlots;
			state.demand = design.demand;
			state.incidents = design.incidents;
			state.product.live = { ...design.product.live };
		} else {
			this.sim.connect('clients', 'router1');
		}
	}
	get board() { return this.sim.state.board; }
	get time() { return this.sim.state.time; }
	get now() { return this.sim.now; }
	get done() { return this.time >= runSeconds; }
	get flow() { return this.sim.flow; }
	get replyFlow() { return this.sim.replyFlow; }
	get traffic() { return this.sim.traffic; }
	get downLink() {
		const wire = this.sim.failedWire;
		return wire ? wire[0] + '>' + wire[1] : null;
	}
	queue(node: Machine) { return this.sim.queue(node); }
	condition(id: string) { return this.sim.condition(id); }
	advanceTo(ms: number) { this.sim.advanceTo(Math.min(ms, runSeconds * 1000)); }
	view() {
		const state = this.sim.state;
		return panel('Run six market waves. Launch additional products and track how service quality changes the audience.', [
			{ label: 'Active users', value: state.product.users },
			{ label: 'Served', value: state.lastServed, unit: '/s' },
			{ label: 'Lease', value: '$' + this.sim.rent, unit: '/hr' },
		], [
			...(['shop', 'video', 'links'] as const).map(service =>
				action('Launch ' + services[service], () => this.sim.launch(service), state.product.live[service])),
			choice('Demand multiplier', state.demand, [1, 2, 3], value => { state.demand = Number(value); }),
			choice('Scheduled incidents', state.incidents ? 'On' : 'Off', ['On', 'Off'],
				value => this.sim.setIncidents(value === 'On')),
			...worldDrills(this.board).map(drill =>
				action(drill.label, () => { this.sim.startFault(drill.key); }, !drill.available || !!this.sim.event || !state.incidents)),
		], this.sim.current.name + ' · wave ' + Math.min(this.sim.wave + 1, 6) + ' of 6' +
			(this.sim.event ? ' · ' + this.sim.event.label : ''));
	}
	inspect(node: Machine) {
		const state = this.sim.state;
		if (node.kind === 'client') {
			const uptime = serviceSnapshot(state.service).uptime;
			return panel('Cohort satisfaction', [
				...cohortKeys.map(key => ({
					label: cohortNames[key],
					value: state.product.cohorts[key].lastOutcome === null ? '—' : state.product.cohorts[key].score + '%',
				})),
				{ label: 'Uptime', value: uptime === null ? '—' : uptime.toFixed(1) + '%' },
			], [action(state.service.phase === 'online' ? 'Take service offline' : 'Restore public service',
				() => changeService(state.service), this.done)]);
		}
		const pool = this.sim.databasePools.find(item => item.id === node.id);
		return pool ? panel('Connection pool', [
			{ label: 'In use', value: pool.occupied }, { label: 'Capacity', value: pool.capacity }, { label: 'Waiting', value: pool.waiting },
			{ label: 'Timeouts', value: pool.timeouts },
		]) : panel(machines[node.kind].desc, [{ label: 'Queued', value: this.queue(node) }], [
			choice('Machine level', node.level, [1, 2, 3, 4], value => { node.level = Number(value); }),
			action('Remove machine', () => this.sim.remove(node.id)),
		], this.condition(node.id));
	}
	replay(keep: boolean) { return new GrowthDistrict(keep ? this : undefined); }
}
