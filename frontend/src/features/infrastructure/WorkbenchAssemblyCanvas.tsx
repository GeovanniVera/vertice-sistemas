import React, { useEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { AssetTrace, DeviceState, HardwareComponent, WorkbenchState } from '../../types/simulation';

interface WorkbenchAssemblyCanvasProps {
  device: DeviceState | null;
  workbench: WorkbenchState;
  assetTraces: Record<string, AssetTrace>;
  hoveredTraySlot: string | null;
  carryDevice: DeviceState | null;
  selectedPart?: { source: 'TRAY' | 'BAG' | 'CART' | 'HANDS'; serial: string; slot: string; name: string } | null;
  selectedMountedSlot?: string | null;
  selectedChassis?: boolean;
  hasSelectedDevice?: boolean;
  onSelectMountedPart?: (slot: string, serial: string, name: string) => void;
  onInstallSelectedPart?: (targetSlot: string) => void;
  onSelectChassis?: () => void;
  onMountSelectedChassis?: () => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

const FanRotor: React.FC<{ cx: number; cy: number; r: number; spinning: boolean }> = ({
  cx,
  cy,
  r,
  spinning,
}) => (
  <g>
    <circle cx={cx} cy={cy} r={r} fill="#0b1018" stroke="#334155" strokeWidth={2.5} />
    <g
      style={
        spinning
          ? {
              transformOrigin: `${cx}px ${cy}px`,
              animation: 'spin 0.45s linear infinite',
            }
          : undefined
      }
    >
      {[0, 51, 102, 153, 204, 255, 306].map((deg) => (
        <path
          key={deg}
          d={`M${cx} ${cy} q${r * 0.7} ${-r * 0.3} ${r * 0.76} ${r * 0.34} q${-r * 0.4} ${r * 0.14} ${-r * 0.76} ${-r * 0.34}z`}
          fill="#475569"
          transform={`rotate(${deg} ${cx} ${cy})`}
        />
      ))}
    </g>
    <circle cx={cx} cy={cy} r={r * 0.25} fill="#1e293b" stroke="#38bdf8" strokeWidth={1.5} />
  </g>
);

export const WorkbenchAssemblyCanvas: React.FC<WorkbenchAssemblyCanvasProps> = ({
  device,
  workbench,
  assetTraces,
  hoveredTraySlot,
  carryDevice,
  selectedPart = null,
  selectedMountedSlot = null,
  selectedChassis = false,
  hasSelectedDevice = false,
  onSelectMountedPart,
  onInstallSelectedPart,
  onSelectChassis,
  onMountSelectedChassis,
  onAction,
}) => {
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [animTick, setAnimTick] = useState(0);
  const [pendingCable, setPendingCable] = useState<{ cableId: 'atx24' | 'sata' | 'pwrDisk' | 'sata2' | 'pwrDisk2'; endIdx: 0 | 1 } | null>(null);
  const [hoverInfo, setHoverInfo] = useState<string>('');

  useEffect(() => {
    if (!device?.powered) return;
    const id = window.setInterval(() => setAnimTick((t) => (t + 1) % 4), 120);
    return () => window.clearInterval(id);
  }, [device?.powered]);

  const spriteImg = (href: string, x: number, y: number, w: number, h: number) => (
    <image
      href={href}
      x={x}
      y={y}
      width={w}
      height={h}
      preserveAspectRatio="none"
      style={{ imageRendering: 'pixelated' }}
    />
  );

  const spriteSheet = (id: string, href: string, x: number, y: number, w: number, h: number, frames: number, active: boolean) => {
    const f = active ? animTick % frames : 0;
    return (
      <g>
        <defs>
          <clipPath id={`clip-${id}`}>
            <rect x={x} y={y} width={w} height={h} />
          </clipPath>
        </defs>
        <g clipPath={`url(#clip-${id})`}>
          <image
            href={href}
            x={x - f * w}
            y={y}
            width={w * frames}
            height={h}
            preserveAspectRatio="none"
            style={{ imageRendering: 'pixelated' }}
          />
        </g>
      </g>
    );
  };

  const comps = device?.components || {};
  const devTypeStr = device ? String(device.type) : 'pc';
  const isRackHost = devTypeStr === 'server' || devTypeStr === 'nas';
  const hasMobo = Boolean(comps.motherboard && comps.motherboard.health > 0);
  const hasCpu = hasMobo && Boolean(comps.cpu && comps.cpu.health > 0);
  const hasFan = hasCpu && Boolean(comps.coolingFan && comps.coolingFan.health > 0);

  const traySerialForSlot = (slot: string): string | undefined => {
    const base = slot.startsWith('ram') ? 'ram' : slot === 'psuA' || slot === 'psuB' ? 'psu' : slot === 'disk2' ? 'disk' : slot;
    return workbench.partsTraySerials.find((s) => {
      const sl = assetTraces[s]?.slot;
      return sl === slot || sl === base || (slot === 'psuB' && sl === 'psuB');
    });
  };

  const MOBO_CHILD_SLOTS = new Set([
    'cpu', 'coolingFan', 'ram', 'ram1', 'ram2', 'ram3', 'ram4',
    'gpu', 'nic', 'wifi', 'ssd_nvme', 'cmosBattery',
  ]);

  const hasChildComp = (slotKey: string) =>
    Object.values(comps).some((c) => {
      if (!c || c.slot === slotKey) return false;
      if (slotKey === 'motherboard') return MOBO_CHILD_SLOTS.has(c.slot);
      return c.parentSlot === slotKey;
    });

  const resolveSlotComp = (slot: string, fallback?: string): { key: string; comp?: HardwareComponent } => {
    if (comps[slot]) return { key: slot, comp: comps[slot] };
    if (fallback && comps[fallback]) return { key: fallback, comp: comps[fallback] };
    return { key: slot, comp: undefined };
  };

  const slotMatches = (partSlot: string, targetSlot: string) => {
    if (partSlot === targetSlot) return true;
    if (partSlot === 'ram' && targetSlot.startsWith('ram')) return true;
    if (partSlot === 'disk' && (targetSlot === 'disk' || targetSlot === 'disk2')) return true;
    if (partSlot === 'psu' && (targetSlot === 'psu' || targetSlot === 'psuA' || targetSlot === 'psuB')) return true;
    return false;
  };

  const handleSlotClick = (slot: string, parent: string | null, fallback?: string) => {
    if (!device) return;
    const { key, comp } = resolveSlotComp(slot, fallback);
    if (comp) {
      if (device.powered) {
        setHoverInfo('Apaga el equipo antes de desmontar componentes.');
        return;
      }
      if (hasChildComp(key)) {
        setHoverInfo(`Desmonta primero los componentes conectados sobre ${key}.`);
        return;
      }
      if (onSelectMountedPart) {
        onSelectMountedPart(key, comp.serial || '', (comp.serial && assetTraces[comp.serial]?.name) || key);
      } else {
        onAction('REMOVE_WORKBENCH_PART', { slot: key });
      }
      return;
    }
    if (parent && !(comps[parent] && comps[parent].health > 0)) {
      setHoverInfo(`Requiere instalar primero: ${parent === 'motherboard' ? 'Placa Base ATX' : 'Procesador CPU'}.`);
      return;
    }
    if (selectedPart) {
      if (!slotMatches(selectedPart.slot, slot)) {
        setHoverInfo(`La pieza seleccionada (${selectedPart.name}) no encaja en ${slot}.`);
        return;
      }
      onInstallSelectedPart?.(slot);
      return;
    }
    const serial = traySerialForSlot(slot);
    if (!serial) {
      setHoverInfo(`Selecciona una pieza compatible (${slot}) en Bandeja, Mochila o Carrito.`);
      return;
    }
    onAction('INSTALL_WORKBENCH_PART', { serial, targetSlot: slot });
  };

  const isHighlighted = (slot: string) => {
    if (selectedMountedSlot && selectedMountedSlot === slot) return true;
    if (selectedPart && slotMatches(selectedPart.slot, slot)) return true;
    if (!hoveredTraySlot) return false;
    return slotMatches(hoveredTraySlot, slot);
  };

  const INTERNAL_CABLES: {
    id: 'atx24' | 'sata' | 'pwrDisk' | 'sata2' | 'pwrDisk2';
    name: string;
    color: string;
    needs: [string, string];
    ends: [{ side: 'front' | 'back'; x: number; y: number; label: string }, { side: 'front' | 'back'; x: number; y: number; label: string }];
  }[] = [
    {
      id: 'atx24',
      name: 'ATX 24-Pin',
      color: '#eab308',
      needs: ['psu', 'motherboard'],
      ends: [
        { side: 'front', x: 645, y: 204, label: 'Salida ATX 24P (Fuente)' },
        { side: 'front', x: 558, y: 174, label: 'Entrada ATX 24P (Placa Base)' },
      ],
    },
    {
      id: 'sata',
      name: 'SATA 1 (Datos)',
      color: '#ef4444',
      needs: ['motherboard', 'disk'],
      ends: [
        { side: 'front', x: 576, y: 392, label: 'Puerto SATA 1 (Placa Base)' },
        { side: 'back', x: 216, y: 424, label: 'Datos SATA (Disco 1)' },
      ],
    },
    {
      id: 'pwrDisk',
      name: 'Energía Disco 1',
      color: '#f97316',
      needs: ['psu', 'disk'],
      ends: [
        { side: 'front', x: 738, y: 204, label: 'Energía SATA 1 (Fuente)' },
        { side: 'back', x: 312, y: 424, label: 'Alimentación (Disco 1)' },
      ],
    },
    {
      id: 'sata2',
      name: 'SATA 2 (Datos)',
      color: '#f43f5e',
      needs: ['motherboard', 'disk2'],
      ends: [
        { side: 'front', x: 576, y: 426, label: 'Puerto SATA 2 (Placa Base)' },
        { side: 'back', x: 460, y: 424, label: 'Datos SATA (Disco 2)' },
      ],
    },
    {
      id: 'pwrDisk2',
      name: 'Energía Disco 2',
      color: '#fb923c',
      needs: ['psu', 'disk2'],
      ends: [
        { side: 'front', x: 738, y: 234, label: 'Energía SATA 2 (Fuente)' },
        { side: 'back', x: 556, y: 424, label: 'Alimentación (Disco 2)' },
      ],
    },
  ];

  const connectedCables = device?.internalCables || [];

  const handleInternalPortClick = (cableId: 'atx24' | 'sata' | 'pwrDisk' | 'sata2' | 'pwrDisk2', endIdx: 0 | 1, label: string) => {
    if (!device) return;
    if (device.powered) {
      setHoverInfo('Apaga el equipo antes de tocar los cables internos.');
      return;
    }
    if (connectedCables.includes(cableId)) {
      onAction('TOGGLE_INTERNAL_CABLE', { cableId });
      setPendingCable(null);
      return;
    }
    if (pendingCable?.cableId === cableId && pendingCable.endIdx !== endIdx) {
      onAction('TOGGLE_INTERNAL_CABLE', { cableId });
      setPendingCable(null);
      setHoverInfo(`Conectado: ${cableId}`);
    } else if (pendingCable?.cableId === cableId) {
      setPendingCable(null);
      setHoverInfo('Conexión de cable cancelada.');
    } else {
      setPendingCable({ cableId, endIdx });
      const other = INTERNAL_CABLES.find((c) => c.id === cableId)?.ends[1 - endIdx];
      setHoverInfo(`${label} seleccionado — haz clic en ${other?.label} (${other?.side === 'front' ? 'Lado Placa' : 'Lado Trasero'}).`);
    }
  };

  const renderInternalCablesAndPorts = () => {
    const passPoint = side === 'front' ? { x: 700, y: 340 } : { x: 100, y: 340 };
    const wire = (id: string, color: string, a: { x: number; y: number }, b: { x: number; y: number }) => {
      const d = `M${a.x} ${a.y} C${a.x} ${a.y + 70}, ${b.x} ${b.y + 70}, ${b.x} ${b.y}`;
      return (
        <g
          key={`wire-${id}`}
          style={{ cursor: 'pointer' }}
          onClick={(e) => {
            e.stopPropagation();
            if (!device?.powered) onAction('TOGGLE_INTERNAL_CABLE', { cableId: id });
          }}
          onMouseEnter={() => setHoverInfo(`Cable ${id} conectado — Clic para desconectar`)}
        >
          <path d={d} stroke="#05080d" strokeWidth={12} fill="none" strokeLinecap="round" />
          <path
            d={d}
            stroke={color}
            strokeWidth={5.5}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={id === 'atx24' ? '12 4' : undefined}
          />
        </g>
      );
    };

    const wires = INTERNAL_CABLES.filter((c) => connectedCables.includes(c.id)).map((c) => {
      const [a, b] = c.ends;
      if (a.side === b.side) {
        return a.side === side ? wire(c.id, c.color, a, b) : null;
      }
      const near = a.side === side ? a : b;
      return wire(c.id, c.color, near, passPoint);
    });

    const portNodes = INTERNAL_CABLES.flatMap((c) => {
      const hasBoth = c.needs.every((n) => (n === 'psu' ? Boolean(comps.psu || comps.psuA || comps.psuB) : Boolean(comps[n])));
      if (!hasBoth) return [];
      return c.ends
        .map((end, idx) => ({ c, end, idx: idx as 0 | 1 }))
        .filter(({ end }) => end.side === side)
        .map(({ c: cab, end, idx }) => {
          const isOn = connectedCables.includes(cab.id);
          const isPend = pendingCable?.cableId === cab.id && pendingCable.endIdx === idx;
          return (
            <g
              key={`port-${cab.id}-${idx}`}
              style={{ cursor: 'pointer' }}
              onClick={(e) => {
                e.stopPropagation();
                handleInternalPortClick(cab.id, idx, end.label);
              }}
              onMouseEnter={() => setHoverInfo(`${end.label} — Clic para ${isOn ? 'desconectar' : 'conectar'}`)}
            >
              <rect
                x={end.x - 13}
                y={end.y - 9}
                width={26}
                height={18}
                rx={3}
                fill={isPend ? '#0ea5e9' : '#0b1018'}
                stroke={isOn ? '#4ade80' : cab.color}
                strokeWidth={isPend ? 3 : 2.2}
              />
              <circle cx={end.x} cy={end.y} r={3.5} fill={isOn ? '#4ade80' : cab.color} />
            </g>
          );
        });
    });

    return (
      <>
        {wires}
        {portNodes}
      </>
    );
  };

  const hasSsdNvme = Boolean(comps.ssd_nvme && comps.ssd_nvme.health > 0);
  const hasDisk1 = Boolean(comps.disk && comps.disk.health > 0);
  const hasDisk2 = Boolean(comps.disk2 && comps.disk2.health > 0);
  const hasAnyStorage = hasSsdNvme || hasDisk1 || hasDisk2;
  const disk1Connected = !hasDisk1 || (connectedCables.includes('sata') && connectedCables.includes('pwrDisk'));
  const disk2Connected = !hasDisk2 || (connectedCables.includes('sata2') && connectedCables.includes('pwrDisk2'));
  const hasConnectedStorage = hasAnyStorage && disk1Connected && disk2Connected;

  const assemblyChecks = [
    Boolean(device),
    hasMobo,
    Boolean(comps.psu || comps.psuA),
    hasMobo && Boolean(comps.psu || comps.psuA) && connectedCables.includes('atx24'),
    hasCpu,
    hasFan,
    Boolean(comps.ram || comps.ram1 || comps.ram2 || comps.ram3 || comps.ram4),
    Boolean(comps.cmosBattery && comps.cmosBattery.health > 0),
    Boolean(comps.nic && comps.nic.health > 0),
    Boolean(comps.gpu && comps.gpu.health > 0),
    hasAnyStorage,
    hasConnectedStorage,
  ];
  const assemblyDone = device ? assemblyChecks.filter(Boolean).length : 0;
  const assemblyPct = Math.round((assemblyDone / assemblyChecks.length) * 100);
  const assemblyColor =
    assemblyPct === 100
      ? '#4ade80'
      : assemblyPct >= 81
        ? '#facc15'
        : assemblyPct >= 31
          ? '#f97316'
          : '#ef4444';
  const assemblyGradient =
    assemblyPct === 100
      ? 'linear-gradient(90deg, #16a34a, #4ade80)'
      : assemblyPct >= 81
        ? 'linear-gradient(90deg, #ca8a04, #facc15)'
        : assemblyPct >= 31
          ? 'linear-gradient(90deg, #c2410c, #f97316)'
          : 'linear-gradient(90deg, #b91c1c, #ef4444)';

  const renderSocketFrame = (
    slot: string,
    parent: string | null,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    installedNode: React.ReactNode,
    emptyNode: React.ReactNode,
    fallback?: string
  ) => {
    const { comp } = resolveSlotComp(slot, fallback);
    const parentOk = !parent || Boolean(comps[parent] && comps[parent].health > 0);
    const ready = parentOk && !comp && Boolean(traySerialForSlot(slot));
    const hi = isHighlighted(slot);
    return (
      <g
        key={slot}
        style={{ cursor: parentOk ? 'pointer' : 'not-allowed', opacity: parentOk ? 1 : 0.45 }}
        onClick={(e) => {
          e.stopPropagation();
          handleSlotClick(slot, parent, fallback);
        }}
        onMouseEnter={() => {
          if (comp) {
            setHoverInfo(`${comp.modelName} (${comp.watts || 0}W) — Clic para retirar a bandeja`);
          } else if (!parentOk) {
            setHoverInfo(`${label}: bloqueado (requiere ${parent})`);
          } else if (ready) {
            setHoverInfo(`${label}: listo en bandeja — Clic para instalar`);
          } else {
            setHoverInfo(`${label}: vacío`);
          }
        }}
      >
        {comp ? installedNode : emptyNode}
        {(ready || hi) && !comp && (
          <rect
            x={x - 3}
            y={y - 3}
            width={w + 6}
            height={h + 6}
            rx={6}
            fill="none"
            stroke={hi ? '#38bdf8' : '#4ade80'}
            strokeWidth={2.2}
            strokeDasharray="6 3"
          />
        )}
      </g>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      {/* Assembly Readiness Progress Bar */}
      <div
        className="mm-mono"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '6px 10px',
          borderRadius: 8,
          background: '#11161d',
          border: `1px solid ${assemblyColor}55`,
        }}
      >
        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: assemblyColor, whiteSpace: 'nowrap' }}>
          {assemblyPct}%
        </span>
        <div style={{ flex: 1, height: 8, borderRadius: 999, background: '#1e293b', overflow: 'hidden' }}>
          <div
            style={{
              width: `${assemblyPct}%`,
              height: '100%',
              background: assemblyGradient,
              transition: 'width 0.25s ease, background 0.25s ease',
            }}
          />
        </div>
        <span style={{ fontSize: '0.7rem', color: assemblyColor, whiteSpace: 'nowrap' }}>
          {assemblyPct === 100
            ? 'Listo para estación de trabajo'
            : device
              ? `Ensamblado (${assemblyDone}/${assemblyChecks.length})`
              : 'Mesa vacía'}
        </span>
      </div>

      {/* Wooden Workbench Surface */}
      <div
        style={{
          flex: 1,
          minHeight: 360,
          borderRadius: 10,
          padding: 16,
          backgroundImage: 'url(/sprites/hardware/mesa_madera.png)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          boxShadow: 'inset 0 0 48px rgba(0, 0, 0, 0.55)',
          border: '2px solid #5c3a21',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
        }}
      >
        {device && (
          <button
            type="button"
            className="btn-secondary"
            title="Voltear equipo"
            aria-label="Voltear equipo"
            onClick={() => setSide((s) => (s === 'front' ? 'back' : 'front'))}
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              zIndex: 10,
              width: 34,
              height: 34,
              padding: 0,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 8,
              background: 'rgba(15, 23, 42, 0.85)',
              border: '1px solid #475569',
            }}
          >
            <RotateCw size={16} />
          </button>
        )}
        {!device ? (
          <div style={{ textAlign: 'center', maxWidth: 360 }}>
            <div
              className="mm-mono"
              style={{
                padding: '28px 22px',
                borderRadius: 12,
                border: `2px dashed ${hasSelectedDevice ? '#facc15' : '#38bdf8'}`,
                background: hasSelectedDevice ? 'rgba(250, 204, 21, 0.14)' : 'rgba(15, 23, 42, 0.72)',
                color: '#cbd5e1',
                fontSize: '0.82rem',
                cursor: hasSelectedDevice ? 'pointer' : 'default',
              }}
              onClick={() => {
                if (hasSelectedDevice) onMountSelectedChassis?.();
              }}
            >
              <div style={{ fontWeight: 700, color: hasSelectedDevice ? '#facc15' : '#38bdf8', marginBottom: 8 }}>
                {hasSelectedDevice ? 'CLIC AQUÍ PARA COLOCAR EL EQUIPO EN LA MESA' : 'NIVEL 0 · MESA VACÍA'}
              </div>
              <div style={{ color: '#94a3b8', fontSize: '0.75rem', marginBottom: 14 }}>
                {hasSelectedDevice
                  ? 'Colocar el gabinete/equipo seleccionado sobre la mesa de ensamblaje.'
                  : carryDevice
                    ? `Llevas ${carryDevice.deviceId} en manos listo para ensamblar.`
                    : 'Trae un Gabinete o Equipo desde Carrito o Manos para colocarlo aquí.'}
              </div>
              {carryDevice && !hasSelectedDevice && (
                <button
                  className="btn-primary mm-mono"
                  onClick={() => onAction('PLACE_ON_WORKBENCH', { deviceId: carryDevice.deviceId })}
                >
                  Colocar {carryDevice.deviceId} en la Mesa
                </button>
              )}
            </div>
          </div>
        ) : (
          <svg viewBox="0 0 800 620" style={{ width: '100%', maxHeight: '100%', filter: 'drop-shadow(0 12px 24px rgba(0,0,0,0.55))' }}>
            <defs>
              <linearGradient id="wbChassisGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#1e293b" />
                <stop offset="100%" stopColor="#0f172a" />
              </linearGradient>
              <linearGradient id="wbPcbGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0f3d2e" />
                <stop offset="100%" stopColor="#08281e" />
              </linearGradient>
            </defs>

            {/* Outer Chassis (Level 0) */}
            <g
              style={{ cursor: onSelectChassis ? 'pointer' : 'default' }}
              onClick={() => onSelectChassis?.()}
              onMouseEnter={() => setHoverInfo(`${device.deviceId} (Chasis) — Clic para seleccionar y mover a Carrito o Manos`)}
            >
              {spriteImg(
                side === 'front' ? '/sprites/hardware/case_pc_front.png' : '/sprites/hardware/case_pc_back.png',
                10,
                10,
                780,
                600
              )}
              {selectedChassis && (
                <rect
                  x={8}
                  y={8}
                  width={784}
                  height={604}
                  rx={12}
                  fill="none"
                  stroke="#facc15"
                  strokeWidth={3.5}
                  strokeDasharray="8 4"
                />
              )}
            </g>
            <text x="32" y="592" fontFamily="monospace" fontSize="11" fill="#94a3b8">
              {device.deviceId} · {side === 'front' ? 'INTERIOR FRONTAL' : 'BANDEJA TRASERA'}
            </text>

            {side === 'front' ? (
              <>
                {/* Level 1: PSU Bay(s) */}
                {isRackHost ? (
                  <>
                    {renderSocketFrame(
                      'psuA',
                      null,
                      616,
                      44,
                      150,
                      120,
                      'Fuente PSU-A (Hot-Swap)',
                      spriteSheet('psuA', '/sprites/hardware/psu_hotswap_sheet.png', 616, 44, 150, 120, 2, Boolean(device.powered && device.psuAOn)),
                      <g>
                        <rect x="616" y="44" width="150" height="120" rx="8" fill="#0c121b99" stroke="#475569" strokeDasharray="6 4" />
                        <text x="691" y="108" textAnchor="middle" fontFamily="monospace" fontSize="11" fill="#64748b">
                          PSU-A VACÍA
                        </text>
                      </g>,
                      'psu'
                    )}
                    {renderSocketFrame(
                      'psuB',
                      null,
                      616,
                      178,
                      150,
                      120,
                      'Fuente PSU-B (Hot-Swap)',
                      spriteSheet('psuB', '/sprites/hardware/psu_hotswap_sheet.png', 616, 178, 150, 120, 2, Boolean(device.powered && device.psuBOn)),
                      <g>
                        <rect x="616" y="178" width="150" height="120" rx="8" fill="#0c121b99" stroke="#475569" strokeDasharray="6 4" />
                        <text x="691" y="242" textAnchor="middle" fontFamily="monospace" fontSize="11" fill="#64748b">
                          PSU-B VACÍA
                        </text>
                      </g>
                    )}
                  </>
                ) : (
                  renderSocketFrame(
                    'psu',
                    null,
                    616,
                    48,
                    150,
                    148,
                    'Fuente PSU ATX',
                    spriteSheet('psu', '/sprites/hardware/psu_atx_sheet.png', 616, 48, 150, 148, 2, Boolean(device.powered)),
                    <g>
                      <rect x="616" y="48" width="150" height="148" rx="8" fill="#0c121b99" stroke="#475569" strokeDasharray="7 4" />
                      <text x="691" y="126" textAnchor="middle" fontFamily="monospace" fontSize="12" fill="#64748b">
                        Bahía PSU ATX
                      </text>
                    </g>
                  )
                )}

                {/* Level 1: Motherboard */}
                {!hasMobo ? (
                  renderSocketFrame(
                    'motherboard',
                    null,
                    42,
                    42,
                    552,
                    532,
                    'Placa Base ATX',
                    null,
                    <g>
                      <rect x="42" y="42" width="552" height="532" rx="10" fill="#0a1119aa" stroke="#4ade80" strokeDasharray="10 5" strokeWidth="2.5" />
                      <text x="318" y="305" textAnchor="middle" fontFamily="monospace" fontSize="15" fill="#4ade80">
                        NIVEL 1 · COLOCA LA PLACA BASE ATX AQUÍ
                      </text>
                    </g>
                  )
                ) : (
                  <g>
                    {/* Motherboard PCB */}
                    <g
                      style={{ cursor: hasChildComp('motherboard') ? 'not-allowed' : 'pointer' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSlotClick('motherboard', null);
                      }}
                      onMouseEnter={() =>
                        setHoverInfo(
                          hasChildComp('motherboard')
                            ? 'Placa Base ATX (35W) — Retira primero las piezas montadas en ella'
                            : 'Placa Base ATX (35W) — Clic para seleccionar y retirar'
                        )
                      }
                    >
                      {spriteImg('/sprites/hardware/mobo_atx.png', 42, 42, 552, 532)}
                      {selectedMountedSlot === 'motherboard' && (
                        <rect
                          x={40}
                          y={40}
                          width={556}
                          height={536}
                          rx={10}
                          fill="none"
                          stroke="#facc15"
                          strokeWidth={3.5}
                          strokeDasharray="8 4"
                        />
                      )}
                      {[
                        { cx: 60, cy: 60 },
                        { cx: 576, cy: 60 },
                        { cx: 60, cy: 556 },
                        { cx: 576, cy: 556 },
                      ].map((pt, idx) => {
                        const moboFree = !hasChildComp('motherboard');
                        const isSel = selectedMountedSlot === 'motherboard';
                        return (
                          <g
                            key={`mobo-screw-${idx}`}
                            style={{ cursor: moboFree ? 'pointer' : 'not-allowed' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (moboFree) handleSlotClick('motherboard', null);
                            }}
                          >
                            <circle
                              cx={pt.cx}
                              cy={pt.cy}
                              r={15}
                              fill={
                                isSel
                                  ? 'rgba(250, 204, 21, 0.35)'
                                  : moboFree
                                    ? 'rgba(56, 189, 248, 0.22)'
                                    : 'transparent'
                              }
                              stroke={isSel ? '#facc15' : moboFree ? '#38bdf8' : 'transparent'}
                              strokeWidth={2}
                            />
                          </g>
                        );
                      })}
                      <circle cx="556" cy="520" r="4.5" fill={device.powered ? '#22c55e' : '#334155'} />
                      <circle cx="556" cy="536" r="4.5" fill={hasCpu ? '#38bdf8' : '#ef4444'} />
                    </g>

                    {/* Level 2/3: CPU */}
                    {renderSocketFrame(
                      'cpu',
                      'motherboard',
                      198,
                      104,
                      132,
                      132,
                      'Procesador CPU',
                      spriteImg('/sprites/hardware/cpu_chip.png', 198, 104, 132, 132),
                      <rect x="198" y="104" width="132" height="132" rx="6" fill="transparent" stroke="#eab30888" strokeDasharray="5 3" />
                    )}

                    {/* Level 4: Cooling Fan over CPU (4 corner screw mounts) */}
                    {hasCpu &&
                      renderSocketFrame(
                        'coolingFan',
                        'cpu',
                        182,
                        88,
                        164,
                        164,
                        'Ventilador CPU (clic en las esquinas)',
                        spriteSheet('coolerFan', '/sprites/hardware/cooler_fan_sheet.png', 182, 88, 164, 164, 4, Boolean(device.powered)),
                        <g>
                          <circle cx="264" cy="170" r="78" fill="none" stroke="#38bdf8" strokeDasharray="6 4" strokeWidth="2" />
                          {[
                            { cx: 188, cy: 94 },
                            { cx: 340, cy: 94 },
                            { cx: 188, cy: 246 },
                            { cx: 340, cy: 246 },
                          ].map((pt, idx) => (
                            <g key={idx}>
                              <circle
                                cx={pt.cx}
                                cy={pt.cy}
                                r={13}
                                fill={selectedPart?.slot === 'coolingFan' ? 'rgba(250, 204, 21, 0.28)' : 'rgba(56, 189, 248, 0.22)'}
                                stroke={selectedPart?.slot === 'coolingFan' ? '#facc15' : '#38bdf8'}
                                strokeWidth={2}
                              />
                              <line x1={pt.cx - 4} y1={pt.cy} x2={pt.cx + 4} y2={pt.cy} stroke="#e2e8f0" strokeWidth={1.8} />
                              <line x1={pt.cx} y1={pt.cy - 4} x2={pt.cx} y2={pt.cy + 4} stroke="#e2e8f0" strokeWidth={1.8} />
                            </g>
                          ))}
                        </g>
                      )}

                    {/* Level 2/3: 4x RAM Slots */}
                    {[1, 2, 3, 4].map((n, i) => {
                      const x = 376 + i * 26;
                      const slot = `ram${n}`;
                      const fallback = n === 1 ? 'ram' : undefined;
                      return renderSocketFrame(
                        slot,
                        'motherboard',
                        x,
                        70,
                        24,
                        228,
                        `RAM Slot ${n}`,
                        spriteImg('/sprites/hardware/ram_ddr4.png', x, 70, 24, 228),
                        <rect x={x + 2} y="70" width="20" height="228" rx="2" fill="transparent" stroke={i % 2 ? '#38bdf855' : '#64748b55'} strokeDasharray="4 3" />,
                        fallback
                      );
                    })}

                    {/* M.2 NVMe */}
                    {renderSocketFrame(
                      'ssd_nvme',
                      'motherboard',
                      192,
                      300,
                      180,
                      24,
                      'SSD M.2 NVMe',
                      spriteImg('/sprites/hardware/ssd_nvme.png', 192, 300, 180, 24),
                      <rect x="192" y="300" width="180" height="24" rx="3" fill="transparent" stroke="#64748b88" strokeDasharray="5 3" />
                    )}

                    {/* GPU PCIe */}
                    {renderSocketFrame(
                      'gpu',
                      'motherboard',
                      112,
                      342,
                      370,
                      62,
                      'GPU PCIe',
                      spriteSheet('gpu', '/sprites/hardware/gpu_pcie_sheet.png', 112, 342, 370, 62, 2, Boolean(device.powered)),
                      <rect x="128" y="362" width="336" height="16" rx="2" fill="transparent" stroke="#94a3b888" strokeDasharray="5 3" />
                    )}

                    {/* NIC 1GbE */}
                    {renderSocketFrame(
                      'nic',
                      'motherboard',
                      122,
                      422,
                      196,
                      42,
                      'NIC 1GbE PCIe',
                      spriteImg('/sprites/hardware/nic_1gbe.png', 122, 422, 196, 42),
                      <rect x="130" y="436" width="130" height="14" rx="2" fill="transparent" stroke="#64748b88" strokeDasharray="4 3" />
                    )}

                    {/* Wi-Fi PCIe */}
                    {renderSocketFrame(
                      'wifi',
                      'motherboard',
                      122,
                      480,
                      196,
                      42,
                      'Wi-Fi PCIe AX',
                      spriteImg('/sprites/hardware/wifi_ax.png', 122, 480, 196, 42),
                      <rect x="130" y="494" width="130" height="14" rx="2" fill="transparent" stroke="#64748b88" strokeDasharray="4 3" />
                    )}

                    {/* CMOS Battery */}
                    {renderSocketFrame(
                      'cmosBattery',
                      'motherboard',
                      366,
                      436,
                      52,
                      52,
                      'Pila CMOS CR2032',
                      spriteImg('/sprites/hardware/cmos_cr2032.png', 366, 436, 52, 52),
                      <circle cx="392" cy="462" r="24" fill="transparent" stroke="#94a3b888" strokeDasharray="4 3" strokeWidth="2" />
                    )}
                  </g>
                )}
              </>
            ) : (
              /* Back side: Dual Rear SATA Drive Bays (HDD + SSD) */
              <>
                {renderSocketFrame(
                  'disk',
                  null,
                  168,
                  165,
                  196,
                  244,
                  'Disco 1 (SSD / HDD SATA)',
                  spriteImg('/sprites/hardware/disk_sata.png', 168, 165, 196, 244),
                  <g>
                    <rect x="168" y="165" width="196" height="244" rx="10" fill="#0c121b88" stroke="#64748b" strokeDasharray="8 4" strokeWidth="2" />
                    <text x="266" y="290" textAnchor="middle" fontFamily="monospace" fontSize="11" fill="#94a3b8">
                      Bahía 1 (SSD / HDD)
                    </text>
                  </g>
                )}
                {renderSocketFrame(
                  'disk2',
                  null,
                  412,
                  165,
                  196,
                  244,
                  'Disco 2 (HDD / SSD SATA)',
                  spriteImg('/sprites/hardware/disk_sata.png', 412, 165, 196, 244),
                  <g>
                    <rect x="412" y="165" width="196" height="244" rx="10" fill="#0c121b88" stroke="#64748b" strokeDasharray="8 4" strokeWidth="2" />
                    <text x="510" y="290" textAnchor="middle" fontFamily="monospace" fontSize="11" fill="#94a3b8">
                      Bahía 2 (HDD / SSD)
                    </text>
                  </g>
                )}
              </>
            )}

            {renderInternalCablesAndPorts()}
          </svg>
        )}
      </div>
      {hoverInfo && (
        <div
          className="mm-mono"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 10,
            transform: 'translateX(-50%)',
            background: 'rgba(15, 23, 42, 0.92)',
            border: '1px solid #334155',
            color: '#e2e8f0',
            fontSize: '0.72rem',
            padding: '4px 12px',
            borderRadius: 6,
            pointerEvents: 'none',
            zIndex: 20,
            whiteSpace: 'nowrap',
          }}
        >
          {hoverInfo}
        </div>
      )}
    </div>
  );
};
