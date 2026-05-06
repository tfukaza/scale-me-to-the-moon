import { describe, it, expect } from 'vitest';
import {
	rowY, columnX, relayY, rowsCenterY, layoutFlowRows,
	FLOW_ROWS_DEFAULT,
} from '../layouts/flow-rows';

describe('rowY', () => {
	it('returns rowTop for the first row', () => {
		expect(rowY(0)).toBe(60);
	});

	it('advances by rowHeight per row', () => {
		expect(rowY(1)).toBe(140);
		expect(rowY(7)).toBe(620);
	});
});

describe('columnX', () => {
	it('returns xStart for column 0', () => {
		expect(columnX(0)).toBe(80);
	});

	it('advances by xSpacing per column', () => {
		expect(columnX(2)).toBe(300);
		expect(columnX(7)).toBe(850);
	});
});

describe('relayY', () => {
	it('places relay below the row by relayDy', () => {
		expect(relayY(0)).toBe(60 + 40);
		expect(relayY(3)).toBe(60 + 3 * 80 + 40);
	});
});

describe('rowsCenterY', () => {
	it('returns rowTop for zero rows', () => {
		expect(rowsCenterY(0)).toBe(60);
	});

	it('returns rowTop for one row', () => {
		expect(rowsCenterY(1)).toBe(60);
	});

	it('returns the midpoint Y across all rows for many rows', () => {
		// 8 rows spanning idx 0..7 → midpoint at idx 3.5 → y = 60 + 3.5*80 = 340
		expect(rowsCenterY(8)).toBe(340);
	});
});

describe('layoutFlowRows', () => {
	it('iterates items with row index + Y', () => {
		const captured: Array<{ item: string; y: number; idx: number }> = [];
		layoutFlowRows(['a', 'b', 'c'], (item, y, idx) => {
			captured.push({ item, y, idx });
		});
		expect(captured).toEqual([
			{ item: 'a', y: 60, idx: 0 },
			{ item: 'b', y: 140, idx: 1 },
			{ item: 'c', y: 220, idx: 2 },
		]);
	});

	it('honors a custom config', () => {
		const tightConfig = { ...FLOW_ROWS_DEFAULT, rowHeight: 50, rowTop: 20 };
		const ys: number[] = [];
		layoutFlowRows([1, 2, 3], (_, y) => ys.push(y), tightConfig);
		expect(ys).toEqual([20, 70, 120]);
	});
});
