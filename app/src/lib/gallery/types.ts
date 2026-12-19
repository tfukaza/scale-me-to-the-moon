/** Registered game art, in native art pixels. Gallery poses exercise the same
 * painter as the floor. No gallery clock drives a simulation or a score. */
export type Group =
	'Compute' | 'Storage' | 'Network' | 'Workers' | 'Modules' | 'Parts' | 'Cargo' | 'Infrastructure';
export type Paint = (
	c: CanvasRenderingContext2D,
	images: Record<string, HTMLImageElement>,
	frame: number,
	variant?: number,
) => void;
export interface Entry {
	id: string;
	name: string;
	family?: string;
	/** Optional named configurations, kept together under the original entity. */
	variants?: readonly string[];
	/** Preserve the source, playable example and bookmarks of an installed configuration. */
	configurations?: readonly ({ id: string; play: NonNullable<Entry['play']>; source: string } | undefined)[];
	/** A pose strip may encode alternatives instead of continuous motion. */
	still?: number;
	labels?: readonly string[];
	group: Group;
	description: string;
	/** Repository-relative source path. */
	source: string;
	/** Playable route and title, where known. */
	play?: { href: string; label: string };
	/** URLs keyed by their actual asset path in the painter. */
	art: readonly string[];
	/** Canvas size in native pixels. Draw from the top left, centered within these bounds. */
	width: number;
	height: number;
	/** Pose 0 at rest. Frame i is 30 fps floor frame i (`animationFrameMs` apart), timed as
	 * the floor plays the same art. Poses that are alternatives use `still` and `labels`. */
	frames?: number;
	draw: Paint;
}
