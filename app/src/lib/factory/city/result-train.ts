import type { TrainCar, TrainTrace } from '../../game/resources/module-grid';
import type { Row } from '../../game/resources/rows';
import type { Transit } from './network';

export interface TrainItem {
	readonly value: string;
	readonly cargo?: string;
}

interface ResultItem extends TrainItem {
	readonly row?: Row;
	readonly post?: number;
	readonly empty?: true;
}

export interface ResultFlight {
	readonly trainRow: number;
	leg: number;
	due: number;
}

/** All cars of one reply share its captured route and one pending clock event. */
export interface ResultTrain {
	readonly kind: 'table' | 'posts' | 'reply';
	readonly route: readonly Transit[][];
	readonly items: readonly ResultItem[];
	readonly trace: TrainTrace;
	readonly flights: ResultFlight[];
	readonly received: number[];
	/** Earlier cars of a restored legacy reply have no retained trace. */
	firstCar: number;
	next: number;
}

export function resultTrain(kind: ResultTrain['kind'], route: ResultTrain['route'],
	items: readonly ResultItem[], trace: TrainTrace): ResultTrain {
	return { kind, route, items, trace, flights: [], received: [], firstCar: 0, next: 0 };
}

const carSpacingMs = 2;

export function carDeparture(train: ResultTrain, row: number) {
	return train.trace.at + row * carSpacingMs;
}

export interface TrainPort {
	send(car: TrainCar, leg: readonly Transit[], at: number): number | undefined;
	arrive(car: TrainCar, leg: readonly Transit[], at: number): boolean;
	land(car: TrainCar, at: number): void;
	car(row: number): TrainCar;
}

/** Arrivals from a prior hop run before a simultaneous departure. Failed
 * cars never start a new hop. Already sent cars still arrive or fail. */
export function advanceResultTrain(train: ResultTrain, at: number, port: TrainPort): number {
	const { trace, route, flights } = train;
	let remaining = 0, due = Infinity;
	for (const flight of flights) {
		if (flight.due <= at) {
			const car = trace.cars[flight.trainRow - train.firstCar];
			if (!port.arrive(car, route[flight.leg], at)) {
				trace.failed = true;
				continue;
			}
			if (++flight.leg >= route.length) {
				car.arrived = at;
				train.received.push(flight.trainRow);
				port.land(car, at);
				continue;
			}
			const next = port.send(car, route[flight.leg], at);
			if (next === undefined) {
				trace.failed = true;
				continue;
			}
			flight.due = next;
		}
		flights[remaining++] = flight;
		due = Math.min(due, flight.due);
	}
	flights.length = remaining;
	if (!trace.failed && train.next < train.items.length && carDeparture(train, train.next) <= at) {
		const row = train.next++;
		const slot = row - train.firstCar;
		const car = trace.cars[slot] ?? port.car(row);
		trace.cars[slot] = car;
		const next = port.send(car, route[0], at);
		if (next === undefined) trace.failed = true;
		else {
			flights.push({ trainRow: row, leg: 0, due: next });
			due = Math.min(due, next);
		}
	}
	return Math.min(due, !trace.failed && train.next < train.items.length ? carDeparture(train, train.next) : Infinity);
}
