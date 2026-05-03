import type {
	Packet, PacketMeta, PacketSize, UserProfile, UserStep,
	RequestType, HttpMethod, ScenarioDef, EdgeDef, NodeDef,
} from './types';
import { getPacketSize } from './types';
import { RequestTracker } from './requests';

/** Runtime state for a single user instance */
interface UserInstance {
	profileId: string;
	name: string;
	profile: UserProfile;
	spawnTimer: number;
	burstRemaining: number;
	activeSequence: ActiveSequence | null;
	lastWrittenKey: string | null;
}

interface ActiveSequence {
	def: import('./types').UserSequence;
	step: number;
	timer: number;
	startedAt: number;
	writtenKey: string | null;
}

/**
 * UserManager manages user instances and spawns requests.
 * Each user profile creates N user instances, each with independent timing.
 */
export class UserManager {
	private instances: UserInstance[] = [];
	private nextDataId: number = 0;
	private nextReqId: number = 0;

	/** All data keys ever written (for reads to reference) */
	writtenKeys: Set<string> = new Set();
	/** Ordered list for random selection (Set doesn't support random access) */
	private writtenKeysList: string[] = [];

	/** Global traffic multiplier (slider value). Scales user-spawn timers. */
	rpsMultiplier: number = 1;

	/**
	 * Sliding window of emission timestamps (ms in scaled-game time).
	 * Used by `currentRps` to expose the actual request generation rate
	 * — what the user is really sending vs. what the slider suggests.
	 */
	private emissionTimestamps: number[] = [];
	private gameTime: number = 0;
	private static readonly RPS_WINDOW_MS = 8000;

	constructor(profiles: UserProfile[]) {
		for (const profile of profiles) {
			for (let i = 0; i < profile.count; i++) {
				const name = profile.count > 1 ? `${profile.name} ${i + 1}` : profile.name;
				this.instances.push({
					profileId: profile.id,
					name,
					profile,
					spawnTimer: Math.random() * (profile.requestInterval ?? 2000),
					burstRemaining: 0,
					activeSequence: null,
					lastWrittenKey: null,
				});
			}
		}
	}

	/**
	 * Update all user instances. Returns packets to emit from the internet node.
	 * Each returned item includes the packet metadata and the UserRequest ID.
	 */
	tick(
		dt: number,
		scenario: ScenarioDef,
		tracker: RequestTracker,
		internetEdgeId: string,
	): { meta: PacketMeta; requestId: string }[] {
		this.gameTime += dt;
		const results: { meta: PacketMeta; requestId: string }[] = [];
		const scaledDt = dt * this.rpsMultiplier;

		for (const inst of this.instances) {
			const profile = inst.profile;

			// Handle active sequences
			if (inst.activeSequence) {
				const seq = inst.activeSequence;
				seq.timer -= dt;
				if (seq.timer <= 0) {
					const stepDef = seq.def.steps[seq.step];
					const forceKey = stepDef.readAfterWrite && seq.writtenKey ? seq.writtenKey : undefined;
					const result = this.emitRequest(inst, scenario, tracker, internetEdgeId, stepDef.action.requestType, forceKey, stepDef);
					if (result) results.push(result);
					seq.step++;
					if (seq.step >= seq.def.steps.length) {
						inst.activeSequence = null;
					} else {
						seq.timer = stepDef.delayAfter ?? 500;
					}
				}
				continue;
			}

			// Normal spawn timing
			inst.spawnTimer -= scaledDt;
			if (inst.spawnTimer <= 0) {
				switch (profile.pattern) {
					case 'steady': {
						const result = this.emitRequest(inst, scenario, tracker, internetEdgeId);
						if (result) results.push(result);
						inst.spawnTimer = profile.requestInterval ?? 2000;
						break;
					}
					case 'burst': {
						if (inst.burstRemaining <= 0) {
							inst.burstRemaining = profile.burstSize ?? 3;
						}
						const result = this.emitRequest(inst, scenario, tracker, internetEdgeId);
						if (result) results.push(result);
						inst.burstRemaining--;
						inst.spawnTimer = inst.burstRemaining > 0 ? 200 : (profile.burstCooldown ?? 5000);
						break;
					}
					case 'idle': {
						const result = this.emitRequest(inst, scenario, tracker, internetEdgeId);
						if (result) results.push(result);
						inst.spawnTimer = (profile.requestInterval ?? 8000) + Math.random() * 4000;
						break;
					}
				}
			}
		}

		// Record this tick's emissions for the rolling rate window.
		for (let i = 0; i < results.length; i++) {
			this.emissionTimestamps.push(this.gameTime);
		}
		// Lazy-compact when more than half the buffer is stale.
		const cutoff = this.gameTime - UserManager.RPS_WINDOW_MS;
		let firstValid = 0;
		while (firstValid < this.emissionTimestamps.length && this.emissionTimestamps[firstValid] < cutoff) {
			firstValid++;
		}
		if (firstValid > this.emissionTimestamps.length / 2) {
			this.emissionTimestamps.splice(0, firstValid);
		}

		return results;
	}

