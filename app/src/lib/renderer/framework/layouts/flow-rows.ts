/**
 * "Flow-rows" layout strategy. N items get laid out in N vertically-stacked
 * rows, each row at y = rowTop + i * rowHeight; columns within a row at
 * x = xStart + j * xSpacing. Items can have a sub-row "relay" position at
 * y = rowY + relayDy.
 *
 * Used by process-graph.ts to lay out 8 stacked pipelines inside the
 * server's pipelines slot. Phase 5.1 lifted the math out of process-graph
 * so it can be parameterized per container type. The pure functions here
 * are unit-testable without Pixi.
 *
 * See docs/TODO-rendering-framework.md "ContainerNode + slots" — `flow-rows`
 * is one of the slot layout strategies the framework offers.
 */

export interface FlowRowsConfig {
	/** Vertical pitch between row centers. */
	rowHeight: number;
	/** Y of the first row's center, relative to the slot's top. */
	rowTop: number;
	/** X of column 0's center, relative to the slot's left. */
	xStart: number;
	/** Horizontal pitch between column centers. */
	xSpacing: number;
	/** Sub-row Y offset for "relay" nodes that sit below the row's main items. */
	relayDy: number;
}

/**
 * Defaults tuned for the Moonberry Pi server's pipelines slot. 8 rows fit
 * with ~25-px gap (trigger node = 54 tall, ROW_HEIGHT = 80, so 26-px gap).
 * Splitter/constructor nodes are taller (90+) and overlap slightly into
 * the next row's gap; that's accepted today.
 */
export const FLOW_ROWS_DEFAULT: FlowRowsConfig = {
	rowHeight: 80,
	rowTop: 60,
	xStart: 80,
	xSpacing: 110,
	relayDy: 40,
};

/** Y of the row at `idx`, relative to slot top. */
export function rowY(idx: number, config: FlowRowsConfig = FLOW_ROWS_DEFAULT): number {
	return config.rowTop + idx * config.rowHeight;
}

/** X of column `idx`, relative to slot left. */
export function columnX(idx: number, config: FlowRowsConfig = FLOW_ROWS_DEFAULT): number {
	return config.xStart + idx * config.xSpacing;
}

/** Y of a row's relay (below the row's primary items). */
export function relayY(rowIdx: number, config: FlowRowsConfig = FLOW_ROWS_DEFAULT): number {
	return rowY(rowIdx, config) + config.relayDy;
}

/** Y of a relay given the row's Y directly (when row index isn't handy). */
export function relayYFromRow(rowY: number, config: FlowRowsConfig = FLOW_ROWS_DEFAULT): number {
	return rowY + config.relayDy;
}

/**
 * Y centered across all rows — useful for elements shared between rows
 * (e.g. an entry adapter that fans out to every row's trigger).
 */
export function rowsCenterY(rowCount: number, config: FlowRowsConfig = FLOW_ROWS_DEFAULT): number {
	if (rowCount <= 0) return config.rowTop;
	return config.rowTop + ((rowCount - 1) * config.rowHeight) / 2;
}

/**
 * Iterate `items`, calling `fn` with each item's resolved row Y. Convenience
 * for build code that doesn't want to compute rowY itself.
 */
export function layoutFlowRows<T>(
	items: readonly T[],
	fn: (item: T, rowY: number, rowIdx: number) => void,
	config: FlowRowsConfig = FLOW_ROWS_DEFAULT,
): void {
	for (let i = 0; i < items.length; i++) {
		fn(items[i], rowY(i, config), i);
	}
}
