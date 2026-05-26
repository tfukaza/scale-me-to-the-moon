/**
 * Consumer-side alias for the framework's `CanvasObject` base class.
 *
 * Game visuals in this directory call the base "NodeVisual" by
 * convention; the framework calls it `CanvasObject` (spec §2.1). This
 * file is purely a re-export so the consumer's mental model stays
 * intact without touching the framework's naming.
 */

export { CanvasObject as NodeVisual } from '../framework/object';
export { CanvasObject } from '../framework/object';