	/**
	 * Empirical request emission rate (req/sec, in scaled game time) over the
	 * last RPS_WINDOW_MS. This is what's actually arriving at the simulation —
	 * the slider's "TRAFFIC ×" value is just a multiplier on user-profile
	 * spawn timers, not a true req/sec setting.
	 */
	get currentRps(): number {
		const cutoff = this.gameTime - UserManager.RPS_WINDOW_MS;
		let firstValid = 0;
		while (firstValid < this.emissionTimestamps.length && this.emissionTimestamps[firstValid] < cutoff) {
			firstValid++;
		}
		const count = this.emissionTimestamps.length - firstValid;
		return (count / UserManager.RPS_WINDOW_MS) * 1000;
	}

	private pickRequestType(profile: UserProfile, scenario: ScenarioDef): RequestType {
		const weights = profile.requestWeights ?? scenario.requestWeights;
		const types = scenario.requestTypes;
		const r = Math.random();
		let cumulative = 0;
		for (const type of types) {
			cumulative += weights[type] ?? 0;
			if (r < cumulative) return type;
		}
		return types[types.length - 1];
	}

	private emitRequest(
		inst: UserInstance,
		scenario: ScenarioDef,
		tracker: RequestTracker,
		internetEdgeId: string,
		forceType?: RequestType,
		forceKey?: string,
		stepDef?: UserStep,
	): { meta: PacketMeta; requestId: string } | null {
		const type = forceType ?? this.pickRequestType(inst.profile, scenario);
		const mapping = scenario.endpointMap[type];
		if (!mapping) return null;

		const requestId = `ur-${this.nextReqId++}`;
		const action = stepDef?.action;
		const httpMethod = (action?.httpMethod ?? mapping.method) as HttpMethod;
		const endpoint = action?.endpoint ?? mapping.endpoint;

		// Resolve data size
		let dataSize: PacketSize;
		if (action?.dataSize) {
			if (Array.isArray(action.dataSize)) {
				const [min, max] = action.dataSize;
				const sizes: PacketSize[] = [1, 2, 4, 8];
				const validSizes = sizes.filter((s) => s >= min && s <= max);
				dataSize = validSizes[Math.floor(Math.random() * validSizes.length)] ?? min;
			} else {
				dataSize = action.dataSize;
			}
		} else {
			dataSize = 4;
		}

		// Generate or pick data key
		let dataKey: string | undefined;
		if (forceKey) {
			dataKey = forceKey;
		} else if (httpMethod === 'POST') {
			dataKey = `post-${this.nextDataId++}`;
		} else if (this.writtenKeysList.length > 0) {
			dataKey = this.writtenKeysList[Math.floor(Math.random() * this.writtenKeysList.length)];
		}

		// Create tracked request
		const timeout = stepDef?.latencyTolerance ?? inst.profile.timeout;
		const req = tracker.create(requestId, type, inst.profileId, inst.name, timeout);

		// Track written key
		if (httpMethod === 'POST' && dataKey) {
			inst.lastWrittenKey = dataKey;
			req.writtenKey = dataKey;
		}

		// Start sequence if applicable
		if (inst.profile.sequences && !forceType) {
			for (const seqDef of inst.profile.sequences) {
				if (seqDef.steps.length > 1 && seqDef.steps[0].action.requestType === type) {
					inst.activeSequence = {
						def: seqDef,
						step: 1,
						timer: seqDef.steps[0].delayAfter ?? 500,
						startedAt: 0, // filled by caller if needed
						writtenKey: httpMethod === 'POST' ? dataKey ?? null : null,
					};
					break;
				}
			}
		}

		if (inst.activeSequence && httpMethod === 'POST' && dataKey) {
			inst.activeSequence.writtenKey = dataKey;
		}

		// Cap written keys
		if (dataKey && httpMethod === 'POST' && !this.writtenKeys.has(dataKey)) {
			this.writtenKeys.add(dataKey);
			this.writtenKeysList.push(dataKey);
			if (this.writtenKeys.size > 500) {
				const oldest = this.writtenKeysList.shift()!;
				this.writtenKeys.delete(oldest);
			}
		}

		return {
			requestId,
			meta: {
				userRequestId: requestId,
				requestType: type,
				purpose: 'request',
				httpMethod,
				endpoint,
				dataKey,
				dataSize,
			},
		};
	}
}
