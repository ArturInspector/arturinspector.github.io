import { claimsPrivate } from './privateHouses.js';
import { claimsPublic } from './publicHouses.js';

// Who draws an upper-city footprint (record with `up`) that sovietHouses.js did not take: null = the generic builder facade.
export function uptownOwner(b) {
  if (!b.up) return null;
  return claimsPrivate(b) ? 'private' : claimsPublic(b) ? 'public' : null;
}
