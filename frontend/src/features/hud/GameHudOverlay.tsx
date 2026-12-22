import React, { useState } from 'react';
import { Backpack, Hand, Tablet, Users } from 'lucide-react';
import {
  Alert,
  AssetTrace,
  BreakerBox,
  DeviceState,
  Faceplate,
  PendingCable,
  PendingUsb,
  PlayerInventory,
  TicketState,
  UpsUnit,
} from '../../types/simulation';
import { HudPanel } from '../../hooks/useGameHotkeys';
import { GEAR_CATALOG, GearId } from './gearCatalog';
import { BackpackDrawer } from './BackpackDrawer';
import { TabletAppId, TabletDrawer } from './TabletDrawer';
import { GamePauseMenu } from './GamePauseMenu';
import './GameHud.css';

interface GameHudOverlayProps {
  activePanel: HudPanel;
  setActivePanel: (panel: HudPanel) => void;
  pauseMenuOpen: boolean;
  onClosePauseMenu: () => void;
  povTiles: number;
  onChangePovTiles: (next: number) => void;
  onSaveAndExit?: () => void;
  wsConnected?: boolean;
  tickCount?: number;
  balanceMxn?: number;
  playerCount?: number;
  playerNames?: string;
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
  pendingUsb?: PendingUsb | null;
  onSelectUsb?: (usb: PendingUsb | null) => void;
  activeTicket?: TicketState | null;
  alerts?: Alert[];
  children: React.ReactNode;
}

const FLOOR_TITLES: Record<'B1' | 'P1' | 'P2' | 'P3', string> = {
  B1: 'B1 · Sótano / MDF',
  P1: 'P1 · Ventas / RH',
  P2: 'P2 · Contabilidad / TI',
  P3: 'P3 · Operaciones / Dir.',
};

/**
 * Translucent corner HUD, bottom action dock, slide-out Backpack/Tablet drawers, and Esc Pause Menu.
 */
export const GameHudOverlay: React.FC<GameHudOverlayProps> = React.memo(({
  activePanel,
  setActivePanel,
  pauseMenuOpen,
  onClosePauseMenu,
  povTiles,
  onChangePovTiles,
  onSaveAndExit,
  wsConnected = true,
  tickCount = 0,
  balanceMxn = 0,
  playerCount = 1,
  playerNames = '',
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
  pendingUsb,
  onSelectUsb,
  activeTicket,
  alerts,
  children,
}) => {
  const [tabletUnlocked, setTabletUnlocked] = useState(false);
  const [tabletApp, setTabletApp] = useState<TabletAppId>('home');

  const packOpen = activePanel === 'BACKPACK';
  const tabletOpen = activePanel === 'ACCESSORIES' || activePanel === 'MAP';
  const effectiveApp: TabletAppId = activePanel === 'MAP' ? 'mapa' : tabletApp;
  const effectiveUnlocked = activePanel === 'MAP' ? true : tabletUnlocked;
  const drawerOpen = packOpen || tabletOpen;

  const quickGear = GEAR_CATALOG.find((g) => g.id === quickSlotItemId) || GEAR_CATALOG[0];
  const handLabel = pendingCable
    ? `Cable (${pendingCable.label})`
    : pendingUsb
      ? pendingUsb.name
      : inventory?.handsDeviceId || 'Vacías';

  const togglePack = () => setActivePanel(packOpen ? 'NONE' : 'BACKPACK');
  const toggleTablet = () => setActivePanel(tabletOpen ? 'NONE' : 'ACCESSORIES');

  return (
    <div className={`vhud-root${drawerOpen ? ' drawer-open' : ''}`}>
      {children}

      {/* Top Left Corner HUD */}
      <div className="vhud-pill vhud-tl">
        <span className={`vhud-dot-ws${wsConnected ? '' : ' off'}`} title={wsConnected ? 'WS Conectado' : 'Desconectado'} />
        <span>{FLOOR_TITLES[activeFloor]}</span>
        <span className="vhud-sep" />
        <span style={{ color: 'var(--vh-muted)', fontWeight: 500 }}>Tick {tickCount}</span>
      </div>

      <div className="vhud-hint">
        WASD / Flechas · Shift Correr · I Mochila · M Mapa · V {quickGear.name.split(' ')[0]} · T Tablet · Esc Menú
      </div>

      {/* Top Right Corner HUD */}
      <div className="vhud-pill vhud-tr">
        <span
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#93c5fd' }}
          title={playerNames || 'Jugadores en la sala'}
        >
          <Users size={13} /> {playerCount}
        </span>
        <span className="vhud-sep" />
        <span className="vhud-money">${balanceMxn.toLocaleString()} MXN</span>
        <span className="vhud-sep" />
        <span className="vhud-hand">
          <Hand size={13} /> {handLabel}
        </span>
      </div>

      {/* Bottom Center Action Dock */}
      <nav className="vhud-dock" aria-label="Acciones rápidas">
        <button
          type="button"
          className={`vhud-dock-btn${packOpen ? ' active' : ''}`}
          onClick={togglePack}
        >
          <Backpack size={14} />
          <span>Mochila</span>
          <span className="vhud-kbd">I</span>
        </button>
        <button
          type="button"
          className={`vhud-dock-btn${quickEquipActive ? ' active' : ''}`}
          onClick={onToggleQuickEquip}
          title={quickGear.name}
        >
          {quickGear.renderIcon(14)}
          <span>{quickGear.name.split(' ')[0]}</span>
          <span className="vhud-kbd">V</span>
        </button>
        <button
          type="button"
          className={`vhud-dock-btn primary${tabletOpen ? ' active' : ''}`}
          onClick={toggleTablet}
        >
          <Tablet size={14} />
          <span>Tablet</span>
          <span className="vhud-kbd">T</span>
        </button>
      </nav>

      <TabletDrawer
        open={tabletOpen}
        unlocked={effectiveUnlocked}
        activeApp={effectiveApp}
        activeFloor={activeFloor}
        devices={devices}
        faceplates={faceplates}
        upsUnits={upsUnits}
        breakerBoxes={breakerBoxes}
        playerPos={playerPos}
        activeTicket={activeTicket}
        alerts={alerts}
        onUnlock={() => {
          setTabletUnlocked(true);
          setTabletApp('home');
        }}
        onLock={() => {
          setTabletUnlocked(false);
          if (activePanel === 'MAP') setActivePanel('ACCESSORIES');
        }}
        onSelectApp={(app) => {
          setTabletApp(app);
          if (activePanel === 'MAP' && app !== 'mapa') setActivePanel('ACCESSORIES');
        }}
        onClose={() => setActivePanel('NONE')}
      />

      <BackpackDrawer
        open={packOpen}
        quickSlotItemId={quickSlotItemId}
        quickEquipActive={quickEquipActive}
        inventory={inventory}
        assetTraces={assetTraces}
        pendingUsb={pendingUsb}
        onSelectQuickSlot={onSelectQuickSlot}
        onToggleQuickEquip={onToggleQuickEquip}
        onSelectUsb={onSelectUsb}
      />

      <GamePauseMenu
        open={pauseMenuOpen}
        povTiles={povTiles}
        onChangePovTiles={onChangePovTiles}
        onResume={onClosePauseMenu}
        onSaveAndExit={onSaveAndExit}
      />
    </div>
  );
});
