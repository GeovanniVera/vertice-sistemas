import { KitPrivilege, PlayerInventory } from '../../types/simulation';

const FALLBACK_KIT_PRIVILEGES: Record<string, KitPrivilege[]> = {
  'xray-glasses': ['VIEW_CONDUITS', 'CABLE_CONNECT', 'CABLE_DISCONNECT'],
  'casco-rayos-x': ['VIEW_CONDUITS', 'CABLE_CONNECT', 'CABLE_DISCONNECT'],
  'builder-kit': [
    'VIEW_CONSTRUCTION_GRID',
    'FACEPLATE_BUILD',
    'FACEPLATE_DISMANTLE',
    'FURNITURE_BUILD_DISMANTLE',
    'CABLE_DISCONNECT',
  ],
  'electrician-kit': ['VIEW_ELECTRICAL', 'BREAKER_OPERATE'],
  'workshop-kit': ['WORKBENCH_REPAIR'],
};

/**
 * Checks whether the player's equipped kit grants the given privilege,
 * reading authoritative `activePrivileges` from WorldState when present.
 */
export function hasKitPrivilege(inv: PlayerInventory | undefined | null, privilege: KitPrivilege): boolean {
  if (!inv) return false;
  if (Array.isArray(inv.activePrivileges) && inv.activePrivileges.length > 0) {
    return inv.activePrivileges.includes(privilege);
  }
  const acc = inv.equippedAccessory;
  if (!acc) return false;
  return (FALLBACK_KIT_PRIVILEGES[acc] || []).includes(privilege);
}
