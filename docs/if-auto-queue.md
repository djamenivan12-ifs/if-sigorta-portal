# IF AUTO — queue (phase 4)

The queue is deliberately dormant: `worker_ready=false` in SQL and the application worker gate remains false. Do not turn either on in production. The service has no external purchase implementation yet.

When both gates are eventually enabled, a new payment confirmation may create one job for an unassigned direct or partner request. Existing human assignments and historical dossiers are not taken over. A change in the ON/OFF revision invalidates older unclaimed jobs. The payment status remains the existing status; the queue is separate.

Reservations are exclusive, use a database row lock and a unique request ID, and block dossier mutations/deletion until explicit release. No auto-expiry or automatic retry after a reservation. The current release procedure is pre-purchase only: the next migration must add the irreversible purchase/reconciliation state and prevent release whenever purchase is uncertain. Until then no caller should be connected to the external provider. A future worker must also enforce the operational gate immediately before purchase and use a dedicated restricted credential, not expose service credentials.

No live database changes, Skyline access, or real purchase in this phase.
