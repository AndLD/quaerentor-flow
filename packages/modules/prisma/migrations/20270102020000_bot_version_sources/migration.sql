-- I-202: a version of a bot says who made it (the user, an admin, or the service by itself), and the sources that stand beside its settings (the sites of the
-- bot, chosen or found, and the feeds its user keeps private), which it changed. The settings that a version stores get no new field, since 0.2.7 refuses one
-- that it does not know: 0.2.7 ignores the four columns, never reads them, and goes on to save versions without them (their defaults are the user, none, none).

-- AlterTable
ALTER TABLE "bot_versions" ADD COLUMN     "author" TEXT NOT NULL DEFAULT 'user',
ADD COLUMN     "sources" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "changes" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "sources_change" JSONB;

-- The sites that a bot has now become part of its current version (the older ones are not known, and stay empty)
UPDATE "bot_versions" v SET "sources" = coalesce((
  SELECT jsonb_agg(jsonb_build_object('kind', e.kind, 'address', e.address, 'private', (u.private OR e.visibility = 'private')) ORDER BY e.kind COLLATE "C", e.address COLLATE "C")
  FROM "library_uses" u JOIN "library_entries" e ON e.id = u.entry_id
  WHERE u.bot_id = v.bot_id AND (
    e.kind IN ('outlet', 'domain')
    OR (
      e.kind = 'feed' AND (u.private OR e.visibility = 'private')
      AND jsonb_path_exists(
        v.configuration,
        '$.sources.sources[*].feeds[*] ? (@.domain == $host)',
        jsonb_build_object('host', lower(regexp_replace(coalesce(substring(e.address from '^[a-zA-Z]+://([^/?#:]+)'), ''), '^www\.', '')))
      )
    )
  )
), '[]'::jsonb)
FROM "bots" b WHERE b.id = v.bot_id AND v.version = b.version;

-- The fingerprint of a snapshot says the sources too: it is made again from the version the snapshot was made of
UPDATE "bot_snapshots" s SET "fingerprint" = md5(jsonb_build_object('description', v.configuration->'description', 'language', v.configuration->'language', 'timeZone', v.configuration->'timeZone', 'topics', v.configuration->'topics', 'include', v.configuration->'include', 'exclude', v.configuration->'exclude', 'languageNotes', v.configuration->'languageNotes', 'sources', v.configuration->'sources', 'schedule', v.configuration->'schedule', 'lookBackHours', v.configuration->'lookBackHours', 'itemLimit', v.configuration->'itemLimit', 'retention', v.configuration->'retention', 'templates', (select coalesce(jsonb_agg(jsonb_build_object('network', d->'network', 'template', d->'template')), '[]'::jsonb) from jsonb_array_elements(coalesce(v.configuration->'destinations', '[]'::jsonb)) as d), 'sites', coalesce(v.sources, '[]'::jsonb))::text)
FROM "bot_versions" v WHERE v.bot_id = s.bot_id AND v.version = s.bot_version;
