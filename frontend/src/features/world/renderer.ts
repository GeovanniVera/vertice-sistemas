import { CameraTransform } from './camera';
import {
  Direction,
  FloorId,
  getIncompleteDesksForFloor,
  getPcNodesForFloor,
  InteractTarget,
  WorldInteractionState,
} from './interactions';
import { renderTilesAndRooms } from './render/renderTilesAndRooms';
import { renderElectricalConduits, renderXrayNetworkLayer } from './render/renderConduitsAndXray';
import {
  renderFaceplates,
  renderPlacementAndWorkstations,
  renderRacksAndPowerUnits,
} from './render/renderInfrastructure';
import { renderActorsAndOverlay } from './render/renderActorsAndOverlay';

export type PcGridNode = ReturnType<typeof getPcNodesForFloor>[number];
export type IncompleteDeskNode = ReturnType<typeof getIncompleteDesksForFloor>[number];

export type OutletAnimType = 'cortar' | 'jalar' | 'instalar';

export interface ActiveOutletAnim {
  type: OutletAnimType;
  slotId: string;
  startTime: number;
  durationMs: number;
  extraPayload?: Record<string, unknown>;
}

export interface WorldAssets {
  playerSheet: HTMLImageElement | null;
  pcSprite: HTMLImageElement | null;
  rackSprite: HTMLImageElement | null;
  rackEmptySprite: HTMLImageElement | null;
  wallImgs: Record<string, HTMLImageElement>;
  animImgs: Record<OutletAnimType, HTMLImageElement> | null;
}

export interface DeliveryTruckAnim {
  orderId: string;
  dockSlot: number;
  startTime: number;
  durationMs: number;
}

export interface RenderWorldParams {
  ctx: CanvasRenderingContext2D;
  canvasWidth: number;
  canvasHeight: number;
  camera: CameraTransform;
  player: { x: number; y: number; dir: Direction; walkPhase: number };
  currentTarget: InteractTarget | null;
  elevatorDoorState: 'closed' | 'opening' | 'open';
  activeAnim: ActiveOutletAnim | null;
  idleMs?: number;
  truckAnim?: DeliveryTruckAnim | null;
  state: WorldInteractionState;
  assets: WorldAssets;
}

export function renderWorldCanvas({
  ctx,
  canvasWidth,
  canvasHeight,
  camera,
  player,
  currentTarget,
  elevatorDoorState,
  activeAnim,
  idleMs,
  truckAnim,
  state,
  assets,
}: RenderWorldParams): void {
  const curFloor: FloorId = state.activeFloor;
  const faceplatesList = Object.values(state.faceplates || {}).filter(
    (fp) => !fp.floor || fp.floor === curFloor
  );
  const dynamicPcs = getPcNodesForFloor(state.devices, state.desks, curFloor);
  const incompleteDesks = getIncompleteDesksForFloor(state.desks, curFloor);

  ctx.fillStyle = '#0d100f';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.scale(camera.camScale, camera.camScale);
  ctx.translate(-camera.camX, -camera.camY);

  renderTilesAndRooms(ctx, curFloor, elevatorDoorState, assets, state.storeOrders, truckAnim, state);
  renderFaceplates(ctx, faceplatesList, player, state, assets);
  renderElectricalConduits(ctx, curFloor, dynamicPcs, currentTarget, state);
  renderPlacementAndWorkstations(ctx, curFloor, player, dynamicPcs, incompleteDesks, state, assets);
  renderRacksAndPowerUnits(ctx, curFloor, state, assets);
  renderActorsAndOverlay(
    ctx,
    curFloor,
    player,
    dynamicPcs,
    incompleteDesks,
    currentTarget,
    activeAnim,
    state,
    assets,
    idleMs
  );
  renderXrayNetworkLayer(ctx, curFloor, faceplatesList, dynamicPcs, currentTarget, state);

  ctx.restore();
}
