CREATE TEMP TABLE browser_tool_merge (old_key TEXT PRIMARY KEY, new_key TEXT NOT NULL);
INSERT INTO browser_tool_merge VALUES
    ('browser.find', 'browser.read_page'),
    ('browser.wait', 'browser.read_page'),
    ('browser.select_tab', 'browser.tabs');

UPDATE tool AS target SET tier = CASE
    WHEN target.tier = 'off' OR EXISTS (
        SELECT 1 FROM browser_tool_merge AS merge JOIN tool AS retired ON retired.key = merge.old_key
        WHERE merge.new_key = target.key AND retired.source = 'builtin'
          AND (retired.tier = 'off' OR NOT retired.enabled)
    ) THEN 'off'
    WHEN target.tier = 'ask' OR EXISTS (
        SELECT 1 FROM browser_tool_merge AS merge JOIN tool AS retired ON retired.key = merge.old_key
        WHERE merge.new_key = target.key AND retired.source = 'builtin' AND retired.tier = 'ask'
    ) THEN 'ask'
    ELSE target.tier END
WHERE target.source = 'builtin' AND target.key IN (SELECT new_key FROM browser_tool_merge);

INSERT INTO access_grant (id, resource_kind, resource, action, decision, scope, owner, granted_by, granted_at)
SELECT lower(hex(randomblob(16))), grant.resource_kind, merge.new_key, grant.action, grant.decision,
    grant.scope, grant.owner, grant.granted_by, grant.granted_at
FROM access_grant AS grant JOIN browser_tool_merge AS merge ON grant.resource = merge.old_key
WHERE grant.resource_kind = 'tool' AND grant.decision != 'allow'
ON CONFLICT DO UPDATE SET decision = CASE
    WHEN access_grant.decision = 'block' OR excluded.decision = 'block' THEN 'block'
    ELSE 'ask' END;

UPDATE tool AS target SET tier = CASE
    WHEN tier = 'off' OR EXISTS (
        SELECT 1 FROM access_grant WHERE resource_kind = 'tool' AND resource = target.key
          AND action = 'global' AND owner IS NULL AND decision = 'block'
    ) THEN 'off'
    WHEN tier = 'ask' OR EXISTS (
        SELECT 1 FROM access_grant WHERE resource_kind = 'tool' AND resource = target.key
          AND action = 'global' AND owner IS NULL AND decision = 'ask'
    ) THEN 'ask'
    ELSE tier END
WHERE target.source = 'builtin' AND target.key IN (SELECT new_key FROM browser_tool_merge);

DELETE FROM access_grant WHERE resource_kind = 'tool' AND resource IN (SELECT old_key FROM browser_tool_merge);
DELETE FROM tool WHERE source = 'builtin' AND key IN (SELECT old_key FROM browser_tool_merge);
DROP TABLE browser_tool_merge;
