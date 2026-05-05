import { Container } from 'pixi.js';

/**
 * Abstract base class for every visible node in the renderer.
 *
 * Each subclass owns a Pixi `Container` and exposes an `update(snapshot)`
 * method called once per frame from the registry walk. Decorations
 * (rings, glows, queue bars, count badges) are children of the container,
 * not external `Map<id, Graphics>` siblings — that's the central rule
 * the framework enforces (see docs/TODO-rendering-framework.md).
 *
 * Phase 2 introduces the base + AdapterNode subclass. Later phases add
 * SimpleNode, ContainerNode, RelayNode, LandmarkNode, QueueBufferNode.
 */
export abstract class NodeVisual<S = unknown> {
	readonly container: Container = new Container();

	/** Apply a fresh snapshot from the simulation. Idempotent. */
	abstract update(snapshot: S): void;

	/** Tear down. Removes the container from its parent and frees children. */
	destroy(): void {
		this.container.destroy({ children: true });
	}
}
