export const IF_AUTO_CODE = "if_auto";
export const IF_AUTO_NAME = "IF AUTO";
// Phase 3 is a control plane only. Do not remove this gate until the worker,
// exclusive claims and purchase reconciliation have been implemented and tested.
export const IF_AUTO_WORKER_READY = false;

export function isIfAutoOwner(userId: string, configuredOwner: string | undefined): boolean {
  const owner = configuredOwner?.trim();
  return Boolean(owner && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(owner) && owner.toLowerCase() === userId.toLowerCase());
}

export function validIfAutoChange(body: unknown): body is { enabled: boolean; revision: number } {
  if (!body || typeof body !== "object") return false;
  const value = body as Record<string, unknown>;
  return typeof value.enabled === "boolean" && typeof value.revision === "number" && Number.isSafeInteger(value.revision) && value.revision >= 0;
}
