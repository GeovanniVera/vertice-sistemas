package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.DnsRecord;
import com.vertice.sistemas.model.DeviceModel.ServiceState;
import com.vertice.sistemas.model.DeviceModel.TraceResult;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class Layers5To7PureTest {

    @Test
    void dnsCnameAndTlsValidationWork() {
        WorldState state = new WorldState();
        DnsRecord cname = new DnsRecord("portal.vertice.local", null);
        cname.type = "CNAME";
        cname.target = "srv-04.vertice.local";
        state.dnsRecords.add(cname);
        state.dnsRecords.add(new DnsRecord("srv-04.vertice.local", "10.0.100.10"));

        assertEquals("10.0.100.10", DnsResolver.resolveDns(state, "portal.vertice.local"));

        DeviceState dst = new DeviceState();
        dst.deviceId = "SRV-04";
        ServiceState https = new ServiceState("nginx-tls", 443, "tcp", true, 64);
        https.tlsEnabled = false;

        SessionAndTlsEvaluator l56 = new SessionAndTlsEvaluator(null);
        TraceResult err = l56.validateTlsIfHttps(dst, https, "10.0.100.10", List.of("SRV-04"), 443);
        assertNotNull(err);
        assertEquals("TLS_HANDSHAKE_FAIL", err.statusCode());

        https.tlsEnabled = true;
        https.certValid = true;
        assertNull(l56.validateTlsIfHttps(dst, https, "10.0.100.10", List.of("SRV-04"), 443));
    }
}
