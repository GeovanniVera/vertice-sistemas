import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Cable,
  ChevronRight,
  Cpu,
  HardDrive,
  Monitor,
  Router,
  Server,
  Zap,
} from 'lucide-react';
import {
  BreakerBox,
  DeviceState,
  Faceplate,
  L1LinkPath,
  LockInfo,
  RackModel,
  UpsUnit,
} from '../../types/simulation';
import { buildTopologyEdges, findLivePingPath, TopoEdge } from './topologyGraph';
import {
  buildTopologyLayout,
  CanvasNode,
  FLOOR_ORDER,
  FloorFilter,
  projectVisibleEdges,
} from './topo/topologyLayout';
import { TopologyToolbar } from './topo/TopologyToolbar';
import { TopologyInspector } from './topo/TopologyInspector';

interface TopologyPanelProps {
  devices: Record<string, DeviceState>;
  faceplates?: Record<string, Faceplate>;
  l1Links?: L1LinkPath[];
  upsUnits?: Record<string, UpsUnit>;
  breakerBoxes?: Record<string, BreakerBox>;
  racks?: Record<string, RackModel>;
  locks: Record<string, LockInfo>;
  currentPlayerId: string;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onOpenTerminal: (deviceId: string) => void;
  onInspectDevice: (deviceId: string) => void;
}

