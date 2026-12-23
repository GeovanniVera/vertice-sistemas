import React, { useEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { AssetTrace, DeviceState, HardwareComponent, WorkbenchState } from '../../types/simulation';

interface WorkbenchAssemblyCanvasProps {
  device: DeviceState | null;
  workbench: WorkbenchState;
  assetTraces: Record<string, AssetTrace>;
  hoveredTraySlot: string | null;
  carryDevice: DeviceState | null;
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
  onAction,
}) => {
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [animTick, setAnimTick] = useState(0);
  const [pendingCable, setPendingCable] = useState<{ cableId: 'atx24' | 'sata' | 'pwrDisk' | 'sata2' | 'pwrDisk2'; endIdx: 0 | 1 } | null>(null);
  const [hoverInfo, setHoverInfo] = useState<string>(
    'Haz clic en un socket iluminado para instalar, o conecta los cables internos (ATX 24P, SATA 1/2, Energía SATA 1/2).'
  );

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
  const hasLevel1 = Boolean(comps.motherboard || comps.psu || comps.psuA || comps.psuB || comps.disk);
  const hasLevel2 = Boolean(
    comps.cpu || comps.ram || comps.ram1 || comps.ram2 || comps.ram3 || comps.ram4 || comps.gpu || comps.nic || comps.wifi || comps.ssd_nvme || comps.cmosBattery
  );

  const traySerialForSlot = (slot: string): string | undefined => {
    const base = slot.startsWith('ram') ? 'ram' : slot === 'psuA' || slot === 'psuB' ? 'psu' : slot === 'disk2' ? 'disk' : slot;
    return workbench.partsTraySerials.find((s) => {
      const sl = assetTraces[s]?.slot;
      return sl === slot || sl === base || (slot === 'psuB' && sl === 'psuB');
    });
  };

  const hasChildComp = (slotKey: string) =>
    Object.values(comps).some((c) => c && c.slot !== slotKey && c.parentSlot === slotKey);

  const resolveSlotComp = (slot: string, fallback?: string): { key: string; comp?: HardwareComponent } => {
    if (comps[slot]) return { key: slot, comp: comps[slot] };
    if (fallback && comps[fallback]) return { key: fallback, comp: comps[fallback] };
    return { key: slot, comp: undefined };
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
      onAction('REMOVE_WORKBENCH_PART', { slot: key });
      return;
    }
    if (parent && !(comps[parent] && comps[parent].health > 0)) {
      setHoverInfo(`Requiere instalar primero: ${parent === 'motherboard' ? 'Placa Base ATX' : 'Procesador CPU'}.`);
      return;
    }
    const serial = traySerialForSlot(slot);
    if (!serial) {
      setHoverInfo(`Pasa primero una pieza compatible (${slot}) a la Bandeja de la Mesa.`);
      return;
    }
    onAction('INSTALL_WORKBENCH_PART', { serial, targetSlot: slot });
  };

  const isHighlighted = (slot: string) => {
    if (!hoveredTraySlot) return false;
    if (hoveredTraySlot === slot) return true;
    if (hoveredTraySlot === 'ram' && slot.startsWith('ram')) return true;
    if (hoveredTraySlot === 'disk' && (slot === 'disk' || slot === 'disk2')) return true;
    if (hoveredTraySlot === 'psu' && (slot === 'psu' || slot === 'psuA' || slot === 'psuB')) return true;
    return false;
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

  const steps = [
    { lvl: 0, label: 'Chasis', on: Boolean(device) },
    { lvl: 1, label: 'Fijos', on: Boolean(device) && hasLevel1 },
    { lvl: 2, label: 'CPU / RAM', on: Boolean(device) && hasLevel2 },
    { lvl: 3, label: 'Expansión', on: Boolean(device) && Boolean(comps.gpu || comps.nic || comps.wifi || comps.ssd_nvme) },
    { lvl: 4, label: 'Cooler', on: Boolean(device) && hasFan },
  ];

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
      {/* Level Stepper */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {steps.map((st) => (
            <div
              key={st.lvl}
              className="mm-mono"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 9px',
                borderRadius: 6,
                fontSize: '0.7rem',
                background: st.on ? 'rgba(34, 197, 94, 0.14)' : '#11161b',
                border: `1px solid ${st.on ? '#22c55e' : '#26303a'}`,
                color: st.on ? '#4ade80' : '#64748b',
              }}
            >
              <span style={{ fontWeight: 800 }}>{st.lvl}</span>
              <span>{st.label}</span>
            </div>
          ))}
        </div>

        {device && (
          <button
            className="btn-secondary mm-mono"
            style={{ fontSize: '0.72rem', padding: '5px 10px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            onClick={() => setSide((s) => (s === 'front' ? 'back' : 'front'))}
          >
            <RotateCw size={13} />
            {side === 'front' ? 'Lado Placa (Voltear)' : 'Lado Trasero (Voltear)'}
          </button>
        )}
      </div>

      {/* ESD Antistatic Mat */}
      <div
        style={{
          flex: 1,
          minHeight: 360,
          borderRadius: 10,
          padding: 12,
          background:
            'radial-gradient(circle at 50% 45%, #12202b 0%, #0b1218 100%), repeating-linear-gradient(0deg, rgba(56,189,248,0.04) 0 1px, transparent 1px 28px)',
          border: '2px solid #1e3a4c',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
        }}
      >
        {!device ? (
          <div style={{ textAlign: 'center', maxWidth: 360 }}>
            <div
              className="mm-mono"
              style={{
                padding: '28px 22px',
                borderRadius: 12,
                border: '2px dashed #38bdf8',
                background: 'rgba(15, 23, 42, 0.72)',
                color: '#cbd5e1',
                fontSize: '0.82rem',
              }}
            >
              <div style={{ fontWeight: 700, color: '#38bdf8', marginBottom: 8 }}>NIVEL 0 · TAPETE ESD VACÍO</div>
              <div style={{ color: '#94a3b8', fontSize: '0.75rem', marginBottom: 14 }}>
                {carryDevice
                  ? `Llevas ${carryDevice.deviceId} en manos listo para ensamblar.`
                  : 'Trae un Gabinete o Equipo en Manos desde el Almacén para colocarlo aquí.'}
              </div>
              {carryDevice && (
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
            {spriteImg(
              side === 'front' ? '/sprites/hardware/case_pc_front.png' : '/sprites/hardware/case_pc_back.png',
              10,
              10,
              780,
              600
            )}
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
                      onClick={() => handleSlotClick('motherboard', null)}
                      onMouseEnter={() =>
                        setHoverInfo(
                          hasChildComp('motherboard')
                            ? 'Placa Base ATX (35W) — Retira primero las piezas montadas en ella'
                            : 'Placa Base ATX (35W) — Clic para retirar'
                        )
                      }
                    >
                      {spriteImg('/sprites/hardware/mobo_atx.png', 42, 42, 552, 532)}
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

                    {/* Level 4: Cooling Fan over CPU */}
                    {hasCpu &&
                      renderSocketFrame(
                        'coolingFan',
                        'cpu',
                        182,
                        88,
                        164,
                        164,
                        'Ventilador CPU',
                        spriteSheet('coolerFan', '/sprites/hardware/cooler_fan_sheet.png', 182, 88, 164, 164, 4, Boolean(device.powered)),
                        <circle cx="264" cy="170" r="78" fill="none" stroke="#38bdf8" strokeDasharray="6 4" strokeWidth="2" />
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

      {/* Internal Cable Checklist */}
      {device && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {INTERNAL_CABLES.map((c) => {
            const on = connectedCables.includes(c.id);
            return (
              <div
                key={c.id}
                className="mm-mono"
                style={{
                  fontSize: '0.68rem',
                  padding: '3px 8px',
                  borderRadius: 5,
                  background: on ? 'rgba(34, 197, 94, 0.14)' : '#10151b',
                  border: `1px solid ${on ? '#22c55e' : c.color + '66'}`,
                  color: on ? '#4ade80' : '#cbd5e1',
                }}
              >
                {c.name}: <strong>{on ? 'CONECTADO' : 'PENDIENTE'}</strong>
              </div>
            );
          })}
        </div>
      )}

      {/* Status bar */}
      <div
        className="mm-mono"
        style={{
          fontSize: '0.73rem',
          color: '#93c5fd',
          background: '#0d131a',
          border: '1px solid #1e293b',
          borderRadius: 6,
          padding: '6px 10px',
        }}
      >
        {hoverInfo}
      </div>
    </div>
  );
};
