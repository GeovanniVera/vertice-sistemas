package com.vertice.sistemas.engine.network;

/**
 * Pure IPv4 and CIDR arithmetic helpers shared across L2/L3/L4 engines and CLI interpreters.
 */
public final class IpCidrUtils {

    private IpCidrUtils() {}

    public static boolean isIpv4(String s) {
        return s != null && s.matches("^\\d{1,3}(\\.\\d{1,3}){3}$");
    }

    public static boolean isValidIpv4(String ip) {
        if (!isIpv4(ip)) return false;
        for (String octet : ip.split("\\.")) {
            int val = Integer.parseInt(octet);
            if (val < 0 || val > 255) return false;
        }
        return true;
    }

    public static long ipv4ToLong(String ip) {
        String[] p = ip.split("\\.");
        return ((Long.parseLong(p[0]) & 0xFFL) << 24)
                | ((Long.parseLong(p[1]) & 0xFFL) << 16)
                | ((Long.parseLong(p[2]) & 0xFFL) << 8)
                | (Long.parseLong(p[3]) & 0xFFL);
    }

    public static String longToIpv4(long val) {
        return ((val >> 24) & 0xFF) + "." + ((val >> 16) & 0xFF) + "." + ((val >> 8) & 0xFF) + "." + (val & 0xFF);
    }

    public static int maskToCidr(String mask) {
        if (!isValidIpv4(mask)) return 24;
        return Long.bitCount(ipv4ToLong(mask));
    }

    public static String cidrToMask(int cidr) {
        long m = cidr == 0 ? 0L : (0xFFFFFFFFL << (32 - cidr)) & 0xFFFFFFFFL;
        return longToIpv4(m);
    }

    public static String networkAddress(String ip, String mask) {
        if (!isValidIpv4(ip)) return "0.0.0.0";
        long m = isValidIpv4(mask) ? ipv4ToLong(mask) : ipv4ToLong("255.255.255.0");
        return longToIpv4(ipv4ToLong(ip) & m);
    }

    public static boolean sameSubnet(String ipA, String ipB, String subnetMask) {
        if (!isIpv4(ipA) || !isIpv4(ipB)) return false;
        String maskStr = isIpv4(subnetMask) ? subnetMask : "255.255.255.0";
        long mask = ipv4ToLong(maskStr);
        return (ipv4ToLong(ipA) & mask) == (ipv4ToLong(ipB) & mask);
    }

    public static boolean subnetsOverlap(String ipA, String maskA, String ipB, String maskB) {
        long a = ipv4ToLong(ipA);
        long ma = ipv4ToLong(maskA);
        long b = ipv4ToLong(ipB);
        long mb = ipv4ToLong(maskB);
        long shorterMask = Long.bitCount(ma) <= Long.bitCount(mb) ? ma : mb;
        return (a & shorterMask) == (b & shorterMask);
    }

    public static boolean matchesCidr(String ip, String cidr) {
        if (cidr == null || cidr.isBlank() || "ANY".equalsIgnoreCase(cidr) || "0.0.0.0/0".equals(cidr)) return true;
        if (ip == null || !isIpv4(ip)) return false;
        int slash = cidr.indexOf('/');
        if (slash > 0) {
            String netIp = cidr.substring(0, slash);
            if (!isIpv4(netIp)) return false;
            try {
                int prefix = Integer.parseInt(cidr.substring(slash + 1));
                if (prefix < 0 || prefix > 32) return false;
                long mask = prefix == 0 ? 0L : (~0L << (32 - prefix)) & 0xFFFFFFFFL;
                return (ipv4ToLong(ip) & mask) == (ipv4ToLong(netIp) & mask);
            } catch (NumberFormatException e) {
                return false;
            }
        }
        return cidr.equals(ip);
    }
}
