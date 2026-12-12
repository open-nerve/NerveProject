// The phases of tools/keywords.json's top-level "phase" and of the "until" of an entry that falls due: "M3", "M1/P4" or
// "M1/closeout". Shared by the keyword guard (tools/keywords.mjs) and the parity check (tools/parity.mjs), so both
// compare phases one way (M8 P6 spec §2.5, R9).
export const PHASE_RE = /^M(\d+)(?:\/(?:P(\d+)|(closeout)))?$/;
// the closeout of an M comes after all of its numbered phases
const CLOSEOUT = Number.MAX_SAFE_INTEGER;

// Parses "M3", "M1/P4" or "M1/closeout" into a [milestone, phase] pair — the phase number 0 when absent and
// CLOSEOUT for the closeout — so two phase strings compare lexicographically on that pair.
export function parsePhase(spec) {
  const match = PHASE_RE.exec(spec);
  return [Number(match[1]), match[3] ? CLOSEOUT : match[2] ? Number(match[2]) : 0];
}

export function comparePhase(a, b) {
  return a[0] - b[0] || a[1] - b[1];
}
