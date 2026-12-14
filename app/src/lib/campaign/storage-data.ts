export const history = { users: 8, days: 30, limit: 10, reader: 0 };
export const supplierNames = { initial: 'North Mill', corrected: 'North Works' };
export const attributes: Record<string, Record<string, string | number>> = {
	book: { pages: 240, author: 'Ada' },
	laptop: { ram_gb: 16, screen_inches: 14 },
	shirt: { size: 'XL', material: 'Cotton' },
};
export const columnCount = new Set(Object.values(attributes).flatMap(record => Object.keys(record))).size;
