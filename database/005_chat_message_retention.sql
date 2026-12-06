BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE INDEX IF NOT EXISTS idx_chat_messages_created_at
    ON chat_messages (created_at);

DELETE FROM chat_messages
WHERE created_at <= NOW() - INTERVAL '7 days';

DO $$
DECLARE
    existing_job RECORD;
BEGIN
    FOR existing_job IN
        SELECT jobid
        FROM cron.job
        WHERE jobname = 'onboardqr-chat-message-retention'
    LOOP
        PERFORM cron.unschedule(existing_job.jobid);
    END LOOP;

    PERFORM cron.schedule(
        'onboardqr-chat-message-retention',
        '* * * * *',
        $job$
            DELETE FROM public.chat_messages
            WHERE created_at <= NOW() - INTERVAL '7 days';
        $job$
    );
END $$;

COMMIT;
