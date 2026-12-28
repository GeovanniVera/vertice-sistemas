package com.vertice.sistemas.engine.os;

import com.vertice.sistemas.engine.network.L2L3Engine;
import com.vertice.sistemas.engine.os.OsEngine.TerminalResult;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.MacEntry;
import com.vertice.sistemas.model.DeviceModel.NetInterface;
import com.vertice.sistemas.model.DeviceModel.WorldState;

import java.util.Locale;

/**
 * CLI interpreter for managed Layer-2 switches (SW-CORE, IDF-*).
 */
final class SwitchCliInterpreter {

    private final L2L3Engine l2l3Engine;

    SwitchCliInterpreter(L2L3Engine l2l3Engine) {
        this.l2l3Engine = l2l3Engine;
    }

    TerminalResult execute(WorldState state, DeviceState dev, String rawCommand) {
        String trimmed = rawCommand == null ? "" : rawCommand.trim();
        if (trimmed.isEmpty()) {
            return new TerminalResult("", false, null);
        }
        String[] parts = trimmed.split("\\s+");
        String cmd = parts[0].toLowerCase(Locale.ROOT);
        return switch (cmd) {
            case "help" -> new TerminalResult(
                    "Comandos CLI de Switch (" + dev.deviceId + "):\n" +
                    "  show mac address-table             - Tabla CAM de direcciones MAC\n" +
                    "  show interfaces status             - Estado L1/VLAN/STP de puertos\n" +
                    "  show spanning-tree                 - Estado STP de puertos\n" +
                    "  clear mac address-table            - Limpiar tabla CAM\n" +
                    "  switchport mode <puerto> <access|trunk>\n" +
                    "  switchport access vlan <puerto> <vlanId>\n" +
                    "  switchport trunk allowed vlan <puerto> <lista>\n" +
                    "  hostname / exit",
                    false, null);
            case "show" -> handleShow(state, dev, parts);
            case "clear" -> handleClear(dev, parts);
            case "switchport" -> handleSwitchport(state, dev, parts);
            case "hostname" -> new TerminalResult(dev.hostname != null ? dev.hostname : dev.deviceId, false, null);
            case "exit", "logout" -> new TerminalResult("Sesión de consola cerrada.", false, null);
            default -> new TerminalResult("Comando no disponible en consola de switch. Usa 'help'.", false, null);
        };
    }

