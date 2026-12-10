import { MonitorTransitions } from '../measure/run';
import { Factory } from '../factory/engine';
import { offers, starter } from '../factory/topology';
import { CityWorld } from '../factory/city/world';
import type { Model } from './experiment';

const loadBalancer: Model = s => {
	const board = starter('connected');
	for (const node of board.nodes) {
		if (node.kind === 'app' || node.kind === 'primary') node.level = 2;
		if (node.kind === 'balance') node.healthChecks = s.checks === 'Probe each server';
	}
	const offer = offers.find(offer => offer.id === 'relay')!;
	const sim = new Factory(board,offer,Number(s.workloadSeed ?? 7143));
	sim.surges.schedule(5,board,offer,Number(s.workloadSeed ?? 7143));
	const monitor = new MonitorTransitions();
	return {roles: ['Reader','Author'], practice: (role,count) => {
		sim.customer(role === 'Author' ? 'edit' : 'read', undefined, 0, undefined,count);
		for (let n = 0; sim.pendingCustomer && n < 30; n++) sim.tick('manual');
		return sim.practiceReplies.map(t => t.ok ? t.ms + ' ms' : t.failure || 'Failed');
	}, events: () => monitor.read(sim.monitorSnapshot()), step: () => sim.tick(), apply() {}, metrics: () => ({
		'Seconds meeting the deadline':sim.surges.last?.metrics?.outage?.secondsMeetingTarget ?? 0,
		'Failed requests to offline servers':sim.impact.faults,
	})};
};

const sharedCompute: Model = settings => {
	const reserved = Number(settings.slots);
	const flexible = settings.allocation === 'Lend idle slots';
	const total = Number(settings.pool ?? 3);
	const webThrough = 4500, webDeadline = 300, premiere = 2000;
	const surgeAt = settings.rush === 'Overlaps rendering' ? 1600 : premiere;
	const profiles = [
		{ name: 'Regular', clips: 2, webRush: false },
		{ name: 'Premiere', clips: 4, webRush: true },
	].map(profile => ({ ...profile, waiting: Array.from({ length: profile.clips }, (_, index) => index + 1),
		workers: Array.from({ length: total }, () => ({ kind: 'Idle', finish: 0, id: 0, arrived: 0 })),
		readers: [] as number[], offered: 0, timely: 0, served: 0, previews: 0, opening: 0 }));
	let practicing = false;
	function step(time: number) {
			for (const profile of profiles) {
				if (!practicing && time < webThrough && (!profile.webRush || time >= surgeAt || time % 200 === 0)) {
					const volume = profile.webRush && time >= surgeAt ? 3 : 1;
					for (let i = 0; i < volume; i++) profile.readers.push(time);
					profile.offered += volume;
				}
				for (const slot of profile.workers) {
					if (slot.kind === 'Idle' || time < slot.finish) continue;
					if (slot.kind === 'Film') {
						profile.previews++;
						if (time <= premiere) profile.opening++;
					} else {
						profile.served++;
						if (time - slot.arrived <= webDeadline) profile.timely++;
					}
					slot.kind = 'Idle';
				}
				for (const [i, slot] of profile.workers.entries()) {
					if (slot.kind !== 'Idle') continue;
					const film = i < reserved ? profile.waiting.shift() : undefined;
					if (film !== undefined) {
						Object.assign(slot, { kind: 'Film', id: film, finish: time + 1000 });
					} else if (i >= reserved || flexible) {
						const browser = profile.readers.shift();
						if (browser !== undefined) Object.assign(slot, { kind: 'Web', arrived: browser, finish: time + 100 });
					}
				}
			}
	}
	return {roles: ['Web visitor','Film uploader'], practice: (role,count) => {
		practicing = true;
		for (const p of profiles) {
			p.waiting.length = 0;
			for (let i = 0; i < count; i++) {
				if (role === 'Film uploader') p.waiting.push(i + 1);
				else p.readers.push(0);
			}
		}
		for (let t = 0; t <= premiere; t += 100) step(t);
		return profiles.map(p => p.name + ' · ' + (role === 'Film uploader' ? p.opening + '/' + count + ' previews ready' : p.timely + '/' + count + ' timely replies'));
	}, step,
		apply() {},
		metrics: () => {
			const [regular, rush] = profiles;
			const pct = (grade: typeof regular) => grade.offered ? grade.timely * 100 / grade.offered : 0;
			return { 'Regular timely web replies (%)': pct(regular), 'Premiere timely web replies (%)': pct(rush),
				'Worker lease (credits)': total, 'Premiere web rush starts (s)': surgeAt / 1000,
				'Regular previews by 2 s': regular.opening, 'Premiere previews by 2 s': rush.opening,
				'Regular web requests offered': regular.offered, 'Premiere web requests offered': rush.offered,
				'Regular web replies delivered': regular.served, 'Premiere web replies delivered': rush.served,
				'Regular late or unfinished web requests': regular.offered - regular.timely,
				'Premiere late or unfinished web requests': rush.offered - rush.timely };
		},
		visuals: () => profiles.flatMap(profile => [
			{ label: profile.name + ' · Workers', tiles: profile.workers.map((slot, index) =>
				(index + 1) + ' ' + (slot.kind === 'Film' ? 'Film ' + slot.id : slot.kind === 'Idle' && index < reserved && !flexible ? 'Reserved' : slot.kind)),
				detail: profile.readers.length + ' web requests waiting · ' + profile.waiting.length + ' films waiting' +
					(profile.webRush ? ' · Web rush at ' + surgeAt / 1000 + ' s' : '') },
			{ label: profile.name + ' · Customers', detail: profile.timely + '/' + profile.offered + ' web replies within 300 ms · ' +
				profile.opening + '/' + profile.clips + ' previews by 2 s', status: profile.readers.length > 3 ? 'waiting' : undefined },
		]),
	};
};

