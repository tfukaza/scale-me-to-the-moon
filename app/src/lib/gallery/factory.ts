import type { Entry } from './types';
import { machineSprite } from '../factory/machine-sprites';
import { idleHold, liftFrames, machineColumn, workFrames } from '../factory/machine-cycle';
import { fixtureMs, joinMs, mastStart } from '../factory/infrastructure-art';
import { at, cycle, span, storageMs, stroke } from './timing';
import { liftSheet, paintMachine } from '../factory/floor-sprite';
import { drawDeskVault, vaultArt, vaultCell } from '../factory/desk-postgres';
import { serviceSteps } from '../factory/desk-stroke';
import type { Pose } from '../factory/floor-motion';
import type { ServiceArt } from '../factory/service-art';
import { isStackArt, stackNames } from '../factory/stack-art';
import { mastY, yardX, yardY } from '../factory/yard-atlas';
import receiver from '../factory/receiver.json';

const workshop = (path: string, label: string) => ({ href: '/workshops/' + path, label });
const catalog = workshop('new-grad/catalog', 'Catalog launch');
const dispatch = workshop('new-grad/dispatch', 'Dispatch desk');
const farm = workshop('junior/render-farm', 'Shared render farm');
const video = workshop('senior/video-site?workload=video-zone-failure', 'Make a video site');
const shared = workshop('junior/shared-machine', 'The shared machine');
const yard = '/machines/yard.png';
const aerial = '/machines/receiver.png';
// A read stay, then a write stay, each over the floor's storage stroke.
const deskStroke = span(storageMs) - 1;
function deskColumn(frame: number) {
	if (!frame) return 0;
	const write = frame > deskStroke;
	const t = Math.max(0, stroke(frame - (write ? deskStroke : 0), storageMs));
	return 1 + Math.round(t * serviceSteps) + (write ? serviceSteps + 1 : 0);
}
// One idle turn of the motor on its 12-frame hold, then working strokes.
const idle = 6 * idleHold;
const mastMs = fixtureMs * (1 - mastStart);
const dishFrames = span(joinMs) + cycle(300);

// One entry per physical design. The desk registry maps aliases such as
// 'cache-bank' and 'object-store' to these same Redis and S3 sheets.
function machine(
	model: ServiceArt, group: Entry['group'], description: string,
	play?: Entry['play'], title?: string,
): Entry {
	const sprite = machineSprite('app', 1, model);
	const meta = {
		id: 'desk-' + model,
		name: title ?? (isStackArt(model) ? stackNames[model] : model),
		group, family: 'Workshop desk', description, play,
	};
	if (sprite.vault) {
		const levels = sprite.vault.replica ? [1] : [1, 2, 3, 4];
		const configurations = levels.map(level => machineSprite('app', level, model).vault!);
		return {
			...meta, source: 'app/src/lib/factory/desk-postgres.ts', art: [vaultArt],
			width: vaultCell.width, height: vaultCell.height, frames: 1 + 2 * deskStroke,
			variants: [...levels.map(level => 'Tier ' + level), 'Waiting calls', 'Refused call'],
			draw(c, images, frame, variant = 0) {
				const status = variant - levels.length;
				const vault = configurations[variant] ?? configurations[0];
				drawDeskVault(c, images[vaultArt], vault, vaultCell.x, vaultCell.y, status < 0 ? deskColumn(frame) : 0,
					status === 1, status < 0 ? 0 : Math.min(3, Math.floor(at(frame) / 120)));
			},
		};
	}
	const art = [sprite.motionUrl];
	if (sprite.lift) art.push(liftSheet);
	const reads = sprite.readUrl !== sprite.motionUrl;
	if (reads) art.push(sprite.readUrl);
	const pose: Pose = {
		node: { id: model, kind: 'app', x: 0, y: 0, sprite },
		frame: 0, strokeFrame: 0, life: -1, pad: 0, padAt: 0, manual: false,
		modules: [], installed: [], tierY: 0, tierClip: 0, seen: 0, seed: 0, placed: 0, dx: 0, dy: 0,
	};
	if (model === 'nginx') {
		const tiers = [1, 2, 3, 4].map(level => ({
			...pose, node: { ...pose.node, sprite: machineSprite('app', level, model) },
		}));
		return {
			...meta, art: tiers.map(t => t.node.sprite.motionUrl), source: 'tools/art/lunar/pallet-gate.js',
			// Idle, working, then warning: the last two on the 3-frame working hold.
			width: 136, height: 132 + tiers[3].node.sprite.rise, frames: idle + 2 * workFrames,
			variants: tiers.map(t => 'Tier ' + t.node.sprite.tier),
			draw(c, images, frame, variant = 0) {
				const tier = tiers[variant];
				const state = frame < idle ? 0 : frame < idle + workFrames ? 1 : 2;
				tier.frame = state * 6 + machineColumn(at(frame), state > 0);
				paintMachine(c, tier, 68, 100 + tiers[3].node.sprite.rise, images[tier.node.sprite.motionUrl]);
			},
		};
	}
	return {
		...meta, art, source: 'app/src/lib/factory/floor-sprite.ts',
		width: 136, height: 132, frames: idle + (sprite.lift ? liftFrames : reads ? 2 * workFrames : workFrames),
		draw(c, images, frame) {
			const stroke = frame - idle;
			const read = reads && stroke >= workFrames;
			pose.strokeFrame = Math.max(0, stroke);
			pose.frame = stroke < 0 ? machineColumn(at(frame), false)
				: 6 + (sprite.lift ? Math.floor(stroke / 4) : machineColumn(at(stroke), true));
			paintMachine(c, pose, 68, 100, images[read ? sprite.readUrl : sprite.motionUrl], images[liftSheet]);
		},
	};
}

