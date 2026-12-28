package com.vertice.sistemas.engine.os;

import com.vertice.sistemas.engine.network.IpCidrUtils;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.engine.os.OsEngine.TerminalResult;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.NetInterface;
import com.vertice.sistemas.model.DeviceModel.RouteEntry;
import com.vertice.sistemas.model.DeviceModel.WorldState;

import java.util.ArrayList;
import java.util.Locale;

/**
 * CLI interpreter for Layer-3 routers (ROUTER-06) supporting subinterfaces, ARP, and static routes.
 */
final class RouterCliInterpreter {

    private final NetworkEngine networkEngine;

    RouterCliInterpreter(NetworkEngine networkEngine) {
        this.networkEngine = networkEngine;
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
                    "Comandos CLI de Router (" + dev.deviceId + "):\n" +
                    "  show ip interface brief                    - Interfaces físicas y subinterfaces VLAN\n" +
                    "  show ip route                              - Rutas conectadas (C) y estáticas (S)\n" +
                    "  show arp                                   - Tabla ARP dinámica\n" +
                    "  clear arp-cache                            - Limpiar tabla ARP\n" +
                    "  ip route add <cidr> via <nextHop> [dev <if>] - Agregar ruta estática\n" +
                    "  ip route del <cidr>                        - Eliminar ruta estática\n" +
                    "  interface <vlanIf> ip <ip/cidr>            - Crear/actualizar subinterfaz VLAN\n" +
                    "  hostname / exit",
                    false, null);
            case "show" -> handleShow(dev, parts);
            case "clear" -> {
                if (parts.length >= 2 && "arp-cache".equalsIgnoreCase(parts[1])) {
                    if (dev.arpTable != null) dev.arpTable.clear();
                    yield new TerminalResult("Caché ARP de " + dev.deviceId + " limpiada.", true, null);
                }
                yield new TerminalResult("Uso: clear arp-cache", false, null);
            }
            case "ip" -> handleIpRoute(dev, parts);
            case "interface" -> handleInterface(state, dev, parts);
            case "hostname" -> new TerminalResult(dev.hostname != null ? dev.hostname : dev.deviceId, false, null);
            case "exit", "logout" -> new TerminalResult("Sesión de consola cerrada.", false, null);
            default -> new TerminalResult("Comando no disponible en consola de router. Usa 'help'.", false, null);
        };
    }

    private TerminalResult handleShow(DeviceState dev, String[] parts) {
        if (parts.length >= 4 && "ip".equalsIgnoreCase(parts[1]) && "interface".equalsIgnoreCase(parts[2]) && parts[3].toLowerCase(Locale.ROOT).startsWith("brief")) {
            StringBuilder sb = new StringBuilder("Interface   IP-Address       Mask/CIDR          VLAN   Status   Protocol\n----------  ---------------  -----------------  -----  -------  --------\n");
            for (NetInterface ni : dev.interfaces.values()) {
                String ip = ni.ip != null && !ni.ip.isBlank() ? ni.ip : "unassigned";
                String mask = ni.ip != null && !ni.ip.isBlank()
                        ? (ni.subnetMask + "/" + IpCidrUtils.maskToCidr(ni.subnetMask))
                        : "-";
                int vlan = ni.vlanId > 0 ? ni.vlanId : parseVlanSuffix(ni.portId);
                String vlanStr = vlan > 0 ? String.valueOf(vlan) : "-";
                String status = ni.adminUp ? "up" : "admin-down";
                String proto = ni.linkUp && ni.adminUp ? "up" : "down";
                sb.append(String.format("%-11s %-15s  %-17s  %-5s  %-7s  %s%n", ni.portId, ip, mask, vlanStr, status, proto));
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        if (parts.length >= 3 && "ip".equalsIgnoreCase(parts[1]) && "route".equalsIgnoreCase(parts[2])) {
            StringBuilder sb = new StringBuilder("Codes: C - connected, S - static\n\n");
            boolean any = false;
            for (NetInterface ni : dev.interfaces.values()) {
                if (ni.ip == null || ni.ip.isBlank() || !ni.linkUp || !ni.adminUp) continue;
                int cidr = IpCidrUtils.maskToCidr(ni.subnetMask);
                String net = IpCidrUtils.networkAddress(ni.ip, ni.subnetMask);
                sb.append(String.format("C    %s/%d is directly connected, %s%n", net, cidr, ni.portId));
                any = true;
            }
            if (dev.routingTable != null) {
                for (RouteEntry route : dev.routingTable) {
                    String devPart = route.outIface != null && !route.outIface.isBlank() ? ", " + route.outIface : "";
                    sb.append(String.format("S    %s [1/0] via %s%s%n", route.networkCidr, route.nextHop, devPart));
                    any = true;
                }
            }
            if (!any) sb.append("(sin rutas activas)");
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        if (parts.length >= 2 && "arp".equalsIgnoreCase(parts[1])) {
            return OsEngine.formatArpTable(dev);
        }
        return new TerminalResult("Uso: show ip interface brief | show ip route | show arp", false, null);
    }

    private TerminalResult handleIpRoute(DeviceState dev, String[] parts) {
        if (parts.length >= 6 && "route".equalsIgnoreCase(parts[1]) && "add".equalsIgnoreCase(parts[2]) && "via".equalsIgnoreCase(parts[4])) {
            String cidr = parts[3];
            String nextHop = parts[5];
            String outIface = (parts.length >= 8 && "dev".equalsIgnoreCase(parts[6])) ? parts[7] : "";
            String[] cidrParts = cidr.split("/", 2);
            if (cidrParts.length != 2 || !IpCidrUtils.isValidIpv4(cidrParts[0])) {
                return new TerminalResult("Error: CIDR inválido '" + cidr + "'. Ejemplo: 10.0.20.0/27", false, null);
            }
            try {
                int prefix = Integer.parseInt(cidrParts[1]);
                if (prefix < 1 || prefix > 30) {
                    return new TerminalResult("Error: prefijo CIDR fuera de rango (1..30).", false, null);
                }
            } catch (NumberFormatException e) {
                return new TerminalResult("Error: prefijo CIDR inválido '" + cidrParts[1] + "'.", false, null);
            }
            if (!IpCidrUtils.isValidIpv4(nextHop)) {
                return new TerminalResult("Error: next-hop IPv4 inválido '" + nextHop + "'.", false, null);
            }
            if (dev.routingTable == null) dev.routingTable = new ArrayList<>();
            dev.routingTable.removeIf(r -> cidr.equals(r.networkCidr));
            dev.routingTable.add(new RouteEntry(cidr, nextHop, outIface, "STATIC"));
            return new TerminalResult("Ruta estática agregada: " + cidr + " via " + nextHop + (outIface.isBlank() ? "" : " dev " + outIface), true, null);
        }
        if (parts.length >= 4 && "route".equalsIgnoreCase(parts[1]) && "del".equalsIgnoreCase(parts[2])) {
            String cidr = parts[3];
            boolean removed = dev.routingTable != null && dev.routingTable.removeIf(r -> cidr.equals(r.networkCidr));
            return new TerminalResult(removed ? "Ruta estática eliminada: " + cidr : "No existe ruta estática para: " + cidr, removed, null);
        }
        return new TerminalResult("Uso: ip route add <cidr> via <nextHop> [dev <iface>] | ip route del <cidr>", false, null);
    }

    private TerminalResult handleInterface(WorldState state, DeviceState dev, String[] parts) {
        if (parts.length < 4 || !"ip".equalsIgnoreCase(parts[2])) {
            return new TerminalResult("Uso: interface <vlanIface> ip <ip/cidr> (ej. interface vlan10 ip 10.0.10.1/27)", false, null);
        }
        String ifName = parts[1];
        String[] ipParts = parts[3].split("/", 2);
        if (ipParts.length != 2 || !IpCidrUtils.isValidIpv4(ipParts[0])) {
            return new TerminalResult("Error: IP/CIDR inválido '" + parts[3] + "'. Ejemplo: 10.0.10.1/27", false, null);
        }
        int prefix;
        try {
            prefix = Integer.parseInt(ipParts[1]);
            if (prefix < 1 || prefix > 30) {
                return new TerminalResult("Error: prefijo CIDR fuera de rango (1..30).", false, null);
            }
        } catch (NumberFormatException e) {
            return new TerminalResult("Error: prefijo CIDR inválido '" + ipParts[1] + "'.", false, null);
        }
        String mask = IpCidrUtils.cidrToMask(prefix);
        for (NetInterface other : dev.interfaces.values()) {
            if (other.portId.equalsIgnoreCase(ifName)) continue;
            if (other.ip == null || other.ip.isBlank()) continue;
            String otherMask = IpCidrUtils.isValidIpv4(other.subnetMask) ? other.subnetMask : "255.255.255.0";
            if (IpCidrUtils.subnetsOverlap(ipParts[0], mask, other.ip, otherMask)) {
                int otherCidr = IpCidrUtils.maskToCidr(otherMask);
                return new TerminalResult(String.format(
                        "Error: la subred %s/%d se traslapa con %s (%s/%d).",
                        IpCidrUtils.networkAddress(ipParts[0], mask), prefix, other.portId,
                        IpCidrUtils.networkAddress(other.ip, otherMask), otherCidr), false, null);
            }
        }
        NetInterface iface = dev.interfaces.get(ifName);
        int parsedVlan = parseVlanSuffix(ifName);
        if (iface == null) {
            String mac = String.format("02:00:00:00:06:%02x", Math.max(1, parsedVlan) & 0xFF);
            iface = new NetInterface(ifName, "FRONT", "LOGICAL_VLAN", false, mac, ipParts[0], null, null);
            NetInterface trunk = dev.interfaces.get("eth0");
            iface.linkUp = trunk != null ? trunk.linkUp : dev.powered;
            dev.interfaces.put(ifName, iface);
        }
        iface.ip = ipParts[0];
        iface.subnetMask = mask;
        if (parsedVlan > 0) {
            iface.vlanId = parsedVlan;
        }
        iface.adminUp = true;
        networkEngine.tick(state);
        return new TerminalResult(String.format("Subinterfaz %s configurada: %s/%d (%s) vlan=%d",
                ifName, iface.ip, prefix, iface.subnetMask, iface.vlanId), true, null);
    }

    private static int parseVlanSuffix(String portId) {
        if (portId == null) return 0;
        String lower = portId.toLowerCase(Locale.ROOT);
        if (lower.startsWith("vlan") || lower.contains(".")) {
            String digits = lower.replaceFirst("^.*?(\\d+)$", "$1");
            if (!digits.equals(lower)) {
                try {
                    return Integer.parseInt(digits);
                } catch (NumberFormatException ignored) {
                    return 0;
                }
            }
        }
        return 0;
    }
}
