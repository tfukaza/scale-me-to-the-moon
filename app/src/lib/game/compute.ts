/**
 * Compute cost constants — shared cycle counts for the canonical
 * units of work the simulator charges against the host CPU pool.
 *
 * The legacy `ComputeEngine` class that owned per-task cycle accounting
 * has been retired in favour of `PipelineWalker`. The only thing this
 * module still exports is the cost table; the walker reads these
 * values from each pipeline-node entity's `costFor(packet)`.
 */
export const COMPUTE_COSTS = {
	parseRequest: 4,
	buildResponse: 2,
	serializeQuery: 1,
	processDbResponse: 2,
	cacheLookup: 0.5,
	connectionSetup: 3,
	connectionTeardown: 1,
	coroutineSwitch: 0.05,
	poolMaintenance: 0.1,
	embeddedStoreOp: 1,
};
