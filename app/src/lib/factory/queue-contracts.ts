export type UploadDesign = {
	stage: 'upload';
	profile: 'burst' | 'sustained';
	mode: 'inline' | 'buffered';
	workers: 2 | 4 | 6;
	capacity: 6 | 16;
};
export type ReceiptDesign = { stage: 'receipt'; ack: 'handoff' | 'commit'; idempotent: boolean; deliveries?: 1 | 3 | 6 };
export type OrderDesign = { stage: 'order'; policy: 'parallel' | 'global' | 'keyed' };
export type PriorityDesign = { stage: 'priority'; policy: 'arrival' | 'urgent' | 'weighted' };
export type AuditDesign = { stage: 'audit'; storage: 'queue' | 'short' | 'long' };
export type QueueDesign = (UploadDesign | ReceiptDesign | OrderDesign | PriorityDesign | AuditDesign) & {
	dispatch?: import('../game/work-queue').DispatchPolicy;
	connectedWorkers?: number;
};
export type QueueStage = QueueDesign['stage'];

export interface WriteOrder {
	readonly label: string;
	readonly incident?: 'before-write' | 'after-write' | 'malformed';
}

interface QueueContract {
	name: string;
	brief: string;
	promise: string;
	end: number;
	destination: string;
	question: string;
}

export const queueContracts: Record<QueueStage, QueueContract> & {
	receipt: QueueContract & { writes: readonly WriteOrder[] };
} = {
	upload: {
		name: 'Upload rush',
		brief: 'Creators need a quick receipt and a processed upload. Size the worker pool for a burst or sustained traffic.',
		promise: 'Acknowledge every upload within 1 s and process all of them by 16 s.',
		end: 16,
		destination: 'Processed uploads',
		question: 'When does a bigger buffer help, and when do you need more workers?',
	},
	receipt: {
		name: 'Lost acknowledgement',
		writes: [
			{ label: 'Write 1', incident: 'before-write' },
			{ label: 'Write 2', incident: 'after-write' },
			{ label: 'Malformed write', incident: 'malformed' },
			{ label: 'Write 4' },
			{ label: 'Write 5' },
			{ label: 'Write 6' },
			{ label: 'Write 7' },
		],
		brief: 'Two workers process writes. One attempt fails before writing, another loses its acknowledgement, and one job has a malformed payload.',
		promise: 'Commit and acknowledge six valid jobs with no duplicate writes, and quarantine the malformed job by 12 s.',
		end: 12,
		destination: 'Destination store',
		question: 'What happens if a worker writes successfully and crashes before acknowledging?',
	},
	order: {
		name: 'Ship in order',
		brief: 'Three orders arrive together. Each needs a stock reservation before it can ship, and two workers share the queue.',
		promise: 'Ship all three orders by 8 s without shipping any before its reservation.',
		end: 12,
		destination: 'Fulfillment',
		question: 'Which messages actually need to be ordered together, and where can work run in parallel?',
	},
	priority: {
		name: 'Urgent dispatch',
		brief: 'Eight routine scans are waiting when urgent pickup scans start coming in. Two workers handle both classes.',
		promise: 'Finish at least 7 of 10 urgent scans within 2 s and 5 of 8 routine scans within 6 s.',
		end: 12,
		destination: 'Scan results',
		question: 'How would you protect the urgent deadline while giving routine work a share of capacity?',
	},
	audit: {
		name: 'Rebuild the audit',
		brief: 'A live view reads activity as it arrives. At 12 s, an auditor joins and asks for the entire history.',
		promise: 'Deliver all 32 events to both readers by 20 s.',
		end: 20,
		destination: 'Activity views',
		question: 'When would you retain an event log, and how would you size its replay window?',
	},
};

const initialDesigns: { [Stage in QueueStage]: Extract<QueueDesign, { stage: Stage }> } = {
	upload: { stage: 'upload', profile: 'burst', mode: 'inline', workers: 2, capacity: 6 },
	receipt: { stage: 'receipt', ack: 'handoff', idempotent: false },
	order: { stage: 'order', policy: 'parallel' },
	priority: { stage: 'priority', policy: 'arrival' },
	audit: { stage: 'audit', storage: 'queue' },
};

export function initialQueueDesign<Stage extends QueueStage>(stage: Stage): (typeof initialDesigns)[Stage] {
	return { ...initialDesigns[stage] };
}

export function queueScoreStage(design: QueueDesign) {
	return design.stage === 'upload' ? 'upload-' + design.profile : design.stage;
}

export const orderPolicyLabels = {
	parallel: 'Parallel dispatch',
	global: 'Global FIFO',
	keyed: 'FIFO by order',
} satisfies Record<OrderDesign['policy'], string>;

export const priorityPolicyLabels = {
	arrival: 'Arrival order',
	urgent: 'Strict urgent priority',
	weighted: 'Weighted priority (2:1)',
} satisfies Record<PriorityDesign['policy'], string>;

export const auditStorageLabels = {
	queue: 'RabbitMQ shared work queue',
	short: 'Apache Kafka · 8 s retention',
	long: 'Apache Kafka · 20 s retention',
} satisfies Record<AuditDesign['storage'], string>;

export function describeQueueDesign(design: QueueDesign): string {
	switch (design.stage) {
		case 'upload':
			return design.workers + ' workers · ' + (design.mode === 'inline' ? 'Inline' : design.capacity + ' outstanding slots');
		case 'receipt':
			return (design.ack === 'handoff' ? 'Ack on handoff' : 'Ack after commit') +
				(design.idempotent ? ' · Idempotent writes' : ' · Repeatable writes') + ' · ' + (design.deliveries ?? 3) + ' deliveries max';
		case 'order': return orderPolicyLabels[design.policy];
		case 'priority': return priorityPolicyLabels[design.policy];
		case 'audit': return auditStorageLabels[design.storage];
	}
}
