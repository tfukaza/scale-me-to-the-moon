/** Contacts on a recorded trip. Presentation can translate the text
 * without changing what the selected machine did. */
export type DispatchPhase = 'send' | 'wait' | 'app' | 'accept' | 'pickup' | 'encode' |
	'write' | 'save' | 'receipt' | 'error' | 'close' | 'serve' | 'commit';

/** The ordinal survives a rebuild even when extra background messages
 * change packet IDs. Times are absolute observations on the factory clock. */
export interface DispatchBuild {
	index: number;
	key: number;
	queued: boolean;
	sent: number;
	app?: number;
	arrived?: number;
	started?: number;
	processed?: number;
	accepted?: number;
	pickup?: number;
	/** Zero-based slot on the worker. */
	slot?: number;
	encoded?: number;
	writing?: number;
	/** Booked S3 service still owed at close, never proof of a save. */
	writeRemainingMs?: number;
	saved?: number;
	/** Worker receives confirmation from storage. The crew has a separate reply. */
	confirmed?: number;
	receipt?: number;
	failed?: number;
	closed?: number;
}
