import { pathWins } from './junior-path-fixture';
import { fleetWins } from './junior-fleet-fixture';
import { lineWins } from './junior-line-fixture';
import { recordWins } from './junior-records-fixture';

export const juniorWins = { ...pathWins, ...fleetWins, ...lineWins, ...recordWins };
