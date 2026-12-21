import { platformDeck } from '../../game/placeables/catalog';

export const deckTile = { x: 24, y: 14 } as const;
export const halfTile = { x: deckTile.x / 2, y: deckTile.y / 2 } as const;
export const groundOffset = 16;
/** The server platform deck's height above its floor, from the catalog. */
export const serviceDeckRise = platformDeck.rise;
