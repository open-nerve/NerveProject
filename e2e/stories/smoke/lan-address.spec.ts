/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { NetworkInterfaceInfo } from "node:os";

import { expect, test } from "@playwright/test";

import { lanAddress } from "../../fixtures/lan-address";

/** One IPv4 entry as os.networkInterfaces() reports it. */
function ipv4(address: string, internal = false): NetworkInterfaceInfo {
  return {
    address,
    netmask: "255.255.255.0",
    family: "IPv4",
    mac: "00:00:00:00:00:00",
    internal,
    cidr: `${address}/24`,
  };
}

const loopback = { lo0: [ipv4("127.0.0.1", true)] };

test("LAN address passes over tunnel interfaces and the proxy fake-IP range, not the addresses just beyond it", () => {
  expect(
    lanAddress({
      ...loopback,
      utun3: [ipv4("10.8.0.2")],
      eth9: [ipv4("198.19.255.254")],
      en0: [ipv4("192.168.1.20")],
    })
  ).toBe("192.168.1.20");
  expect(lanAddress({ ...loopback, en1: [ipv4("198.20.0.1")] })).toBe("198.20.0.1");
});

test("LAN address refuses a machine whose only non-loopback IPv4 is the proxy TUN, naming it", () => {
  expect(() => lanAddress({ ...loopback, utun1024: [ipv4("198.18.0.1")] })).toThrow(/utun1024 198\.18\.0\.1/);
});

test("LAN address takes NERVE_E2E_LAN_ADDRESS when it is one of this machine's addresses", () => {
  const interfaces = { ...loopback, en0: [ipv4("10.0.0.5")], en7: [ipv4("192.168.1.20")] };
  expect(lanAddress(interfaces)).toBe("10.0.0.5");
  expect(lanAddress(interfaces, "192.168.1.20")).toBe("192.168.1.20");
});

test("LAN address refuses a NERVE_E2E_LAN_ADDRESS this machine does not have, listing the candidates", () => {
  expect(() => lanAddress({ ...loopback, en0: [ipv4("192.168.1.20")] }, "10.9.9.9")).toThrow(
    /10\.9\.9\.9.*en0 192\.168\.1\.20/
  );
});
