BEGIN;

ALTER TABLE chat_conversations
    ADD COLUMN IF NOT EXISTS visitor_session_id VARCHAR(128);

CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_conversations_visitor_session
    ON chat_conversations (group_id, visitor_session_id)
    WHERE visitor_session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_conversations_created_at
    ON chat_conversations (created_at);

CREATE EXTENSION IF NOT EXISTS pg_cron;

DO $$
DECLARE
    existing_job RECORD;
BEGIN
    FOR existing_job IN
        SELECT jobid
        FROM cron.job
        WHERE jobname IN (
            'onboardqr-chat-message-retention',
            'onboardqr-chat-conversation-retention'
        )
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

    PERFORM cron.schedule(
        'onboardqr-chat-conversation-retention',
        '* * * * *',
        $job$
            DELETE FROM public.chat_conversations
            WHERE created_at <= NOW() - INTERVAL '7 days';
        $job$
    );
END $$;

COMMIT;
