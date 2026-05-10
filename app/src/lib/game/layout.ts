import type { NodeType } from './types';

/**
 * Pixel constants that define the shape of a "container" node's interior.
 *
 * A container node (server, internet) has a header bar across the top and,
 * for servers specifically, a reserved bottom region for the embedded
 * SQLite + 127.0.0.1 loopback adapter. The remaining vertical band — the
 * "pipeline area" — is where ProcessRenderer draws request flows.
 *
 * These were previously local to renderer.ts but are now shared with
 * scenarios so port placement (e.g. the boundary 10.0.0.2 adapter) can be
 * declared up front instead of overridden per-frame.
 *
 * See docs/game/rendering-framework.md.
 */
export const CONTAINER_HEADER_H = 32;
export const PIPELINE_BOTTOM_RESERVE = 200;
export const PIPELINE_MIN_HEIGHT = 120;

/**
 * Y-coordinate (relative to a container node's center) of the pipeline
 * area's vertical midpoint. The boundary 10.0.0.2 adapter sits at this Y
 * on the container's left edge so the wire from internet visually
 * terminates AT the adapter circle.
 *
 * Replaces the math previously buried in alignPortToContainerAdapter.
 */
export function pipelineCenterY(
	containerSize: { width: number; height: number },
	type: NodeType,
): number {
	const interiorH = containerSize.height - CONTAINER_HEADER_H;
	const reserve = type === 'server' ? PIPELINE_BOTTOM_RESERVE : 0;
	const pipelineH = Math.max(PIPELINE_MIN_HEIGHT, interiorH - reserve);
	return -containerSize.height / 2 + CONTAINER_HEADER_H + pipelineH / 2;
}
