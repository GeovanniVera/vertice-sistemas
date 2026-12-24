import { CartUnit, PlayerInventory } from '../../types/simulation';

export function isCartInDropZone(cart: CartUnit): boolean {
  return cart.tx >= 37 && cart.tx <= 38 && cart.ty >= 1 && cart.ty <= 4;
}

export function isCartAccessible(cart: CartUnit, inv?: PlayerInventory | null): boolean {
  if (!inv) return false;
  if (inv.pushingCartId === cart.cartId || cart.pushedByPlayerId === inv.playerId) return true;
  if (inv.floor !== cart.floor) return false;
  if (isCartInDropZone(cart)) return true;
  const rows = inv.floor === 'B1' ? 32 : 24;
  const ptx = (inv.x / 100) * 40;
  const pty = (inv.y / 100) * rows;
  return Math.hypot(cart.tx + 0.5 - ptx, cart.ty + 0.5 - pty) <= 4.0;
}

export function getAccessibleCarts(
  carts?: Record<string, CartUnit>,
  inv?: PlayerInventory | null
): CartUnit[] {
  if (!carts) return [];
  return Object.values(carts)
    .filter((c) => isCartAccessible(c, inv))
    .sort((a, b) => a.cartId.localeCompare(b.cartId));
}
