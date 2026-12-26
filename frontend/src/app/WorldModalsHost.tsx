import React, { useMemo } from 'react';
import { DeviceInspectorModal } from '../features/infrastructure/DeviceInspectorModal';
import { FaceplateModal } from '../features/infrastructure/FaceplateModal';
import { RackWorkspace } from '../features/infrastructure/RackWorkspace';
import { countPlayerAssets, isPatchCableTrace } from '../features/inventory/inventorySelectors';
import { DesktopOsModal, NavResult } from '../features/os/DesktopOsModal';
import { WorkstationModal } from '../features/os/WorkstationModal';
import { OutletAnimType } from '../features/world/GameWorldCanvas';
import { hasKitPrivilege } from '../features/world/kitPrivileges';
import {
  CatalogItem,
  Faceplate,
  LockInfo,
  PendingCable,
  PendingUsb,
  WorkstationDesk,
  WorldState,
} from '../types/simulation';

interface WorldModalsHostProps {
  playerId: string;
  worldState: WorldState;
  locks: Record<string, LockInfo>;
  catalog: CatalogItem[];
  navResult: NavResult | null;
  loginStatus: { ok: boolean; message: string; seq: number } | null;
  lastTermOutput: { deviceId: string; output: string; seq: number } | null;
  workstationDeskId: string | null;
  osModalDeviceId: string | null;
  inspectedDeviceId: string | null;
  rackModalOpen: boolean;
  rackModalFloor: 'B1' | 'P1' | 'P2' | 'P3';
  rackModalRackId: string;
  faceplateModalId: string | null;
  emptyWallTarget: { tx: number; ty: number; floor: string } | null;
  pendingCable: PendingCable | null;
  pendingUsb: PendingUsb | null;
  onStartCable: (cable: PendingCable) => void;
  onClearCable: () => void;
  onSelectUsb: (usb: PendingUsb | null) => void;
  onClearUsb: () => void;
  onNavigate: (sourceDeviceId: string, url: string) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onExecuteCommand: (deviceId: string, command: string) => void;
  onPlayStepAnim: (fpId: string, type: OutletAnimType, extraPayload?: Record<string, unknown>) => void;
  onCloseWorkstation: () => void;
  onCloseOsModal: () => void;
  onCloseInspector: () => void;
  onCloseRack: () => void;
  onCloseFaceplate: () => void;
  onOpenInspectorFromWorkstation: (devId: string) => void;
  onOpenInspectorFromOs: (devId: string) => void;
  onOpenInspectorFromRack: (devId: string) => void;
  onSelectDeviceFromRack: (devId: string) => void;
}

