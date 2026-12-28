package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.DnsRecord;
import com.vertice.sistemas.model.DeviceModel.ServiceState;
import com.vertice.sistemas.model.DeviceModel.WorldState;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Pure Layer-7 DNS resolver supporting A and CNAME chains with loop protection and 53/udp checks.
 */
public final class DnsResolver {

    private DnsResolver() {}

    public static boolean isDnsServiceAvailable(DeviceState dnsDev) {
        if (dnsDev.services == null || dnsDev.services.isEmpty()) return true;
        List<ServiceState> dnsServices = dnsDev.services.values().stream()
                .filter(s -> s.port == 53
                        || "dns".equalsIgnoreCase(s.name)
                        || "named".equalsIgnoreCase(s.name)
                        || "dnsmasq".equalsIgnoreCase(s.name)
                        || "unbound".equalsIgnoreCase(s.name))
                .toList();
        if (dnsServices.isEmpty()) return true;
        return dnsServices.stream().anyMatch(s -> s.active);
    }

    public static String resolveDns(WorldState state, String domain) {
        String current = domain;
        Set<String> visited = new HashSet<>();
        for (int depth = 0; depth < 5 && current != null; depth++) {
            final String lookup = current;
            if (!visited.add(lookup.toLowerCase())) {
                return null;
            }
            DnsRecord match = state.dnsRecords.stream()
                    .filter(r -> r.domain != null && r.domain.equalsIgnoreCase(lookup))
                    .findFirst()
                    .orElse(null);
            if (match == null) return null;
            if ("CNAME".equalsIgnoreCase(match.type) && match.target != null && !match.target.isBlank()) {
                current = match.target.trim();
                continue;
            }
            return match.ip;
        }
        return null;
    }
}
