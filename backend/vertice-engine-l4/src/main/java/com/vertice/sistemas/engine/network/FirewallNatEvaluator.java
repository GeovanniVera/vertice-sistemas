package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.DhcpPool;
import com.vertice.sistemas.model.DeviceModel.FirewallRule;
import com.vertice.sistemas.model.DeviceModel.NatRule;
import com.vertice.sistemas.model.DeviceModel.NetInterface;
import com.vertice.sistemas.model.DeviceModel.TraceResult;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import com.vertice.sistemas.model.port.DeviceLogSink;

import java.util.LinkedHashMap;
import java.util.List;

/**
 * Pure Layer-4 evaluator for firewall ACLs (host and transit), NAT translations, and DHCP pools.
 */
public final class FirewallNatEvaluator {

    public record TransitOutcome(String effectiveSrcIp, TraceResult blocked) {}

    private final DeviceLogSink deviceLogSink;

    public FirewallNatEvaluator(DeviceLogSink deviceLogSink) {
        this.deviceLogSink = deviceLogSink;
    }

    public TransitOutcome evaluateTransitFirewalls(WorldState state, List<String> hops,
                                            String srcIp, String targetIp, int port) {
        String currentSrcIp = srcIp;
        for (int i = 1; i < hops.size() - 1; i++) {
            String hop = hops.get(i);
            String devId = hop.contains(":") ? hop.split(":", 2)[0] : hop;
            DeviceState fw = state.devices.get(devId);
            if (fw == null || !"firewall".equalsIgnoreCase(fw.type)) continue;

            if (fw.firewallRules != null && !fw.firewallRules.isEmpty() && port > 0) {
                String verdict = evaluateFirewall(fw.firewallRules, currentSrcIp, targetIp, port, "tcp");
                if ("DENY".equals(verdict)) {
                    deviceLogSink.appendLog(fw, "firewall.log", String.format(
                            "[tick=%d] [BLOCK] FORWARD SRC=%s DST=%s PROTO=TCP DPT=%d (%s)",
                            state.tickCount, currentSrcIp, targetIp, port, fw.deviceId));
                    return new TransitOutcome(currentSrcIp, new TraceResult(
                            false, "FIREWALL_BLOCK",
                            "Tráfico bloqueado en tránsito por " + fw.deviceId + " puerto " + port + "/tcp.",
                            targetIp, hops, hops.size() * 2));
                }
            }

            if (fw.natRules != null) {
                for (NatRule nat : fw.natRules) {
                    if (("MASQUERADE".equalsIgnoreCase(nat.type) || "SNAT".equalsIgnoreCase(nat.type))
                            && IpCidrUtils.matchesCidr(currentSrcIp, nat.srcCidr)) {
                        String translated = nat.translatedIp;
                        if ((translated == null || translated.isBlank()) && nat.outIface != null) {
                            NetInterface outIf = fw.interfaces.get(nat.outIface);
                            if (outIf != null) translated = outIf.ip;
                        }
                        if (translated != null && !translated.isBlank()) {
                            currentSrcIp = translated;
                            break;
                        }
                    }
                }
            }
        }
        return new TransitOutcome(currentSrcIp, null);
    }

    public String evaluateFirewall(List<FirewallRule> rules, String srcIp, String dstIp, int port, String proto) {
        for (FirewallRule rule : rules) {
            boolean portMatch = rule.port == 0 || rule.port == port;
            boolean protoMatch = "ANY".equalsIgnoreCase(rule.protocol) || rule.protocol.equalsIgnoreCase(proto);
            boolean srcMatch = IpCidrUtils.matchesCidr(srcIp, rule.sourceCidr);
            boolean dstMatch = IpCidrUtils.matchesCidr(dstIp, rule.dstCidr);
            if (portMatch && protoMatch && srcMatch && dstMatch) {
                return rule.action;
            }
        }
        return "ALLOW";
    }

    public String assignDhcpLease(DhcpPool pool, String mac) {
        if (pool == null || mac == null || mac.isBlank()
                || !IpCidrUtils.isIpv4(pool.rangeStart) || !IpCidrUtils.isIpv4(pool.rangeEnd)) {
            return null;
        }
        if (pool.leases == null) {
            pool.leases = new LinkedHashMap<>();
        }
        if (pool.leases.containsKey(mac)) {
            return pool.leases.get(mac);
        }
        long start = IpCidrUtils.ipv4ToLong(pool.rangeStart);
        long end = IpCidrUtils.ipv4ToLong(pool.rangeEnd);
        for (long candidate = start; candidate <= end; candidate++) {
            String ip = IpCidrUtils.longToIpv4(candidate);
            if (!pool.leases.containsValue(ip)) {
                pool.leases.put(mac, ip);
                return ip;
            }
        }
        return null;
    }
}
