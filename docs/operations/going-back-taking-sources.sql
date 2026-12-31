-- Going back from 0.2.16 to 0.2.15 (task 28.8): take the bots' own checkbox of new sources out of the stored settings that hold it.
--
-- 0.2.15 does not know the setting `outlets.addByItself`, and its schema refuses a field it does not know. Every bot that 0.2.16 saved after the checkbox was made holds the
-- field (on or off), so a bot whose newest version, draft or public snapshot holds it is UNREADABLE there: it is left out of the schedules and the runs, its page says that
-- its settings cannot be read, and a public bot leaves the library until its user updates it (I-179). Nothing is guessed and nothing is overwritten, so running this BEFORE
-- 0.2.15 starts brings the bots back. It is run by the owner, who holds the write access of the database.
--
-- What it does: the key `addByItself` is taken out of `outlets` in every version, draft and public snapshot. Nothing else is changed, no row is deleted, and a row that has
-- no such key is not touched. What it cannot keep: a bot whose user switched the checkbox OFF takes new sources by itself again in 0.2.15, which has no such switch; and
-- the snapshot's fingerprint (a hash of the settings) stays while the fingerprint of each version is computed again without the field, so a bot that was public may look "changed" to its user and the runs of the affected versions leave its public history, until the user updates it in the library. The service's own switch and the
-- sites that a user took off a bot live in two tables (`outlet_settings`, `bot_dismissed_outlets`) that 0.2.15 does not read, and they stay.
-- The statements are idempotent: run again, they change nothing. Run them in one transaction, and read the count of each.
--
-- Tested on a real PostgreSQL by `packages/modules/test/integration/taking-sources-going-back.test.ts`, which runs this very file.

BEGIN;

-- Every version of every bot: the older versions too, so that a history that is read by 0.2.15 never meets the field.
UPDATE bot_versions
SET configuration = configuration #- '{sources,outlets,addByItself}'
WHERE jsonb_exists(configuration #> '{sources,outlets}', 'addByItself');

-- The draft of each bot (the same shape of settings).
UPDATE bot_drafts
SET configuration = configuration #- '{sources,outlets,addByItself}'
WHERE jsonb_exists(configuration #> '{sources,outlets}', 'addByItself');

-- The public snapshots (what the bots library keeps of a public bot): the settings of a snapshot hold the bot's sources under `sources`. The fingerprint is not changed here.
UPDATE bot_snapshots
SET settings = settings #- '{sources,outlets,addByItself}'
WHERE jsonb_exists(settings #> '{sources,outlets}', 'addByItself');

COMMIT;
