import { test } from "@playwright/test";

// Only counters reach the reporter. A shared helper used as setup for another
// story does not prove that the latter exercised its own database assertion.
export function observe(signal: "calls" | "pat" | "session" | "protocol" | number) {
  const info = test.info();
  if (typeof signal === "number" && !info.title.startsWith("L" + signal + " (")) return;
  info.annotations.push({ type: "m9-" + (typeof signal === "number" ? "common" : signal) });
}

// Count the intended tool for each story. A successful setup read or a
// different tool cannot make a REST-only implementation pass.
const intent: Record<string, string> = {
  L5: "get_context",
  L6: "find_people",
  L7: "find_issues",
  L8: "get_issue",
  L9: "batch_update_issues",
  L10: "create_issue",
  L11: "update_issue",
  L12: "discuss_issue",
  L13: "relate_issues",
  L14: "archive_or_delete_issue",
  L15: "submit_intake",
  L16: "triage_intake",
  L17: "manage_drafts",
  L18: "transfer_cycle",
  L19: "update_notifications",
  L20: "use_view",
  L21: "attach_file",
  L22: "start_project",
  L23: "manage_project",
  L24: "manage_workspace",
  L25: "manage_members",
  L26: "manage_webhook",
  L27: "get_operation",
};

export function observedCall(name: string) {
  const story = test.info().title.split(" ")[0]!;
  if (intent[story] === name) observe("calls");
}
