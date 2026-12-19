import { burst } from './depth-capacity-packets';
import type { Model } from './experiment';
import { festivalDelivery } from './edge-delivery';
const staticAssets: Model = (settings, board) => festivalDelivery(settings, board);

export const networkLessons = { staticAssets, burst };
