import type { PackingSlip } from './resources/packing-slip';

export interface Mark {
	/** A returned page can be incomplete or late even though it reached the dock. */
	slip?: PackingSlip;
	wipe?: boolean;
	purge?: boolean;
	/** Actual exposed stock after a cache mutation or when a storage slot opens. */
	shelf?: readonly { key: number; version: number }[];
	queue?: { pool: number; processor: number };
	urgent?: boolean;
	at: number; // ms in the shared engine, sorted by time
	pad: number;
	op: 'read' | 'write' | 'drop' | 'wait' | 'work' | 'reply' | 'copy' | 'off';
	key: number; // trays use 3 shapes, any nonnegative integer
	text: string; // physical explanation of this particular event
	departed?: number; // recorded pickup time at the source when the transfer has its own leg
	from?: number; // fiber from another pad for this handoff
	version?: number;
	until?: number; // end of sustained work, optional
}