export const WorldModalsHost: React.FC<WorldModalsHostProps> = React.memo(({
  playerId,
  worldState,
  locks,
  catalog,
  navResult,
  loginStatus,
  lastTermOutput,
  workstationDeskId,
  osModalDeviceId,
  inspectedDeviceId,
  rackModalOpen,
  rackModalFloor,
  rackModalRackId,
  faceplateModalId,
  emptyWallTarget,
  pendingCable,
  pendingUsb,
  onStartCable,
  onClearCable,
  onSelectUsb,
  onClearUsb,
  onNavigate,
  onAction,
  onExecuteCommand,
  onPlayStepAnim,
  onCloseWorkstation,
  onCloseOsModal,
  onCloseInspector,
  onCloseRack,
  onCloseFaceplate,
  onOpenInspectorFromWorkstation,
  onOpenInspectorFromOs,
  onOpenInspectorFromRack,
  onSelectDeviceFromRack,
}) => {
  const myInv = worldState.playerInventories?.[playerId];
  const sparePatchCables = useMemo(
    () => countPlayerAssets(myInv, worldState.assetTraces, isPatchCableTrace),
    [myInv, worldState.assetTraces]
  );

  const disconnectOnlyFaceplate =
    hasKitPrivilege(myInv, 'CABLE_DISCONNECT') && !hasKitPrivilege(myInv, 'CABLE_CONNECT');

  const resolvedDesk = useMemo(() => {
    if (!workstationDeskId) return null;
    if (worldState.desks?.[workstationDeskId]) return worldState.desks[workstationDeskId];
    if (!workstationDeskId.startsWith('VIRTUAL-')) return null;
    const devId = workstationDeskId.slice('VIRTUAL-'.length);
    const dev = worldState.devices[devId];
    if (!dev) return null;
    return {
      deskId: workstationDeskId,
      floor: dev.floor,
      department: dev.department,
      tx: dev.tx ?? 0,
      ty: dev.ty ?? 0,
      deviceId: devId,
      hasMonitor: true,
      hasPeripherals: true,
      monitorAcConnected: true,
      keyboardUsbPort: 'rear1',
      mouseUsbPort: 'rear2',
    } as WorkstationDesk;
  }, [workstationDeskId, worldState.desks, worldState.devices]);

  const resolvedFaceplate: Faceplate | null = useMemo(() => {
    if (faceplateModalId && worldState.faceplates?.[faceplateModalId]) {
      return worldState.faceplates[faceplateModalId];
    }
    if (!emptyWallTarget) return null;
    return {
      faceplateId: `EMPTY_WALL_${emptyWallTarget.tx}_${emptyWallTarget.ty}`,
      label: `Pared (${emptyWallTarget.tx},${emptyWallTarget.ty})`,
      role: emptyWallTarget.floor === 'B1' ? 'rack' : 'department',
      floor: emptyWallTarget.floor,
      tx: emptyWallTarget.tx,
      ty: emptyWallTarget.ty,
      status: 'EMPTY_WALL',
      serial: null,
      ports: {},
    };
  }, [faceplateModalId, worldState.faceplates, emptyWallTarget]);

  return (
    <>
      {resolvedDesk && workstationDeskId && (
        <WorkstationModal
          key={workstationDeskId}
          playerId={playerId}
          desk={resolvedDesk}
          worldState={worldState}
          catalog={catalog}
          navResult={navResult}
          loginStatus={loginStatus}
          pendingCable={pendingCable}
          pendingUsb={pendingUsb}
          sparePatchCables={sparePatchCables}
          lastTermOutput={lastTermOutput}
          onStartCable={onStartCable}
          onClearCable={onClearCable}
          onSelectUsb={onSelectUsb}
          onClearUsb={onClearUsb}
          onNavigate={onNavigate}
          onAction={onAction}
          onExecuteCommand={onExecuteCommand}
          onOpenHardwareBios={onOpenInspectorFromWorkstation}
          onClose={onCloseWorkstation}
        />
      )}

      {osModalDeviceId && worldState.devices[osModalDeviceId] && (
        <DesktopOsModal
          key={osModalDeviceId}
          device={worldState.devices[osModalDeviceId]}
          worldState={worldState}
          catalog={catalog}
          navResult={navResult}
          loginStatus={loginStatus}
          pendingCable={pendingCable}
          pendingUsb={pendingUsb}
          sparePatchCables={sparePatchCables}
          onStartCable={onStartCable}
          onClearCable={onClearCable}
          onSelectUsb={onSelectUsb}
          onClearUsb={onClearUsb}
          onNavigate={onNavigate}
          onAction={onAction}
          onExecuteCommand={onExecuteCommand}
          lastTermOutput={lastTermOutput}
          onOpenHardwareBios={() => onOpenInspectorFromOs(osModalDeviceId)}
          onClose={onCloseOsModal}
        />
      )}

      {inspectedDeviceId && worldState.devices[inspectedDeviceId] && (
        <DeviceInspectorModal
          key={inspectedDeviceId}
          device={worldState.devices[inspectedDeviceId]}
          lockedByOther={Boolean(
            locks[inspectedDeviceId] && locks[inspectedDeviceId].playerId !== playerId
          )}
          onClose={onCloseInspector}
          onAction={onAction}
        />
      )}

      {rackModalOpen && (
        <RackWorkspace
          activeFloor={rackModalFloor}
          rackId={rackModalRackId}
          currentPlayerId={playerId}
          racks={worldState.racks || {}}
          devices={worldState.devices}
          faceplates={worldState.faceplates || {}}
          upsUnits={worldState.upsUnits || {}}
          pduUnits={worldState.pduUnits || {}}
          breakerBoxes={worldState.breakerBoxes || {}}
          worldState={worldState}
          catalog={catalog}
          navResult={navResult}
          loginStatus={loginStatus}
          lastTermOutput={lastTermOutput}
          onNavigate={onNavigate}
          onExecuteCommand={onExecuteCommand}
          handsDeviceId={myInv?.handsDeviceId || null}
          pendingCable={pendingCable}
          onStartCable={onStartCable}
          onClearCable={onClearCable}
          pendingUsb={pendingUsb}
          onSelectUsb={onSelectUsb}
          onClearUsb={onClearUsb}
          onAction={onAction}
          onClose={onCloseRack}
          onInspectHardware={onOpenInspectorFromRack}
          onSelectDevice={onSelectDeviceFromRack}
        />
      )}

      {resolvedFaceplate && (
        <FaceplateModal
          faceplate={resolvedFaceplate}
          faceplates={worldState.faceplates || {}}
          devices={worldState.devices}
          pendingCable={pendingCable}
          disconnectOnly={disconnectOnlyFaceplate}
          sparePatchCables={sparePatchCables}
          onStartCable={onStartCable}
          onClearCable={onClearCable}
          onPlayStepAnim={onPlayStepAnim}
          onAction={onAction}
          onClose={onCloseFaceplate}
        />
      )}
    </>
  );
});
