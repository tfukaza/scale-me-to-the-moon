import type { ServiceDemand } from '../game/resources/service-line';
import type { ServicePlan } from '../game/resources/portfolio';
export const services = ['Node.js', 'RabbitMQ', 'Celery', 'FFmpeg', 'PostgreSQL', 'S3', 'Cloudflare'] as const;
export type Service = (typeof services)[number];
interface ServiceLine {
	stages: Service[];
	workers: number;
	buffer: number;
}

/** Resolve a serial path up to the first incompatible input. Disconnected equipment still incurs rent. */
export function servicePlan(demand: ServiceDemand, line: ServiceLine): ServicePlan {
	const files = demand.output === 'files';
	const stages = line.stages;
	const api = stages[0] === 'Node.js';
	const queued = api && stages[1] === 'RabbitMQ';
	const processor = queued ? 2 : 1;
	const worker = api && stages[processor] === (files ? 'FFmpeg' : 'Celery');
	const publish = worker && stages[processor + 1] === (files ? 'S3' : 'PostgreSQL');
	const edge = publish && stages[processor + 2] === 'Cloudflare';
	return {
		demand,
		line: {
			api,
			publish,
			workerFraction: worker ? line.workers / 100 : 0,
			buffer: queued ? line.buffer : 0,
			throughput: files ? 1.35 : 1.12,
			offload: edge ? demand.cacheable : 0,
			daily: stages.length * 0.08 + (stages.includes('RabbitMQ') ? line.buffer / 128 : 0),
		},
	};
}
