export interface NavResult {
  url: string;
  ok: boolean;
  statusCode: string;
  message: string;
}

export type WmAppId = 'browser' | 'term' | 'sysmon' | 'net' | 'files';

export type WmWin = {
  id: number;
  appId: WmAppId;
  title: string;
};

export type WorkspaceId = 1 | 2 | 3 | 4;

export type WsState = {
  windows: WmWin[];
  focusedId: number | null;
  monocle: boolean;
};

export type BrowserTabState = {
  home: boolean;
  url: string;
  draft: string;
  result: NavResult | null;
  addingShortcut: boolean;
};

export const DEFAULT_BROWSER_STATE: BrowserTabState = {
  home: true,
  url: '',
  draft: '',
  result: null,
  addingShortcut: false,
};

export type BootStage = 'post' | 'bios' | 'bootmenu' | 'cmos_warn' | 'installer' | 'installing' | 'os';

export type OsTheme = 'dark' | 'light';

export type AccentColor = '#e95420' | '#38bdf8' | '#f472b6' | '#22d37f';

export type UsbPortKey = 'front1' | 'front2' | 'rear1' | 'rear2' | 'rear3' | 'rear4';
