-- Activate only after the archive worker and admin/accounting readers are deployed.
-- UTC Monday 00:00 = Monday 03:00 Europe/Istanbul.
SELECT cron.schedule('if-sigorta-weekly-cancelled-archives','0 0 * * 1',
 $$SELECT public.queue_weekly_cancelled_archives();$$);
-- Drain/retry only the weekly candidate queue; newly cancelled requests wait for Monday.
SELECT cron.schedule('if-sigorta-cancelled-archive-worker','*/10 * * * *',
 $$SELECT public.dispatch_cancelled_archives();$$);
