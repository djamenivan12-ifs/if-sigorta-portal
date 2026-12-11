const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isSmartMailId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export function paymentReviewPath(eventId: string): string {
  if (!isSmartMailId(eventId)) throw new Error("Identifiant de notification invalide.");
  return "/admin/confirmation-paiement/" + eventId;
}

export function safePaymentReturn(value: string | null): string | null {
  const prefix = "/admin/confirmation-paiement/";
  return value?.startsWith(prefix) && isSmartMailId(value.slice(prefix.length)) ? value : null;
}

export function receiptOperationKey(requestId: string, eventKey: string): string | null {
  const prefix = requestId + ":receipt:";
  return isSmartMailId(requestId) && eventKey.startsWith(prefix) && eventKey.length > prefix.length
    ? eventKey.slice(requestId.length + 1) : null;
}