export const TopologyPanel: React.FC<TopologyPanelProps> = ({
  devices,
  faceplates = {},
  l1Links,
  upsUnits = {},
  breakerBoxes = {},
}) => {
  const [floorFilter, setFloorFilter] = useState<FloorFilter>('ALL');
  const [showCopper, setShowCopper] = useState(true);
  const [showFiber, setShowFiber] = useState(true);
  const [showPower, setShowPower] = useState(false);

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredEdge, setHoveredEdge] = useState<{ edge: TopoEdge; x: number; y: number } | null>(null);
  const [customPositions, setCustomPositions] = useState<Record<string, { x: number; y: number }>>(() => {
    try {
      const raw = localStorage.getItem('vertice_topo_positions');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const dragRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem('vertice_topo_positions', JSON.stringify(customPositions));
    } catch {
      // ignore storage errors
    }
  }, [customPositions]);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.startClientX;
      const dy = e.clientY - d.startClientY;
      if (!d.moved && Math.hypot(dx, dy) > 4) d.moved = true;
      if (d.moved) {
        setCustomPositions((prev) => ({
          ...prev,
          [d.id]: { x: Math.max(8, d.origX + dx), y: Math.max(20, d.origY + dy) },
        }));
      }
    };
    const onMouseUp = () => {
      const d = dragRef.current;
      if (d?.moved) {
        suppressClickRef.current = true;
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 40);
      }
      dragRef.current = null;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const [pingSrc, setPingSrc] = useState<string>('PC-VENTAS-01');
  const [pingDst, setPingDst] = useState<string>('SRV-04');
  const [pingActive, setPingActive] = useState(false);

  const allDevices = useMemo(() => Object.values(devices || {}), [devices]);
  const rawEdges = useMemo(
    () => buildTopologyEdges({ devices, faceplates, l1Links, upsUnits, breakerBoxes }),
    [devices, faceplates, l1Links, upsUnits, breakerBoxes]
  );

  const pingResult = useMemo(() => {
    if (!pingActive) return null;
    return findLivePingPath(devices, rawEdges, pingSrc, pingDst);
  }, [pingActive, devices, rawEdges, pingSrc, pingDst]);

  const pingEdgeSet = useMemo(() => {
    const set = new Set<string>();
    if (!pingResult || pingResult.hops.length < 2) return set;
    for (let i = 0; i < pingResult.hops.length - 1; i++) {
      set.add([pingResult.hops[i], pingResult.hops[i + 1]].sort().join('|'));
    }
    return set;
  }, [pingResult]);

  const { nodes, nodeMap, canvasWidth, canvasHeight, childToGroupMap } = useMemo(
    () =>
      buildTopologyLayout({
        allDevices,
        devices,
        faceplates,
        upsUnits,
        breakerBoxes,
        floorFilter,
        showPower,
        expandedGroups,
        customPositions,
      }),
    [allDevices, devices, faceplates, upsUnits, breakerBoxes, floorFilter, showPower, expandedGroups, customPositions]
  );

  const visibleEdges = useMemo(
    () => projectVisibleEdges(rawEdges, showCopper, showFiber, showPower, childToGroupMap, nodeMap, pingEdgeSet),
    [rawEdges, showCopper, showFiber, showPower, childToGroupMap, nodeMap, pingEdgeSet]
  );

  const selectedNode = selectedNodeId ? nodeMap.get(selectedNodeId) || null : null;
  const selectableDevices = useMemo(
    () => allDevices.filter((d) => d.osMode !== 'passive').sort((a, b) => a.deviceId.localeCompare(b.deviceId)),
    [allDevices]
  );

  const renderNodeIcon = (node: CanvasNode) => {
    if (node.kind === 'ups') return <BatteryCharging size={14} color={node.powered ? '#4ade80' : '#ef4444'} />;
    if (node.kind === 'breaker') return <Zap size={14} color={node.powered ? '#facc15' : '#ef4444'} />;
    if (node.kind === 'fp_group') return <ChevronRight size={14} color="#38bdf8" />;
    const d = node.device!;
    if (d.type === 'router') return <Router size={14} color={node.powered ? '#38bdf8' : '#64748b'} />;
    if (d.type === 'server') return <Server size={14} color={node.powered ? '#4ade80' : '#64748b'} />;
    if (d.type === 'switch') return <Cpu size={14} color={node.powered ? '#38bdf8' : '#64748b'} />;
    if (d.type === 'odf') return <Cable size={14} color="#facc15" />;
    if (d.type === 'patch_panel') return <HardDrive size={14} color="#94a3b8" />;
    return <Monitor size={14} color={node.powered ? '#4ade80' : '#64748b'} />;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#080b0e', color: '#e2e8f0' }}>
      <TopologyToolbar
        floorFilter={floorFilter}
        showCopper={showCopper}
        showFiber={showFiber}
        showPower={showPower}
        pingSrc={pingSrc}
        pingDst={pingDst}
        pingActive={pingActive}
        hasCustomPositions={Object.keys(customPositions).length > 0}
        selectableDevices={selectableDevices}
        onSetFloorFilter={setFloorFilter}
        onToggleCopper={() => setShowCopper((v) => !v)}
        onToggleFiber={() => setShowFiber((v) => !v)}
        onTogglePower={() => setShowPower((v) => !v)}
        onSetPingSrc={setPingSrc}
        onSetPingDst={setPingDst}
        onRunPing={() => setPingActive(true)}
        onClearPing={() => setPingActive(false)}
        onResetPositions={() => setCustomPositions({})}
      />

      {pingResult && (
        <div
          className="mm-mono"
          style={{
            padding: '7px 14px',
            fontSize: '0.75rem',
            background: pingResult.ok ? 'rgba(34, 197, 94, 0.14)' : 'rgba(239, 68, 68, 0.14)',
            borderBottom: `1px solid ${pingResult.ok ? 'rgba(34, 197, 94, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`,
            color: pingResult.ok ? '#4ade80' : '#fca5a5',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Activity size={14} />
          <span>{pingResult.reason}</span>
        </div>
      )}

      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 300px', minHeight: 0 }}>
        <div style={{ position: 'relative', overflow: 'auto', background: 'radial-gradient(circle at 20% 20%, #0f1620 0%, #080b0e 70%)' }}>
          <div style={{ position: 'relative', width: canvasWidth, height: canvasHeight }}>
            {FLOOR_ORDER.filter((fl) => floorFilter === 'ALL' || floorFilter === fl).map((fl) => {
              const floorNodes = nodes.filter((n) => n.floor === fl);
              if (floorNodes.length === 0) return null;
              const minY = Math.min(...floorNodes.map((n) => n.y)) - 22;
              return (
                <div
                  key={`band-${fl}`}
                  className="mm-mono"
                  style={{
                    position: 'absolute',
                    left: 10,
                    top: minY,
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    color: '#64748b',
                    letterSpacing: '0.08em',
                  }}
                >
                  PISO {fl}
                </div>
              );
            })}

            <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: 1 }}>
              {visibleEdges.map(({ edge, x1, y1, x2, y2, curveOffset, isPingHop }) => {
                const stroke = isPingHop
                  ? pingResult?.ok
                    ? '#38bdf8'
                    : '#ef4444'
                  : edge.status === 'LINK_UP'
                    ? '#22c55e'
                    : edge.status === 'LINK_DOWN'
                      ? '#f97316'
                      : '#ef4444';

                const isDashed = edge.status === 'DISCONNECTED';
                const midY = (y1 + y2) / 2;
                const d = `M ${x1} ${y1} C ${x1 + curveOffset} ${midY}, ${x2 + curveOffset} ${midY}, ${x2} ${y2}`;

                return (
                  <g key={edge.id}>
                    <path
                      d={d}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={isPingHop ? 3.5 : edge.layer === 'fiber' ? 2.8 : 1.8}
                      strokeOpacity={isPingHop ? 0.95 : 0.72}
                      strokeDasharray={isDashed ? '6 4' : undefined}
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={12}
                      style={{ cursor: 'pointer' }}
                      onMouseEnter={(e) => {
                        const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                        setHoveredEdge({
                          edge,
                          x: rect ? e.clientX - rect.left : x1,
                          y: rect ? e.clientY - rect.top : y1,
                        });
                      }}
                      onMouseLeave={() => setHoveredEdge(null)}
                    />
                  </g>
                );
              })}
            </svg>

            {nodes.map((node) => {
              const isSelected = selectedNodeId === node.id;
              const isPingNode = pingResult?.hops.includes(node.id);
              const isFailedNode = pingResult?.failedAtNodeId === node.id;
              const border = isFailedNode
                ? '#ef4444'
                : isPingNode
                  ? '#38bdf8'
                  : isSelected
                    ? '#38bdf8'
                    : !node.hasPower
                      ? '#334155'
                      : node.powered
                        ? '#22c55e'
                        : '#f97316';

              return (
                <button
                  key={node.id}
                  type="button"
                  onMouseDown={(e) => {
                    if (e.button !== 0) return;
                    dragRef.current = {
                      id: node.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origX: node.x,
                      origY: node.y,
                      moved: false,
                    };
                  }}
                  onClick={() => {
                    if (suppressClickRef.current) return;
                    if (node.kind === 'fp_group') {
                      const fpId = node.id.replace(/^GRP:/, '');
                      setExpandedGroups((prev) => ({ ...prev, [fpId]: true }));
                    }
                    setSelectedNodeId(node.id);
                  }}
                  style={{
                    position: 'absolute',
                    left: node.x,
                    top: node.y,
                    width: 128,
                    padding: '6px 8px',
                    borderRadius: 6,
                    border: `1.5px solid ${border}`,
                    background: !node.hasPower ? '#0a0d10' : '#11161d',
                    opacity: !node.hasPower ? 0.65 : 1,
                    color: '#f1f5f9',
                    textAlign: 'left',
                    cursor: 'grab',
                    userSelect: 'none',
                    zIndex: 2,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                  }}
                >
                  <div className="mm-mono" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem', fontWeight: 700, overflow: 'hidden' }}>
                    {renderNodeIcon(node)}
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {node.label}
                    </span>
                  </div>
                  <div className="mm-mono" style={{ fontSize: '0.62rem', color: '#94a3b8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {!node.hasPower ? 'SIN ENERGÍA' : node.sublabel}
                  </div>
                </button>
              );
            })}

            {hoveredEdge && (
              <div
                className="mm-mono"
                style={{
                  position: 'absolute',
                  left: Math.min(hoveredEdge.x + 10, 760),
                  top: Math.max(8, hoveredEdge.y - 36),
                  zIndex: 10,
                  padding: '6px 10px',
                  borderRadius: 6,
                  background: '#0f172a',
                  border: '1px solid #334155',
                  fontSize: '0.7rem',
                  color: '#f1f5f9',
                  pointerEvents: 'none',
                  boxShadow: '0 6px 18px rgba(0,0,0,0.5)',
                }}
              >
                <div>
                  <strong>
                    {hoveredEdge.edge.fromId}:{hoveredEdge.edge.fromPort}
                  </strong>{' '}
                  ↔{' '}
                  <strong>
                    {hoveredEdge.edge.toId}:{hoveredEdge.edge.toPort}
                  </strong>
                </div>
                <div
                  style={{
                    color:
                      hoveredEdge.edge.status === 'LINK_UP'
                        ? '#4ade80'
                        : hoveredEdge.edge.status === 'LINK_DOWN'
                          ? '#fb923c'
                          : '#f87171',
                  }}
                >
                  {hoveredEdge.edge.status} · {hoveredEdge.edge.layer.toUpperCase()}
                  {hoveredEdge.edge.practiceWarning === 'DIRECT_PC_SWITCH'
                    ? ' · ⚠️ PC directo a Switch'
                    : hoveredEdge.edge.directSwitchWarning
                      ? ' · ⚠️ Sin Patch Panel'
                      : ''}
                  {hoveredEdge.edge.note ? ` · ${hoveredEdge.edge.note}` : ''}
                </div>
              </div>
            )}
          </div>
        </div>

        <TopologyInspector
          selectedNode={selectedNode}
          faceplates={faceplates}
          onCollapseGroup={(fpId) => {
            setExpandedGroups((prev) => ({ ...prev, [fpId]: false }));
            setSelectedNodeId(`GRP:${fpId}`);
          }}
        />
      </div>

      <div
        className="mm-mono"
        style={{
          padding: '6px 12px',
          background: '#0d1117',
          borderTop: '1px solid #1e293b',
          fontSize: '0.68rem',
          color: '#94a3b8',
          display: 'flex',
          gap: 14,
          flexWrap: 'wrap',
        }}
      >
        <span><strong style={{ color: '#22c55e' }}>━━</strong> LINK_UP</span>
        <span><strong style={{ color: '#f97316' }}>━━</strong> LINK_DOWN (conectado)</span>
        <span><strong style={{ color: '#ef4444' }}>┅┅</strong> DISCONNECTED / roto</span>
        <span><AlertTriangle size={11} style={{ verticalAlign: 'middle' }} /> Haz clic en los grupos <code>FP-VX</code> de P1 para expandir/colapsar sus 6 PCs</span>
      </div>
    </div>
  );
};