const replication: Model = s => {
	let healthyPublish = 0, isolatedPublish = 0, recoveryRead = 0;
	let healthyVersion: number | undefined, isolatedVersion: number | undefined, recoveredVersion: number | undefined;
	const world = new CityWorld(undefined, sample => {
		if (!sample.ok) return;
		if (sample.id === healthyPublish) healthyVersion = world.s.dbs.writer.version;
		if (sample.id === isolatedPublish) isolatedVersion = world.s.dbs.writer.version;
		if (sample.id === recoveryRead) recoveredVersion = sample.headline?.returned;
	});
	const replicaLink = world.s.layout.cables.find(c => c.from === 'writer' && c.to === 'reader')!;
	world.s.policy.sync = s.commit === 'Wait for replica';
	if (s.commit) world.s.policy.cache = false;
	if (s.shards) {
		const extra = world.build(world.s.layout.sites[0].id,'writer',{x:192,y:352})!;
		world.connect('app',extra.id);
		world.s.policy.shards = Number(s.shards);
	}
	const monitor = new MonitorTransitions();
	return {roles: world.roles, practice: (role,count) => world.testTraffic(role,count), events: () => monitor.read(world.monitorSnapshot()), step: () => world.tick(), apply(action) {
		switch (action) {
			case 'cut-replica': world.toggle(replicaLink.id); break;
			case 'publish-healthy': world.act('publish'); healthyPublish = world.s.serial; break;
			case 'publish-isolated': world.act('publish'); isolatedPublish = world.s.serial; break;
			case 'recover-publication':
				world.toggle('writer');
				if (world.promote('reader')) {
					world.act('read');
					recoveryRead = world.s.serial;
				}
				break;
			case 'shorten': world.act('shorten'); break;
			case 'fail-writer': world.toggle('writer'); break;
			case 'redirect': world.act('redirect'); break;
		}
	}, metrics(): Record<string, number> {
		if (!s.commit) return {'Successful probe':Number(world.s.lastManual?.ok === true),
			'Stored short links':Number(!!world.s.latestShort)};
		const recovered = recoveredVersion;
		const results: Record<string, number> = {
			'Healthy edit recovered': Number(healthyVersion !== undefined && recovered !== undefined && recovered >= healthyVersion),
			'Edits acknowledged during the cut': Number(isolatedVersion !== undefined),
		};
		if (recovered !== undefined) {
			results['Acknowledged edits lost'] = [healthyVersion, isolatedVersion]
				.filter(version => version !== undefined && version > recovered).length;
		}
		return results;
	}};
};

const privateRender: Model = s => {
	const world = new CityWorld();
	const output = world.s.layout.cables.find(c => c.from === 'worker')!;
	const ingress = world.s.layout.cables.find(c => c.from === 'fiber')!;
	const monitor = new MonitorTransitions();
	return {roles: world.roles, practice: (role,count) => world.testTraffic(role,count), events: () => monitor.read(world.monitorSnapshot()), step: () => world.tick(), apply(action) {
		if (action === 'cut-public') world.toggle(ingress.id);
		if (action === 'lose-output') world.toggle(output.id);
		if (action === 'restore-output' && s.output === 'Reconnect storage') world.toggle(output.id);
	}, metrics: () => ({'Published full renditions':world.s.objects.object.full})};
};
const gateway: Model = s => {
	let deliveredRedirects = 0, timelyRedirects = 0, timelyReads = 0;
	const world = new CityWorld(undefined, sample => {
		if (!sample.ok) return;
		if (sample.operation === 'redirect') {
			deliveredRedirects++;
			if (sample.ms <= 200) timelyRedirects++;
		}
		if (sample.operation === 'read' && sample.ms <= 200) timelyReads++;
	});
	if (s.limit && s.limit !== 'Unlimited') {
		world.s.policy.redirectLimitPerSecond = Number(s.limit);
	}
	world.s.policy.push = s.feed === 'Fan out on write';
	const monitor = new MonitorTransitions();
	return {roles: world.roles, practice: (role,count) => world.testTraffic(role,count), events: () => monitor.read(world.monitorSnapshot()), step(time) {
		if (s.limit) world.act('read', {at: time + 300, manual: false});
		world.tick();
	}, apply(action) {
		if (action === 'surge') { world.s.surge = 'redirect'; world.s.surgeUntil = 10; }
		if (action === 'publish-message') world.act('message');
	}, metrics: (): Record<string, number> => s.limit ? {'Redirects within 200 ms':timelyRedirects, 'Refusals at ingress':world.s.rateLimited,
		'Article reads within 200 ms':timelyReads, 'Redirects delivered':deliveredRedirects,
		'Other request failures':world.s.failed - world.s.rateLimited,
	} : {'Follower deliveries':world.s.consumers.chat.messages}};
};

const telemetry: Model = s => {
	const world = new CityWorld();
	const line = world.s.layout.cables.find(c => c.from === 'writer' && c.to === 'log')!;
	let received = 0;
	const monitor = new MonitorTransitions();
	return {roles: world.roles, practice: (role,count) => world.testTraffic(role,count), events: () => monitor.read(world.monitorSnapshot()), step() {
		world.tick();
		if (world.reportHealth('writer',1)) received++;
	}, apply(action) {
		if (action === 'cut' || action === 'repair' && s.path === 'Reconnect collector path') world.toggle(line.id);
	},metrics: () => ({'Health reports received':received})};
};

export const operationModels = { loadBalancer, sharedCompute, replication, privateRender, gateway, telemetry };
