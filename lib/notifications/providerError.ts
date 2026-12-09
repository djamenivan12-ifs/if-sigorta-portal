export class ProviderError extends Error {
 constructor(public provider: "Meta"|"Resend", public code: string|number) {
  super(`${provider} a refusé l’envoi (code ${String(code).replace(/[^a-zA-Z0-9_-]/g, "").slice(0,80)}).`);
 }
}
export function notificationFailure(error: unknown) {
 return error instanceof ProviderError ? error.message : "Envoi non confirmé : connexion interrompue, réponse incomplète ou configuration absente. Vérifier avant de relancer.";
}
