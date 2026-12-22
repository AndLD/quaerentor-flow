-- The setup reminder is sent by Telegram alone, and until now the website's switch ruled it (I-143). Telegram has choices of its own now: what a
-- person chose for the website about the reminder (the event, or the account group it belongs to) is copied to Telegram, so that who switched the
-- reminder off keeps it off.
INSERT INTO "notification_choices" ("user_id", "channel", "scope", "target", "enabled")
SELECT "user_id", 'telegram', "scope", "target", "enabled"
FROM "notification_choices"
WHERE "channel" = 'app'
  AND (("scope" = 'event' AND "target" = 'account.setup_reminder') OR ("scope" = 'group' AND "target" = 'account'))
ON CONFLICT DO NOTHING;