export const factory: Entry[] = [
	machine('postgresql', 'Storage', 'The writer takes a row into storage and sends a copy back on a read.', catalog, 'PostgreSQL desk writer'),
	machine('postgresql-replica', 'Storage', 'A second database applies changes from the writer. Readers can reach it before a change arrives.',
		workshop('new-grad/morning-edition?workload=old-headline', 'The morning edition'), 'PostgreSQL desk replica'),
	machine('redis', 'Storage', 'A cached copy saves a trip to the database until it expires or gets evicted.',
		workshop('new-grad/blog?workload=cache-eviction', 'The viral blog'), 'Redis desk cache'),
	machine('sqlite', 'Storage', 'Each application server keeps its own file. Another server can have different contents.', undefined, 'SQLite file insert'),
	machine('mongodb', 'Storage', 'A product and its attributes can travel together in one document.',
		workshop('new-grad/product-catalog', 'The expanding catalog')),
	machine('mysql', 'Storage', 'A transaction reserves a seat while competing customers try to claim it.',
		workshop('new-grad/seats', 'Last seat'), 'MySQL desk store'),
	machine('cassandra', 'Storage', 'The partition key determines where activity history is stored.',
		workshop('junior/history-store', 'Activity history')),
	machine('dynamodb', 'Storage', 'A short code is the lookup key for its destination.', workshop('new-grad/short-links', 'Short links')),
	machine('neo4j', 'Storage', 'Follow connections between people to find mutual contacts.', workshop('junior/people', 'People you may know')),
	machine('s3', 'Storage', 'Workers upload completed renders for later pickup.', farm, 'Amazon S3 desk store'),
	machine('clickhouse', 'Storage', 'Count view events in batches without querying the video catalog for every report.', video),
	machine('elasticsearch', 'Storage', 'A search index lets the assistant retrieve relevant documents.',
		workshop('staff/knowledge-assistant?workload=knowledge-assistant-incident', 'Enterprise knowledge assistant')),
	machine('kafka', 'Workers', 'Keep an ordered event log for consumers that read at their own pace.', video),
	machine('rabbitmq', 'Workers', 'The broker holds a job until a worker can take it.', dispatch, 'RabbitMQ desk broker'),
	machine('celery', 'Workers', 'A worker picks up a queued job and runs it in the background.', dispatch, 'Celery desk worker'),
	machine('blender', 'Workers', 'Preview jobs and finished frames compete for the same rendering capacity.', farm, 'Blender desk renderer'),
	machine('ffmpeg', 'Workers', 'Turn an uploaded film into a playable encoding.', workshop('new-grad/premiere', 'Premiere Night')),
	machine('otel', 'Infrastructure', 'A collector forwards observations from running services.', { href: '/campaign?chapter=launch-screenings', label: 'Launch screenings' }),
	machine('pgbouncer', 'Network', 'Applications share a limited pool of database connections.', workshop('junior/midnight-drop', 'Midnight Drop')),
	machine('nginx', 'Network', 'The inlet piston follows traffic. The stop stays shut under overload.', workshop('new-grad/blog-data', 'The publishing platform')),
	machine('frr', 'Network', 'A router connects paths between networks.'),
	machine('nftables', 'Network', 'A firewall decides which packets may continue.'),
	machine('cloudflare', 'Network', 'Serve a cached poster near the visitor and fetch a new copy when needed.',
		workshop('new-grad/edge-cdn?workload=edge-ticket', 'Festival poster')),
	machine('docker', 'Compute', 'The container carries the application and the files it needs to run.', { href: '/', label: 'Title floor' }, 'Docker'),
	machine('kube-service', 'Infrastructure', 'The service gives callers one address for a changing set of Pods.', undefined, 'Kubernetes Service'),
	machine('node-server', 'Infrastructure', 'An owned host provides space for scheduled Pods.', undefined, 'Server node'),
	machine('node-cloud', 'Infrastructure', 'A rented host provides capacity while its lease is active.', undefined, 'Cloud node'),
	machine('terminal', 'Infrastructure', 'Operators review rental charges at the billing desk.',
		{ href: '/campaign?chapter=fleet-contract', label: 'Fleet contract' }, 'Operator terminal'),
	{
		id: 'desk-mast', name: 'Control mast', group: 'Infrastructure', family: 'Cluster yard',
		description: 'The controller keeps in touch with each host over a separate radio link.',
		source: 'app/src/lib/factory/infrastructure-art.ts', play: shared, art: [yard],
		width: 72, height: 105, frames: cycle(mastMs) + 1, still: cycle(mastMs),
		draw(c, images, frame) {
			const stage = Math.min(5, Math.floor(6 * at(frame) / mastMs));
			c.drawImage(images[yard], yardX(4, 72, 0), yardY(4, 0), 72, 72, 0, 33, 72, 72);
			c.drawImage(images[yard], stage * 64, mastY, 64, 64, 4, 0, 64, 64);
		},
	},
	{
		id: 'desk-receiver', name: 'Host radio', group: 'Infrastructure', family: 'Cluster yard',
		description: 'The dish turns to face the controller as a host joins the cluster.',
		source: 'app/src/lib/factory/infrastructure-art.ts', play: shared, art: [aerial],
		// A join from straight up to a controller half a turn away, sampled as the floor turns it.
		width: 32, height: 32, frames: dishFrames,
		draw(c, images, frame) {
			const p = Math.max(0, stroke(frame, joinMs));
			const tilt = Math.round((90 - 60 * p) / 15), yaw = Math.round(180 * p);
			const [x, y, w, h, dx, dy] = receiver[tilt === 6 ? 2160 : tilt * 360 + yaw];
			c.drawImage(images[aerial], x, y, w, h, 16 + dx, 24 + dy, w, h);
		},
	},
];
