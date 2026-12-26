import { AssetTrace, PlayerInventory } from '../../types/simulation';

export type AssetPredicate = (trace: AssetTrace) => boolean;

/**
 * Counts matching assets held in the player's bag or hands.
 */
export function countPlayerAssets(
  inv: PlayerInventory | undefined | null,
  assetTraces: Record<string, AssetTrace> | undefined | null,
  predicate: AssetPredicate
): number {
  if (!inv || !assetTraces) return 0;
  let count = 0;
  for (const serial of inv.bagSerials || []) {
    const t = assetTraces[serial];
    if (t && predicate(t)) count++;
  }
  if (inv.handsDeviceId) {
    const handsTrace = assetTraces[inv.handsDeviceId];
    if (handsTrace && predicate(handsTrace)) count++;
  }
  return count;
}

export function hasPlayerAsset(
  inv: PlayerInventory | undefined | null,
  assetTraces: Record<string, AssetTrace> | undefined | null,
  predicate: AssetPredicate
): boolean {
  return countPlayerAssets(inv, assetTraces, predicate) > 0;
}

export const isPatchCableTrace: AssetPredicate = (t) =>
  t.slot === 'patchCable' || t.sku === 'cable-cat6';

export const isFaceplateTrace: AssetPredicate = (t) =>
  t.slot === 'furniture_faceplate' || t.sku === 'faceplate-6p';