    private TerminalResult handleShow(WorldState state, DeviceState dev, String[] parts) {
        if (parts.length >= 3 && "mac".equalsIgnoreCase(parts[1]) && parts[2].toLowerCase(Locale.ROOT).startsWith("address")) {
            l2l3Engine.recomputeStp(state);
            if (dev.macTable == null || dev.macTable.isEmpty()) {
                return new TerminalResult("Vlan    Mac Address       Type        Ports\n----    -----------       ----        -----\n(tabla MAC vacía)", false, null);
            }
            StringBuilder sb = new StringBuilder("Vlan    Mac Address       Type        Ports\n----    -----------       ----        -----\n");
            for (MacEntry entry : dev.macTable.values()) {
                sb.append(String.format("%-7d %-17s DYNAMIC     %s (tick %d)%n", entry.vlanId, entry.mac, entry.portId, entry.lastSeenTick));
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        if (parts.length >= 3 && "interfaces".equalsIgnoreCase(parts[1]) && "status".equalsIgnoreCase(parts[2])) {
            l2l3Engine.recomputeStp(state);
            StringBuilder sb = new StringBuilder("Port      Status       Mode     Vlan/Allowed      STP\n--------  -----------  -------  ----------------  ----------\n");
            for (NetInterface ni : dev.interfaces.values()) {
                if ("LOGICAL_VLAN".equals(ni.media)) continue;
                String status = ni.linkUp ? ("BLOCKING".equals(ni.stpState) ? "blocking" : "connected") : (ni.connectedDeviceId != null ? "notconnect" : "down");
                String mode = ni.switchportMode != null ? ni.switchportMode : "ACCESS";
                String vlanInfo = "TRUNK".equalsIgnoreCase(mode) ? (ni.allowedVlans != null ? ni.allowedVlans : "1") : String.valueOf(ni.accessVlan);
                String stp = ni.stpState != null ? ni.stpState : "FORWARDING";
                sb.append(String.format("%-9s %-12s %-8s %-17s %s%n", ni.portId, status, mode, vlanInfo, stp));
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        if (parts.length >= 2 && "spanning-tree".equalsIgnoreCase(parts[1])) {
            l2l3Engine.recomputeStp(state);
            StringBuilder sb = new StringBuilder("Spanning Tree (" + dev.deviceId + ")\nInterface   Role/Mode   State        Link\n---------   ---------   ----------   ----\n");
            for (NetInterface ni : dev.interfaces.values()) {
                if ("LOGICAL_VLAN".equals(ni.media)) continue;
                String mode = ni.switchportMode != null ? ni.switchportMode : "ACCESS";
                String stp = ni.stpState != null ? ni.stpState : "FORWARDING";
                sb.append(String.format("%-11s %-11s %-12s %s%n", ni.portId, mode, stp, ni.linkUp ? "UP" : "DOWN"));
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        return new TerminalResult("Uso: show mac address-table | show interfaces status | show spanning-tree", false, null);
    }

    private TerminalResult handleClear(DeviceState dev, String[] parts) {
        if (parts.length >= 3 && "mac".equalsIgnoreCase(parts[1]) && parts[2].toLowerCase(Locale.ROOT).startsWith("address")) {
            if (dev.macTable != null) {
                dev.macTable.clear();
            }
            return new TerminalResult("Tabla MAC de " + dev.deviceId + " limpiada.", true, null);
        }
        return new TerminalResult("Uso: clear mac address-table", false, null);
    }

    private TerminalResult handleSwitchport(WorldState state, DeviceState dev, String[] parts) {
        if (!"switch".equalsIgnoreCase(dev.type)) {
            return new TerminalResult("Error: switchport solo aplica en switches administrados.", false, null);
        }
        if (parts.length >= 4 && "mode".equalsIgnoreCase(parts[1])) {
            NetInterface ni = dev.interfaces.get(parts[2]);
            if (ni == null) return new TerminalResult("Error: puerto no encontrado: " + parts[2], false, null);
            String mode = parts[3].toUpperCase(Locale.ROOT);
            if (!"ACCESS".equals(mode) && !"TRUNK".equals(mode)) {
                return new TerminalResult("Uso: switchport mode <puerto> <access|trunk>", false, null);
            }
            ni.switchportMode = mode;
            l2l3Engine.recomputeStp(state);
            return new TerminalResult("Puerto " + ni.portId + " configurado en modo " + mode + ".", true, null);
        }
        if (parts.length >= 5 && "access".equalsIgnoreCase(parts[1]) && "vlan".equalsIgnoreCase(parts[2])) {
            NetInterface ni = dev.interfaces.get(parts[3]);
            if (ni == null) return new TerminalResult("Error: puerto no encontrado: " + parts[3], false, null);
            try {
                int vlanId = Integer.parseInt(parts[4]);
                if (vlanId < 1 || vlanId > 4094) {
                    return new TerminalResult("Error: VLAN debe estar entre 1 y 4094.", false, null);
                }
                ni.switchportMode = "ACCESS";
                ni.accessVlan = vlanId;
                l2l3Engine.recomputeStp(state);
                return new TerminalResult("Puerto " + ni.portId + " asignado a VLAN " + vlanId + " (ACCESS).", true, null);
            } catch (NumberFormatException e) {
                return new TerminalResult("Error: VLAN inválida: " + parts[4], false, null);
            }
        }
        if (parts.length >= 6 && "trunk".equalsIgnoreCase(parts[1]) && "allowed".equalsIgnoreCase(parts[2]) && "vlan".equalsIgnoreCase(parts[3])) {
            NetInterface ni = dev.interfaces.get(parts[4]);
            if (ni == null) return new TerminalResult("Error: puerto no encontrado: " + parts[4], false, null);
            ni.switchportMode = "TRUNK";
            ni.allowedVlans = parts[5];
            l2l3Engine.recomputeStp(state);
            return new TerminalResult("Puerto " + ni.portId + " (TRUNK) allowedVlans=" + ni.allowedVlans + ".", true, null);
        }
        return new TerminalResult("Uso: switchport mode <puerto> <access|trunk> | switchport access vlan <puerto> <vlanId> | switchport trunk allowed vlan <puerto> <lista>", false, null);
    }
}
