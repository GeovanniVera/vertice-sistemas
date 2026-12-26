import { useCallback, useRef, useState } from 'react';
import { OutletAnimType, PendingOutletAnim } from '../features/world/GameWorldCanvas';
import { DeviceState, PendingCable, PendingUsb, WorkstationDesk } from '../types/simulation';

export function useUiModals(
  sendAction: (action: string, payload: Record<string, unknown>) => void,
  clearTerminalSession: () => void
) {
  const [osModalDeviceId, setOsModalDeviceId] = useState<string | null>(null);
  const [workstationDeskId, setWorkstationDeskId] = useState<string | null>(null);
  const [inspectedDeviceId, setInspectedDeviceId] = useState<string | null>(null);
  const [rackModalOpen, setRackModalOpen] = useState(false);
  const [rackModalFloor, setRackModalFloor] = useState<'B1' | 'P1' | 'P2' | 'P3'>('B1');
  const [rackModalRackId, setRackModalRackId] = useState<string>('RACK-B1');
  const [faceplateModalId, setFaceplateModalId] = useState<string | null>(null);
  const [emptyWallTarget, setEmptyWallTarget] = useState<{ tx: number; ty: number; floor: string } | null>(null);
  const [pendingCable, setPendingCable] = useState<PendingCable | null>(null);
  const [pendingUsb, setPendingUsb] = useState<PendingUsb | null>(null);
  const [pendingOutletAnim, setPendingOutletAnim] = useState<PendingOutletAnim | null>(null);

  const animSeqRef = useRef(0);

  const handleSelectUsb = useCallback((u: PendingUsb | null) => setPendingUsb(u), []);
  const handleClearUsb = useCallback(() => setPendingUsb(null), []);
  const handleStartCable = useCallback((c: PendingCable) => setPendingCable(c), []);
  const handleClearCable = useCallback(() => setPendingCable(null), []);

  const handleCancelCable = useCallback(() => {
    if (pendingCable?.mode === 'connecting') {
      sendAction('RETURN_PENDING_CABLE_TO_BAG', {
        faceplateId: pendingCable.faceplateId || '',
        portId: pendingCable.portId || '',
        deviceId: pendingCable.deviceId || '',
      });
    }
    setPendingCable(null);
  }, [pendingCable, sendAction]);

  const playStepAnim = useCallback(
    (fpId: string, type: OutletAnimType, extraPayload?: Record<string, unknown>) => {
      animSeqRef.current += 1;
      setPendingOutletAnim({ slotId: fpId, type, seq: animSeqRef.current, extraPayload });
    },
    []
  );

  const completeOutletAnim = useCallback(
    (faceplateId: string, type: OutletAnimType, extraPayload?: Record<string, unknown>) => {
      setPendingOutletAnim(null);
      if (extraPayload?.skipAdvance) return;
      if (extraPayload?.isNewWall) {
        sendAction('CREATE_FACEPLATE', {
          tx: extraPayload.tx,
          ty: extraPayload.ty,
          floor: extraPayload.floor,
          role: extraPayload.floor === 'B1' ? 'rack' : 'department',
          status: 'CUT_OPEN',
        });
        return;
      }
      sendAction('ADVANCE_FACEPLATE_STEP', {
        faceplateId,
        ...(type === 'instalar' ? { targetStatus: 'INSTALLED' } : {}),
        ...(extraPayload || {}),
      });
    },
    [sendAction]
  );

  const openDeviceTarget = useCallback(
    (
      devId: string,
      devices: Record<string, DeviceState>,
      desks: Record<string, WorkstationDesk> | undefined
    ) => {
      const d = devices[devId];
      clearTerminalSession();
      const desk = Object.values(desks || {}).find((dk) => dk.deviceId === devId);
      if (desk) {
        setWorkstationDeskId(desk.deskId);
      } else if (d && d.type === 'pc') {
        setWorkstationDeskId(`VIRTUAL-${devId}`);
      } else if (d && d.osMode === 'firmware') {
        setInspectedDeviceId(devId);
      } else {
        setOsModalDeviceId(devId);
      }
    },
    [clearTerminalSession]
  );

  const openWorkstation = useCallback(
    (deskId: string) => {
      clearTerminalSession();
      setWorkstationDeskId(deskId);
    },
    [clearTerminalSession]
  );

  const openRack = useCallback((floor: 'B1' | 'P1' | 'P2' | 'P3', rackId: string) => {
    setRackModalFloor(floor);
    setRackModalRackId(rackId);
    setRackModalOpen(true);
  }, []);

  const openFaceplate = useCallback((fpId: string) => {
    setEmptyWallTarget(null);
    setFaceplateModalId(fpId);
  }, []);

  const hotkeysDisabled =
    rackModalOpen ||
    Boolean(osModalDeviceId) ||
    Boolean(workstationDeskId) ||
    Boolean(inspectedDeviceId) ||
    Boolean(faceplateModalId) ||
    Boolean(emptyWallTarget);

  return {
    osModalDeviceId,
    setOsModalDeviceId,
    workstationDeskId,
    setWorkstationDeskId,
    inspectedDeviceId,
    setInspectedDeviceId,
    rackModalOpen,
    setRackModalOpen,
    rackModalFloor,
    rackModalRackId,
    faceplateModalId,
    setFaceplateModalId,
    emptyWallTarget,
    setEmptyWallTarget,
    pendingCable,
    pendingUsb,
    pendingOutletAnim,
    hotkeysDisabled,
    handleSelectUsb,
    handleClearUsb,
    handleStartCable,
    handleClearCable,
    handleCancelCable,
    playStepAnim,
    completeOutletAnim,
    openDeviceTarget,
    openWorkstation,
    openRack,
    openFaceplate,
  };
}
