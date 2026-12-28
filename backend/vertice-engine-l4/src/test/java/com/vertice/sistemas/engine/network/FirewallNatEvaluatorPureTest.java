package com.vertice.sistemas.engine.network;

import com.vertice.sistemas.model.DeviceModel.DhcpPool;
import com.vertice.sistemas.model.DeviceModel.FirewallRule;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class FirewallNatEvaluatorPureTest {

    @Test
    void aclEvaluationAndDhcpLeaseAssignmentWork() {
        FirewallNatEvaluator eval = new FirewallNatEvaluator((dev, f, l) -> {});
        List<FirewallRule> rules = List.of(
                new FirewallRule("FW-1", "DENY", "10.0.10.0/27", 22, "tcp"),
                new FirewallRule("FW-2", "ALLOW", "10.0.10.0/27", 443, "tcp")
        );
        assertEquals("DENY", eval.evaluateFirewall(rules, "10.0.10.12", "203.0.113.1", 22, "tcp"));
        assertEquals("ALLOW", eval.evaluateFirewall(rules, "10.0.10.12", "203.0.113.1", 443, "tcp"));

        DhcpPool pool = new DhcpPool("P10", 10, "10.0.10.0/27", "10.0.10.10", "10.0.10.12", "10.0.10.1", "10.0.100.1");
        assertEquals("10.0.10.10", eval.assignDhcpLease(pool, "aa:bb:cc:dd:ee:01"));
        assertEquals("10.0.10.11", eval.assignDhcpLease(pool, "aa:bb:cc:dd:ee:02"));
        assertEquals("10.0.10.10", eval.assignDhcpLease(pool, "aa:bb:cc:dd:ee:01"));
    }
}
