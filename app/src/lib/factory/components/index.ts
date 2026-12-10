import { transit, resolver, service, servingSites, sampleEvery } from './network';
import { storageRegion, reservation, stagedWrite, cachedRead } from './storage';
import { shardRouter, eventDelivery } from './stream';
export const library = {
	transit,
	resolver,
	service,
	servingSites,
	sampleEvery,
	storageRegion,
	reservation,
	cachedRead,
	stagedWrite,
	shardRouter,
	eventDelivery,
};
