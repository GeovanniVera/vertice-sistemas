import React from 'react';
import {
  Activity,
  Backpack,
  BookOpen,
  Check,
  HardHat,
  Layers,
  Map as MapIcon,
  ScanEye,
  Server,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { AssetTrace, BreakerBox, DeviceState, Faceplate, PendingCable, PlayerInventory, UpsUnit } from '../../types/simulation';
import { HudPanel } from '../../hooks/useGameHotkeys';

export type GearId = 'xray-glasses' | 'builder-kit' | 'electrician-kit' | 'cable-tester' | 'punch-tool';

export interface GearDefinition {
  id: GearId;
  name: string;
  description: string;
  implemented: boolean;
  renderIcon: (size?: number) => React.ReactNode;
}

export const GEAR_CATALOG: GearDefinition[] = [
  {
    id: 'xray-glasses',
    name: 'Lentes de Diagnóstico',
    description: 'Muestra la capa de canaletas y conexiones Ethernet ya establecidas.',
    implemented: true,
    renderIcon: (size = 15) => <ScanEye size={size} />,
  },
  {
    id: 'builder-kit',
    name: 'Casco de Obra / Montaje',
    description: 'Activa las losetas verdes para montar PCs y muros para instalar Faceplates.',
    implemented: true,
    renderIcon: (size = 15) => <HardHat size={size} />,
  },
  {
    id: 'electrician-kit',
    name: 'Kit de Electricista',
    description: 'Muestra tubos conduit eléctricos y desbloquea las cajas de pastillas.',
    implemented: true,
    renderIcon: (size = 15) => <Zap size={size} />,
  },
  {
    id: 'cable-tester',
    name: 'Tester de Red',
    description: 'Comprobador portátil de continuidad y enlace RJ45 (placeholder extensible).',
    implemented: false,
    renderIcon: (size = 15) => <Activity size={size} />,
  },
  {
    id: 'punch-tool',
    name: 'Ponchadora de Impacto',
    description: 'Herramienta de impacto 110/T568B para Faceplates (placeholder extensible).',
    implemented: false,
    renderIcon: (size = 15) => <Wrench size={size} />,
  },
];

interface HudMiniRailProps {
  activePanel: HudPanel;
  setActivePanel: (panel: HudPanel) => void;
  activeFloor: 'B1' | 'P1' | 'P2' | 'P3';
  quickSlotItemId: GearId;
  quickEquipActive: boolean;
  onSelectQuickSlot: (id: GearId) => void;
  onToggleQuickEquip: () => void;
  inventory?: PlayerInventory;
  devices: Record<string, DeviceState>;
  faceplates: Record<string, Faceplate>;
  breakerBoxes?: Record<string, BreakerBox>;
  upsUnits?: Record<string, UpsUnit>;
  playerPos?: { tx: number; ty: number };
  assetTraces: Record<string, AssetTrace>;
  pendingCable?: PendingCable | null;
}

const T568B_GUIDE = [
  { pin: 1, name: 'Blanco / Naranja', c1: '#fed7aa', c2: '#f97316' },
  { pin: 2, name: 'Naranja', c1: '#f97316', c2: '#f97316' },
  { pin: 3, name: 'Blanco / Verde', c1: '#bbf7d0', c2: '#22c55e' },
  { pin: 4, name: 'Azul', c1: '#3b82f6', c2: '#3b82f6' },
  { pin: 5, name: 'Blanco / Azul', c1: '#bfdbfe', c2: '#3b82f6' },
  { pin: 6, name: 'Verde', c1: '#22c55e', c2: '#22c55e' },
  { pin: 7, name: 'Blanco / Marrón', c1: '#e7d3c4', c2: '#92400e' },
  { pin: 8, name: 'Marrón', c1: '#92400e', c2: '#92400e' },
];

export const HudMiniRail: React.FC<HudMiniRailProps> = ({
  activePanel,
  setActivePanel,
  activeFloor,
  quickSlotItemId,
  quickEquipActive,
  onSelectQuickSlot,
  onToggleQuickEquip,
  inventory,
  devices,
  faceplates,
  breakerBoxes = {},
  upsUnits = {},
  playerPos,
  assetTraces,
  pendingCable,
}) => {
  const [mapFloor, setMapFloor] = React.useState<'B1' | 'P1' | 'P2' | 'P3'>(activeFloor);
  React.useEffect(() => {
    if (activePanel === 'MAP') setMapFloor(activeFloor);
  }, [activePanel, activeFloor]);
  const quickGear = GEAR_CATALOG.find((g) => g.id === quickSlotItemId) || GEAR_CATALOG[0];

  const togglePanel = (panel: Exclude<HudPanel, 'NONE'>) => {
    setActivePanel(activePanel === panel ? 'NONE' : panel);
  };

  const floorsSummary = (['P3', 'P2', 'P1', 'B1'] as const).map((fid) => {
    const pcCount = Object.values(devices).filter((d) => d.type === 'pc' && d.floor === fid).length;
    const fpCount = Object.values(faceplates).filter((f) => f.floor === fid && f.status === 'INSTALLED').length;
    const fpTotal = Object.values(faceplates).filter((f) => f.floor === fid).length;
    const title =
      fid === 'B1'
        ? 'Sótano (Almacén · Energía/ISP · MDF)'
        : fid === 'P1'
          ? 'Piso 1 (Ventas · Recursos Humanos)'
          : fid === 'P2'
            ? 'Piso 2 (Contabilidad · Oficina de TI)'
            : 'Piso 3 (Operaciones · Dirección)';
    return { fid, title, pcCount, fpCount, fpTotal };
  });

  const renderDrawerContent = () => {
    if (activePanel === 'MAP') {
      const selSummary = floorsSummary.find((f) => f.fid === mapFloor) || floorsSummary[0];
      const mapRows = mapFloor === 'B1' ? 27 : 25;
      const boxesOnMap = Object.values(breakerBoxes).filter((b) => b.floor === mapFloor);
      const upsOnMap = Object.values(upsUnits).filter((u) => u.floor === mapFloor);
      const pcsOnMap = Object.values(devices).filter(
        (d) => d.type === 'pc' && d.floor === mapFloor && typeof d.tx === 'number' && typeof d.ty === 'number'
      );
      const leftLabel =
        mapFloor === 'B1' ? 'ALMACÉN' : mapFloor === 'P1' ? 'VENTAS' : mapFloor === 'P2' ? 'CONTAB.' : 'OPERACIONES';
      const rightLabel =
        mapFloor === 'B1' ? 'ENERGÍA / ISP' : mapFloor === 'P1' ? 'RH' : mapFloor === 'P2' ? 'TI' : 'DIRECCIÓN';

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Floor Selector Tabs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
            {floorsSummary.map((f) => {
              const isSelected = f.fid === mapFloor;
              const isHere = f.fid === activeFloor;
              const hasAlert = Object.values(breakerBoxes).some(
                (b) =>
                  b.floor === f.fid &&
                  (!b.mainSwitchOn || Object.values(b.breakers || {}).some((s) => s.status !== 'ON'))
              );
              return (
                <button
                  key={f.fid}
                  onClick={() => setMapFloor(f.fid)}
                  className="mm-mono"
                  style={{
                    padding: '6px 4px',
                    borderRadius: 6,
                    cursor: 'pointer',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    background: isSelected ? 'rgba(56, 189, 248, 0.16)' : '#13171a',
                    border: isSelected ? '1px solid #38bdf8' : '1px solid #242b30',
                    color: isSelected ? '#e0f2fe' : '#94a3b8',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                  }}
                >
                  <span>{f.fid}</span>
                  {isHere && <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#38bdf8' }} title="Estás aquí" />}
                  {hasAlert && <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#ef4444' }} title="Alerta eléctrica" />}
                </button>
              );
            })}
          </div>

          {/* 2D Floor Blueprint SVG */}
          <div
            style={{
              background: '#090b0d',
              border: '1px solid #242b30',
              borderRadius: 8,
              padding: 8,
            }}
          >
            <svg viewBox={`0 0 330 ${mapRows * 10}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
              <rect x={0} y={0} width={330} height={mapRows * 10} fill="#101417" rx={4} />
              {mapFloor === 'B1' ? (
                <>
                  <rect x={5} y={5} width={155} height={155} fill="#14191d" stroke="#2c333b" strokeWidth={2} />
                  <rect x={165} y={5} width={160} height={155} fill="#14191d" stroke="#2c333b" strokeWidth={2} />
                  <rect x={5} y={165} width={155} height={100} fill="#121619" stroke="#2c333b" strokeWidth={2} />
                  <rect x={165} y={165} width={160} height={100} fill="#131a1f" stroke="#2c333b" strokeWidth={2} />
                  <text x={82} y={24} textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="monospace" fontWeight="700">{leftLabel}</text>
                  <text x={245} y={24} textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="monospace" fontWeight="700">{rightLabel}</text>
                  <text x={245} y={182} textAnchor="middle" fill="#38bdf8" fontSize="9" fontFamily="monospace" fontWeight="700">MDF / RACKS</text>
                  {/* B1 Rack */}
                  <rect x={239} y={209} width={12} height={12} rx={2} fill="#0ea5e9" />
                  {/* Elevator at (0, 7..9) */}
                  <rect x={1} y={70} width={9} height={20} rx={2} fill="#22c55e" />
                </>
              ) : (
                <>
                  {/* Top IDF Room (y=0..8) */}
                  <rect x={5} y={5} width={320} height={75} fill="#131a1f" stroke="#2c333b" strokeWidth={2} />
                  {/* Left & Right Departments (y=8..24) */}
                  <rect x={5} y={85} width={155} height={160} fill="#14191d" stroke="#2c333b" strokeWidth={2} />
                  <rect x={165} y={85} width={160} height={160} fill="#14191d" stroke="#2c333b" strokeWidth={2} />
                  <text x={165} y={20} textAnchor="middle" fill="#38bdf8" fontSize="9" fontFamily="monospace" fontWeight="700">SALA IDF · {mapFloor}</text>
                  <text x={82} y={102} textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="monospace" fontWeight="700">{leftLabel}</text>
                  <text x={245} y={102} textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="monospace" fontWeight="700">{rightLabel}</text>
                  {/* IDF Racks at (8,4) and (24,4) */}
                  <rect x={79} y={39} width={12} height={12} rx={2} fill="#0ea5e9" />
                  <rect x={239} y={39} width={12} height={12} rx={2} fill="#0ea5e9" />
                  {/* Elevator at (0, 15..17) */}
                  <rect x={1} y={150} width={9} height={20} rx={2} fill="#22c55e" />
                </>
              )}

              {/* PCs */}
              {pcsOnMap.map((pc) => (
                <circle
                  key={pc.deviceId}
                  cx={(pc.tx ?? 0) * 10 + 5}
                  cy={(pc.ty ?? 0) * 10 + 5}
                  r={2.8}
                  fill={pc.powered ? '#4ade80' : '#ef4444'}
                  opacity={0.85}
                />
              ))}

              {/* UPS */}
              {upsOnMap.map((u) => (
                <rect
                  key={u.upsId}
                  x={u.tx * 10}
                  y={u.ty * 10}
                  width={10}
                  height={10}
                  rx={2}
                  fill={u.status === 'ONLINE' ? '#22c55e' : u.status === 'ON_BATTERY' ? '#fbbf24' : '#ef4444'}
                />
              ))}

              {/* Breaker Boxes */}
              {boxesOnMap.map((b) => {
                const hasIssue = !b.mainSwitchOn || Object.values(b.breakers || {}).some((s) => s.status !== 'ON');
                return (
                  <rect
                    key={b.boxId}
                    x={Math.min(318, b.tx * 10 - 4)}
                    y={b.ty * 10}
                    width={9}
                    height={9}
                    rx={2}
                    fill={hasIssue ? '#ef4444' : '#facc15'}
                    stroke="#090b0d"
                    strokeWidth={1}
                  />
                );
              })}

              {/* Player Marker */}
              {mapFloor === activeFloor && playerPos && (
                <g>
                  <circle cx={playerPos.tx * 10} cy={playerPos.ty * 10} r={8} fill="rgba(56, 189, 248, 0.28)" />
                  <circle cx={playerPos.tx * 10} cy={playerPos.ty * 10} r={4.2} fill="#38bdf8" stroke="#ffffff" strokeWidth={1.2} />
                </g>
              )}
            </svg>
          </div>

          {/* Legend & Floor Stats */}
          <div className="mm-mono" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 10px', fontSize: '0.68rem', color: '#94a3b8' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#38bdf8', border: '1px solid #fff' }} /> Tú
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: '#22c55e' }} /> Elevador
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: '#0ea5e9' }} /> Rack/IDF
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: '#facc15' }} /> Caja Luz
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#4ade80' }} /> PC OK
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444' }} /> Falla/Apagada
            </span>
          </div>

          <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#cbd5e1', background: '#13171a', padding: '8px 10px', borderRadius: 6, border: '1px solid #242b30' }}>
            <div><strong>{selSummary.fid}:</strong> {selSummary.title}</div>
            <div style={{ color: '#94a3b8', marginTop: 2 }}>
              Estaciones: {selSummary.pcCount} · Faceplates: {selSummary.fpCount}/{selSummary.fpTotal} · Cajas Luz: {boxesOnMap.length}
            </div>
          </div>
        </div>
      );
    }

    if (activePanel === 'BACKPACK') {
      const serials = inventory?.bagSerials || [];
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div
            className="mm-mono"
            style={{
              padding: '10px 12px',
              background: '#13171a',
              border: '1px solid #242b30',
              borderRadius: 6,
              fontSize: '0.78rem',
              color: '#cbd5e1',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Server size={14} color="#38bdf8" />
              <span>Manos: <strong>{inventory?.handsDeviceId || 'Vacías'}</strong></span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Layers size={14} color="#94a3b8" />
              <span>Cable en mano: <strong>{pendingCable ? pendingCable.label : 'Ninguno'}</strong></span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Zap size={14} color="#facc15" />
              <span>Pastillas 20A repuesto: <strong>{inventory?.spareBreakers ?? 0}</strong></span>
            </div>
          </div>

          <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
            PIEZAS Y CONSUMIBLES ({serials.length})
          </div>
          {serials.length === 0 ? (
            <div className="mm-mono" style={{ fontSize: '0.78rem', color: '#64748b', padding: '8px 0' }}>
              No llevas piezas sueltas en la mochila.
            </div>
          ) : (
            serials.map((serial) => {
              const trace = assetTraces[serial];
              return (
                <div
                  key={serial}
                  style={{
                    padding: '8px 10px',
                    background: '#13171a',
                    border: '1px solid #242b30',
                    borderRadius: 6,
                  }}
                >
                  <div className="mm-mono" style={{ fontSize: '0.8rem', fontWeight: 700, color: '#f1f5f9' }}>
                    {trace?.name || serial}
                  </div>
                  <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                    Serial: {serial} {trace?.sku ? `· ${trace.sku}` : ''}
                  </div>
                </div>
              );
            })
          )}
        </div>
      );
    }

    if (activePanel === 'ACCESSORIES') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
            Selecciona o presiona <strong>[1-{GEAR_CATALOG.length}]</strong> para asignar al slot <strong>[V]</strong>:
          </div>
          {GEAR_CATALOG.map((gear, idx) => {
            const isAssigned = quickSlotItemId === gear.id;
            return (
              <button
                key={gear.id}
                onClick={() => onSelectQuickSlot(gear.id)}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  background: isAssigned ? 'rgba(56, 189, 248, 0.12)' : '#13171a',
                  border: isAssigned ? '1px solid #38bdf8' : '1px solid #242b30',
                  borderRadius: 6,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <div style={{ color: isAssigned ? '#38bdf8' : '#94a3b8', marginTop: 2 }}>
                    {gear.renderIcon(16)}
                  </div>
                  <div className="mm-mono">
                    <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#f1f5f9', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <kbd
                        style={{
                          fontSize: '0.68rem',
                          padding: '1px 5px',
                          borderRadius: 4,
                          background: '#0a0c0e',
                          border: isAssigned ? '1px solid #38bdf8' : '1px solid #2c333b',
                          color: isAssigned ? '#38bdf8' : '#94a3b8',
                        }}
                      >
                        {idx + 1}
                      </kbd>
                      <span>{gear.name}</span>
                      {!gear.implemented && (
                        <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 400, marginLeft: 6 }}>
                          (Próximamente)
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.73rem', color: '#94a3b8', marginTop: 2 }}>
                      {gear.description}
                    </div>
                  </div>
                </div>
                {isAssigned && <Check size={15} color="#38bdf8" style={{ flexShrink: 0, marginTop: 2 }} />}
              </button>
            );
          })}
        </div>
      );
    }

    if (activePanel === 'MANUAL') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#38bdf8', marginBottom: 6 }}>
              NORMA T568B (PONCHADO RJ45)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
              {T568B_GUIDE.map((p) => (
                <div
                  key={p.pin}
                  className="mm-mono"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 7px',
                    background: '#13171a',
                    border: '1px solid #242b30',
                    borderRadius: 4,
                    fontSize: '0.7rem',
                    color: '#cbd5e1',
                  }}
                >
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 2,
                      background: `linear-gradient(135deg, ${p.c1} 55%, ${p.c2} 55%)`,
                      flexShrink: 0,
                    }}
                  />
                  <span>{p.pin}. {p.name}</span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#38bdf8', marginBottom: 6 }}>
              SUBREDES DEL EDIFICIO
            </div>
            <div className="mm-mono" style={{ fontSize: '0.73rem', color: '#cbd5e1', background: '#13171a', padding: '8px 10px', borderRadius: 6, border: '1px solid #242b30', lineHeight: 1.55 }}>
              <div>Ventas (P1): 10.0.10.0/24 · GW 10.0.10.1</div>
              <div>TI (P2): 10.0.50.0/24 · GW 10.0.50.1</div>
              <div>Servidores (B1): 10.0.100.0/24 · DNS 10.0.100.1</div>
            </div>
          </div>

          <div>
            <div className="mm-mono" style={{ fontSize: '0.74rem', color: '#38bdf8', marginBottom: 6 }}>
              COMANDOS ÚTILES (SYSADMIN OS)
            </div>
            <div className="mm-mono" style={{ fontSize: '0.72rem', color: '#94a3b8', background: '#13171a', padding: '8px 10px', borderRadius: 6, border: '1px solid #242b30', lineHeight: 1.55 }}>
              <div>ip addr · ip set &lt;ip&gt; &lt;gw&gt; [dns]</div>
              <div>ping &lt;host&gt; · curl &lt;url&gt; · ssh sysadmin@&lt;ip&gt;</div>
              <div>ufw status · ufw allow from &lt;cidr&gt; to any port &lt;p&gt;</div>
            </div>
          </div>
        </div>
      );
    }

    return null;
  };

  const drawerTitle =
    activePanel === 'MAP'
      ? 'Mapa del Edificio'
      : activePanel === 'BACKPACK'
        ? 'Mochila e Inventario'
        : activePanel === 'ACCESSORIES'
          ? 'Accesorios del Ingeniero'
          : 'Manual Técnico';

  const railButtons: {
    id: Exclude<HudPanel, 'NONE'>;
    hotkey: string;
    label: string;
    icon: React.ReactNode;
  }[] = [
    { id: 'MAP', hotkey: 'M', label: 'Mapa', icon: <MapIcon size={15} /> },
    { id: 'BACKPACK', hotkey: 'I', label: 'Mochila', icon: <Backpack size={15} /> },
    { id: 'ACCESSORIES', hotkey: 'C', label: 'Accesorios', icon: <HardHat size={15} /> },
    { id: 'MANUAL', hotkey: 'H', label: 'Manual', icon: <BookOpen size={15} /> },
  ];

  return (
    <>
      {/* Floating Mini Rail (bottom-center) */}
      <div
        className="mm-mono"
        style={{
          position: 'absolute',
          bottom: 14,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '6px 8px',
          background: 'rgba(13, 15, 16, 0.92)',
          border: '1px solid #242b30',
          borderRadius: 10,
          backdropFilter: 'blur(6px)',
          zIndex: 15,
        }}
      >
        {railButtons.map((btn) => {
          const isOpen = activePanel === btn.id;
          return (
            <button
              key={btn.id}
              onClick={() => togglePanel(btn.id)}
              title={`${btn.label} [${btn.hotkey}]`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 10px',
                borderRadius: 6,
                border: isOpen ? '1px solid #38bdf8' : '1px solid #20262b',
                background: isOpen ? 'rgba(56, 189, 248, 0.14)' : '#13171a',
                color: isOpen ? '#e0f2fe' : '#cbd5e1',
                cursor: 'pointer',
                fontSize: '0.74rem',
              }}
            >
              {btn.icon}
              <span>{btn.label}</span>
              <kbd
                style={{
                  fontSize: '0.64rem',
                  padding: '1px 4px',
                  borderRadius: 3,
                  background: '#0a0c0e',
                  border: '1px solid #2c333b',
                  color: '#94a3b8',
                }}
              >
                {btn.hotkey}
              </kbd>
            </button>
          );
        })}

        <div style={{ width: 1, height: 22, background: '#242b30', margin: '0 2px' }} />

        {/* Independent Quick-Equip Toggle [V] / [X] */}
        <button
          onClick={onToggleQuickEquip}
          title={`${quickGear.name} — ${quickGear.description} [V / X]`}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 10px',
            borderRadius: 6,
            border: quickEquipActive ? '1px solid #22c55e' : '1px solid #2c333b',
            background: quickEquipActive ? 'rgba(34, 197, 94, 0.18)' : '#13171a',
            color: quickEquipActive ? '#bbf7d0' : '#cbd5e1',
            cursor: 'pointer',
            fontSize: '0.74rem',
            fontWeight: quickEquipActive ? 700 : 500,
          }}
        >
          {quickGear.renderIcon(15)}
          <span>
            #{GEAR_CATALOG.findIndex((g) => g.id === quickSlotItemId) + 1} {quickGear.name}
          </span>
          <kbd
            style={{
              fontSize: '0.64rem',
              padding: '1px 4px',
              borderRadius: 3,
              background: '#0a0c0e',
              border: quickEquipActive ? '1px solid #22c55e' : '1px solid #2c333b',
              color: quickEquipActive ? '#4ade80' : '#94a3b8',
            }}
          >
            V
          </kbd>
        </button>
      </div>

      {/* Single Slide-Over Drawer */}
      {activePanel !== 'NONE' && (
        <aside
          style={{
            position: 'absolute',
            top: 12,
            right: 12,
            bottom: 66,
            width: 340,
            maxWidth: '90vw',
            background: 'rgba(13, 15, 16, 0.96)',
            border: '1px solid #2a3137',
            borderRadius: 10,
            display: 'flex',
            flexDirection: 'column',
            zIndex: 16,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 14px',
              borderBottom: '1px solid #20262b',
            }}
          >
            <strong className="mm-mono" style={{ fontSize: '0.88rem', color: '#f1f5f9' }}>
              {drawerTitle}
            </strong>
            <button
              className="btn-icon"
              onClick={() => setActivePanel('NONE')}
              title="Cerrar [Esc]"
            >
              <X size={16} />
            </button>
          </div>
          <div style={{ padding: 14, overflowY: 'auto', flex: 1 }}>
            {renderDrawerContent()}
          </div>
        </aside>
      )}
    </>
  );
};
