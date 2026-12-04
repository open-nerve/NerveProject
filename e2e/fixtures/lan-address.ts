/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { NetworkInterfaceInfo } from "node:os";

/** Interfaces a proxy or VPN tunnels through: macOS names them utun<n>, Linux tun<n>. */
const tunnelInterface = /^u?tun/;

/** A non-loopback IPv4 address of this machine, with why the LAN fixture passes it over (empty: usable). */
interface Candidate {
  name: string;
  address: string;
  skipped: string[];
}

/** Whether address lies in 198.18.0.0/15, the block proxies hand out as fake IPs behind their TUN. */
function fakeIP(address: string): boolean {
  const [first, second] = address.split(".").map(Number);
  return first === 198 && (second === 18 || second === 19);
}

function candidates(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>): Candidate[] {
  return Object.entries(interfaces).flatMap(([name, entries = []]) =>
    entries
      .filter((entry) => !entry.internal && entry.family === "IPv4")
      .map(({ address }) => {
        const skipped: string[] = [];
        if (tunnelInterface.test(name)) skipped.push("tunnel interface");
        if (fakeIP(address)) skipped.push("proxy fake-IP range 198.18.0.0/15");
        return { name, address, skipped };
      })
  );
}

function listed(all: Candidate[]): string {
  if (all.length === 0) return "none (no non-loopback IPv4 address)";
  return all
    .map(({ name, address, skipped }) => `${name} ${address}${skipped.length > 0 ? ` (${skipped.join(", ")})` : ""}`)
    .join("; ");
}

/**
 * The address C8/C12 serve nerve on as a real LAN HTTP origin. override (NERVE_E2E_LAN_ADDRESS) wins when given and
 * must be one of this machine's non-loopback IPv4 addresses. Otherwise the first of them that is neither on a tunnel
 * interface nor in the proxy fake-IP range: the proxy captures this machine's own connections to such an address, so
 * nerve never answers /readyz there. A VPN's real address on a utun is passed over too; select it through override.
 * Throws with every candidate and why it was passed over, rather than falling back to a tunnel.
 */
export function lanAddress(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>, override?: string): string {
  const all = candidates(interfaces);
  if (override) {
    if (all.some(({ address }) => address === override)) return override;
    throw new Error(
      `NERVE_E2E_LAN_ADDRESS=${override} is not a non-loopback IPv4 address of this machine; candidates: ${listed(all)}`
    );
  }
  const usable = all.find(({ skipped }) => skipped.length === 0);
  if (!usable)
    throw new Error(
      `no LAN IPv4 address for C8/C12 outside tunnel interfaces and the proxy fake-IP range; set NERVE_E2E_LAN_ADDRESS to one of the candidates: ${listed(all)}`
    );
  return usable.address;
}
