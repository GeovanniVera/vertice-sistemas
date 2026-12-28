/**
 * Discriminated union for typed WebSocket simulation actions.
 * Keeps backward compatibility with legacy string/Record callers in App.tsx.
 */
export type StrictSimulationAction =
  | { action: 'CLEAR_MAC_TABLE'; payload: { deviceId: string } }
  | { action: 'CLEAR_ARP_TABLE'; payload: { deviceId: string } }
  | {
      action: 'SET_SWITCHPORT_CONFIG';
      payload: {
        deviceId: string;
        portId: string;
        switchportMode: 'ACCESS' | 'TRUNK';
        accessVlan: number;
        allowedVlans: string;
      };
    }
  | { action: 'TOGGLE_SFP_MODULE'; payload: { deviceId: string; portId: string } }
  | { action: 'UNMOUNT_DEVICE'; payload: { deviceId: string } }
  | { action: 'TOGGLE_PDU'; payload: { deviceId: string } }
  | { action: 'TOGGLE_POWER'; payload: { deviceId: string } }
  | { action: 'EXECUTE_COMMAND'; payload: { deviceId: string; command: string } };

export type SimulationAction =
  | StrictSimulationAction
  | { action: string; payload: Record<string, unknown> };

export type ActionDispatcher = (action: string, payload: Record<string, unknown>) => void;

/** Type-safe helper to dispatch a strictly typed SimulationAction via existing onAction callbacks. */
export function dispatchSimulationAction(
  onAction: ActionDispatcher,
  cmd: StrictSimulationAction
): void {
  onAction(cmd.action, cmd.payload as Record<string, unknown>);
}
