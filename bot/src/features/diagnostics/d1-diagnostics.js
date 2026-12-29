export function sqlIdentifier(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

export async function getD1Diagnostics(request, env, { requireMainInspector, json }) {
  const auth = await requireMainInspector(request, env);
  if (auth.error) return auth.error;
  if (!env.DB) return json({ ok: false, error: "Диагностика D1 недоступна" }, 503);

  // This endpoint deliberately avoids ensureWorldTables(): inventory must not run
  // migrations, create application tables, or clean any records.
  const meta = await env.DB.prepare(`
    SELECT name FROM sqlite_master
    WHERE type='table' AND name NOT LIKE 'sqlite_%'
    ORDER BY name
  `).all();
  const tables = (meta.results || []).map(row => row.name).filter(Boolean);
  const existing = new Set(tables);
  const counts = [];
  const orphanTerritories = [];
  const dataVolumes = [];
  const diagnosticsWarnings = [];

  // Count tables independently: one incompatible/problematic table must not
  // make the entire inventory disappear. This remains read-only and never
  // loads image or other large field contents.
  for (const table of tables) {
    try {
      const result = await env.DB.prepare(
        `SELECT COUNT(*) AS row_count FROM ${sqlIdentifier(table)}`
      ).first();
      counts.push({ table, rows: Number(result?.row_count || 0) });
    } catch (error) {
      // Keep the successful counts and identify only the table that failed.
      diagnosticsWarnings.push({ table, code: "TABLE_COUNT_FAILED" });
    }
  }

  const territoryRelations = [
    "ratings", "inspector_ratings", "comments", "screenshots", "recruitment",
    "city_invites", "city_memberships", "territory_managers", "city_items",
    "city_customization", "city_treasury", "territory_awards", "territory_approval_sessions",
    "manager_change_requests", "gem_spend_log", "achievement_awards", "territory_notification_preferences", "events",
  ];
  for (const table of territoryRelations) {
    if (!existing.has(table)) continue;
    try {
      const quoted = sqlIdentifier(table);
      const countResult = await env.DB.prepare(`SELECT COUNT(*) AS row_count FROM ${quoted} x
        LEFT JOIN territories t ON t.id=x.territory_id
        WHERE x.territory_id IS NOT NULL AND t.id IS NULL`).first();
      const orphanRows = Number(countResult?.row_count || 0);
      if (orphanRows) {
        const sample = await env.DB.prepare(`SELECT DISTINCT x.territory_id AS id FROM ${quoted} x
          LEFT JOIN territories t ON t.id=x.territory_id
          WHERE x.territory_id IS NOT NULL AND t.id IS NULL LIMIT 5`).all();
        const orphan = { table, rows: orphanRows, sampleIds: (sample.results || []).map(row => String(row.id)) };
        const tableColumns = await env.DB.prepare(`PRAGMA table_info(${quoted})`).all();
        const availableColumns = new Set((tableColumns.results || []).map(column => column.name));
        const timestampColumn = ["awarded_at", "created_at", "createdAt", "timestamp"].find(name => availableColumns.has(name));
        if (timestampColumn) {
          const dates = await env.DB.prepare(`SELECT MIN(x.${sqlIdentifier(timestampColumn)}) AS oldest, MAX(x.${sqlIdentifier(timestampColumn)}) AS newest
            FROM ${quoted} x LEFT JOIN territories t ON t.id=x.territory_id
            WHERE x.territory_id IS NOT NULL AND t.id IS NULL`).first();
          orphan.timestampColumn = timestampColumn;
          orphan.oldestTimestamp = dates?.oldest == null ? null : Number(dates.oldest);
          orphan.newestTimestamp = dates?.newest == null ? null : Number(dates.newest);
        }
        orphanTerritories.push(orphan);
      }
    } catch (error) {
      diagnosticsWarnings.push({ table, code: "ORPHAN_CHECK_FAILED" });
    }
  }

  // This table is not part of the current schema inventory. If it exists in a
  // deployed database, report it as a legacy archive candidate rather than
  // using it to excuse orphaned territory records.
  const legacyDeletedTerritoryArchive = { available: false, rows: 0 };
  if (existing.has("deleted_territories")) {
    try {
      const row = await env.DB.prepare(`SELECT COUNT(*) AS row_count FROM deleted_territories`).first();
      legacyDeletedTerritoryArchive.available = true;
      legacyDeletedTerritoryArchive.rows = Number(row?.row_count || 0);
    } catch (error) {
      diagnosticsWarnings.push({ table: "deleted_territories", code: "LEGACY_ARCHIVE_CHECK_FAILED" });
    }
  }

  for (const [table, column] of [["screenshots", "image_data"], ["events", "image_data"], ["customization_items", "image_data"], ["app_settings", "value"]]) {
    if (!existing.has(table)) continue;
    try {
      const cols = await env.DB.prepare(`PRAGMA table_info(${sqlIdentifier(table)})`).all();
      if (!(cols.results || []).some(col => col.name === column)) continue;
      const qColumn = sqlIdentifier(column), qTable = sqlIdentifier(table);
      const size = await env.DB.prepare(`SELECT COALESCE(SUM(LENGTH(${qColumn})),0) AS total_chars, COALESCE(MAX(LENGTH(${qColumn})),0) AS max_chars FROM ${qTable}`).first();
      dataVolumes.push({ table, column, totalCharacters: Number(size?.total_chars || 0), largestValueCharacters: Number(size?.max_chars || 0) });
    } catch (error) {
      diagnosticsWarnings.push({ table, code: "VOLUME_CHECK_FAILED" });
    }
  }

  // Expose app-setting identifiers and safe metadata only. Never select or return value itself.
  const appSettings = [];
  if (existing.has("app_settings")) {
    try {
      const rows = await env.DB.prepare(`
        SELECT key, LENGTH(value) AS value_characters,
          CASE
            WHEN LOWER(SUBSTR(LTRIM(value),1,5))='data:' THEN 'data_url'
            WHEN LOWER(SUBSTR(LTRIM(value),1,8))='https://' OR LOWER(SUBSTR(LTRIM(value),1,7))='http://' THEN 'url'
            WHEN SUBSTR(LTRIM(value),1,1) IN ('{','[') THEN 'json_like'
            ELSE 'text'
          END AS value_kind
        FROM app_settings
        ORDER BY LENGTH(value) DESC
        LIMIT 50
      `).all();
      for (const row of rows.results || []) {
        const key = String(row.key || '');
        // Keys that look credential-related are omitted as a defense-in-depth measure.
        if (/(secret|token|password|private|api.?key|credential)/i.test(key)) continue;
        appSettings.push({
          key,
          valueCharacters: Number(row.value_characters || 0),
          valueKind: String(row.value_kind || 'unknown'),
        });
      }
    } catch (error) {
      diagnosticsWarnings.push({ table: "app_settings", code: "SETTING_METADATA_FAILED" });
    }
  }

  // Event lifecycle details are aggregate/sanitized metadata only. Never return event
  // descriptions, cover bytes, creator Telegram IDs, or idempotency keys.
  let eventLifecycle = { available: false, totalRows: 0, activeRows: 0, inactiveRows: 0, pastRows: 0, overdueForPurgeRows: 0, activeImageCharacters: 0, inactiveImageCharacters: 0, records: [] };
  if (existing.has("events")) {
    try {
      const cols = await env.DB.prepare('PRAGMA table_info("events")').all();
      const names = new Set((cols.results || []).map(col => col.name));
      if (["id", "event_at", "active"].every(name => names.has(name))) {
        const createdColumn = names.has("created_at") ? "created_at" : null;
        const imageColumn = names.has("image_data") ? "image_data" : null;
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        const imageExpr = imageColumn ? "LENGTH(image_data)" : "0";
        const inactiveExpiry = names.has("updated_at") ? "(active=0 AND updated_at<=?) OR event_at<=?" : "event_at<=?";
        const aggregate = await env.DB.prepare(`
          SELECT COUNT(*) AS total_rows,
            SUM(CASE WHEN active=1 THEN 1 ELSE 0 END) AS active_rows,
            SUM(CASE WHEN active<>1 OR active IS NULL THEN 1 ELSE 0 END) AS inactive_rows,
            SUM(CASE WHEN event_at<=? THEN 1 ELSE 0 END) AS past_rows,
            SUM(CASE WHEN ${inactiveExpiry} THEN 1 ELSE 0 END) AS overdue_rows,
            COALESCE(SUM(CASE WHEN active=1 THEN ${imageExpr} ELSE 0 END),0) AS active_image_characters,
            COALESCE(SUM(CASE WHEN active<>1 OR active IS NULL THEN ${imageExpr} ELSE 0 END),0) AS inactive_image_characters
          FROM events
        `).bind(...(names.has("updated_at") ? [Date.now(), cutoff, cutoff] : [Date.now(), cutoff])).first();
        const selected = [sqlIdentifier("id"), sqlIdentifier("event_at"), sqlIdentifier("active")];
        if (createdColumn) selected.push(sqlIdentifier(createdColumn));
        if (imageColumn) selected.push("LENGTH(image_data) AS image_characters");
        const records = await env.DB.prepare(`SELECT ${selected.join(", ")} FROM events ORDER BY ${createdColumn ? sqlIdentifier(createdColumn) : sqlIdentifier("event_at")} DESC LIMIT 100`).all();
        eventLifecycle = {
          available: true,
          totalRows: Number(aggregate?.total_rows || 0),
          activeRows: Number(aggregate?.active_rows || 0),
          inactiveRows: Number(aggregate?.inactive_rows || 0),
          pastRows: Number(aggregate?.past_rows || 0),
          overdueForPurgeRows: Number(aggregate?.overdue_rows || 0),
          activeImageCharacters: Number(aggregate?.active_image_characters || 0),
          inactiveImageCharacters: Number(aggregate?.inactive_image_characters || 0),
          records: (records.results || []).map(row => ({
            id: String(row.id || ""),
            eventAt: Number(row.event_at || 0),
            active: Number(row.active || 0) === 1,
            ...(createdColumn ? { createdAt: Number(row.created_at || 0) } : {}),
            imageCharacters: imageColumn ? Number(row.image_characters || 0) : 0,
            hasImage: imageColumn ? Number(row.image_characters || 0) > 0 : false,
          })),
        };
      }
    } catch (error) {
      diagnosticsWarnings.push({ table: "events", code: "EVENT_LIFECYCLE_CHECK_FAILED" });
    }
  }

  let eventCreateRequests = { available: false, totalRows: 0, byStatus: {}, olderThan30Days: 0, completedWithoutEvent: 0, oldestCreatedAt: null, newestCreatedAt: null };
  if (existing.has("event_create_requests")) {
    try {
      const cols = await env.DB.prepare('PRAGMA table_info("event_create_requests")').all();
      const names = new Set((cols.results || []).map(col => col.name));
      if (["event_id", "status", "created_at"].every(name => names.has(name))) {
        const grouped = await env.DB.prepare('SELECT status, COUNT(*) AS row_count FROM event_create_requests GROUP BY status').all();
        const age = await env.DB.prepare(`
          SELECT COUNT(*) AS total_rows,
            SUM(CASE WHEN created_at<? THEN 1 ELSE 0 END) AS older_rows,
            SUM(CASE WHEN status='completed' AND NOT EXISTS(SELECT 1 FROM events e WHERE e.id=event_create_requests.event_id) THEN 1 ELSE 0 END) AS completed_missing_event,
            MIN(created_at) AS oldest_created_at, MAX(created_at) AS newest_created_at
          FROM event_create_requests
        `).bind(Date.now() - 30 * 24 * 60 * 60 * 1000).first();
        eventCreateRequests = {
          available: true,
          totalRows: Number(age?.total_rows || 0),
          byStatus: Object.fromEntries((grouped.results || []).map(row => [String(row.status || "null"), Number(row.row_count || 0)])),
          olderThan30Days: Number(age?.older_rows || 0),
          completedWithoutEvent: Number(age?.completed_missing_event || 0),
          oldestCreatedAt: age?.oldest_created_at == null ? null : Number(age.oldest_created_at),
          newestCreatedAt: age?.newest_created_at == null ? null : Number(age.newest_created_at),
        };
      }
    } catch (error) {
      diagnosticsWarnings.push({ table: "event_create_requests", code: "REQUEST_LIFECYCLE_CHECK_FAILED" });
    }
  }

  let screenshotMediaLifecycle = { available: false, totalRows: 0, byKind: {}, orphanScreenshotRows: 0 };
  if (existing.has("screenshot_media_messages")) {
    try {
      const cols = await env.DB.prepare('PRAGMA table_info("screenshot_media_messages")').all();
      const names = new Set((cols.results || []).map(col => col.name));
      if (["screenshot_id","chat_id","message_id","kind","created_at"].every(name=>names.has(name))) {
        const rows = await env.DB.prepare(`
          SELECT kind,COUNT(*) AS row_count,
            SUM(CASE WHEN NOT EXISTS(SELECT 1 FROM screenshots s WHERE s.id=m.screenshot_id) THEN 1 ELSE 0 END) AS orphan_rows
          FROM screenshot_media_messages m GROUP BY kind
        `).all();
        const byKind = Object.fromEntries((rows.results || []).map(row=>[String(row.kind||"unknown"),{
          rows:Number(row.row_count||0),
          orphanScreenshotRows:Number(row.orphan_rows||0),
        }]));
        screenshotMediaLifecycle = {
          available:true,
          totalRows:Object.values(byKind).reduce((sum,item)=>sum+item.rows,0),
          orphanScreenshotRows:Object.values(byKind).reduce((sum,item)=>sum+item.orphanScreenshotRows,0),
          byKind,
        };
      }
    } catch (error) {
      diagnosticsWarnings.push({table:"screenshot_media_messages",code:"SCREENSHOT_MEDIA_LIFECYCLE_CHECK_FAILED"});
    }
  }

  let screenshotLifecycle = { available: false, byStatus: {} };
  if (existing.has("screenshots")) {
    try {
      const cols = await env.DB.prepare('PRAGMA table_info("screenshots")').all();
      const names = new Set((cols.results || []).map(col => col.name));
      if (names.has("status")) {
        const createdExpr = names.has("created_at") ? "MIN(created_at) AS oldest_created_at, MAX(created_at) AS newest_created_at" : "NULL AS oldest_created_at, NULL AS newest_created_at";
        const imageExpr = names.has("image_data") ? "COALESCE(SUM(LENGTH(image_data)),0)" : "0";
        const fileExpr = names.has("file_id") ? "SUM(CASE WHEN COALESCE(file_id,'')<>'' THEN 1 ELSE 0 END)" : "0";
        const rows = await env.DB.prepare(`SELECT status, COUNT(*) AS row_count, ${imageExpr} AS image_characters,
          ${fileExpr} AS telegram_file_id_rows, ${createdExpr}
          FROM screenshots GROUP BY status`).all();
        screenshotLifecycle = {
          available: true,
          byStatus: Object.fromEntries((rows.results || []).map(row => [String(row.status || "null"), {
            rows: Number(row.row_count || 0),
            imageCharacters: Number(row.image_characters || 0),
            telegramFileIdRows: Number(row.telegram_file_id_rows || 0),
            oldestCreatedAt: row.oldest_created_at == null ? null : Number(row.oldest_created_at),
            newestCreatedAt: row.newest_created_at == null ? null : Number(row.newest_created_at),
          }])),
        };
      }
    } catch (error) {
      diagnosticsWarnings.push({ table: "screenshots", code: "SCREENSHOT_LIFECYCLE_CHECK_FAILED" });
    }
  }

  // Distinguish current Telegram-backed screenshot references from legacy inline
  // image payloads. The query reads lengths/counts only, never image contents.
  let screenshotStorage = [];
  if (existing.has("screenshots")) {
    try {
      const cols = await env.DB.prepare(`PRAGMA table_info("screenshots")`).all();
      const names = new Set((cols.results || []).map(col => col.name));
      if (names.has("file_id") && names.has("image_data")) {
        const rows = await env.DB.prepare(`
          SELECT CASE
            WHEN COALESCE(file_id,'')<>'' AND COALESCE(image_data,'')<>'' THEN 'both'
            WHEN COALESCE(file_id,'')<>'' THEN 'telegram_file_id'
            WHEN COALESCE(image_data,'')<>'' THEN 'legacy_image_data'
            ELSE 'missing_reference'
          END AS storage_mode,
          COUNT(*) AS rows,
          COALESCE(SUM(LENGTH(image_data)),0) AS image_characters
          FROM screenshots GROUP BY storage_mode ORDER BY storage_mode
        `).all();
        screenshotStorage = (rows.results || []).map(row => ({
          storageMode: String(row.storage_mode || 'unknown'),
          rows: Number(row.rows || 0),
          imageCharacters: Number(row.image_characters || 0),
        }));
      }
    } catch (error) {
      diagnosticsWarnings.push({ table: "screenshots", code: "STORAGE_MODE_CHECK_FAILED" });
    }
  }

  // Index inventory is descriptive only; it does not claim that every index is
  // useful or that a query is fast. Physical database bytes are not inferred
  // from text lengths or index counts.
  const indexInventory = [];
  let indexCount = 0;
  for (const table of tables) {
    try {
      const indexes = await env.DB.prepare(`PRAGMA index_list(${sqlIdentifier(table)})`).all();
      for (const index of indexes.results || []) {
        const indexName = String(index.name || '');
        let columns = [];
        try {
          const info = await env.DB.prepare(`PRAGMA index_info(${sqlIdentifier(indexName)})`).all();
          columns = (info.results || []).map(column => String(column.name || '')).filter(Boolean);
        } catch {
          diagnosticsWarnings.push({ table, code: "INDEX_COLUMN_CHECK_FAILED" });
        }
        indexInventory.push({
          table,
          name: indexName,
          unique: Number(index.unique || 0) === 1,
          origin: String(index.origin || 'unknown'),
          columns,
        });
        indexCount += 1;
      }
    } catch (error) {
      diagnosticsWarnings.push({ table, code: "INDEX_CHECK_FAILED" });
    }
  }

  const extraOrphans = [];
  const relationChecks = [
    { table: "comment_replies", sql: `SELECT COUNT(*) AS row_count FROM comment_replies r LEFT JOIN comments c ON c.id=r.comment_id WHERE c.id IS NULL`, sample: `SELECT r.comment_id AS id FROM comment_replies r LEFT JOIN comments c ON c.id=r.comment_id WHERE c.id IS NULL LIMIT 5` },
    { table: "comment_replies_on_orphan_comments", requires: ["comment_replies", "comments", "territories"], sql: `SELECT COUNT(*) AS row_count FROM comment_replies r JOIN comments c ON c.id=r.comment_id LEFT JOIN territories t ON t.id=c.territory_id WHERE t.id IS NULL`, sample: `SELECT r.comment_id AS id FROM comment_replies r JOIN comments c ON c.id=r.comment_id LEFT JOIN territories t ON t.id=c.territory_id WHERE t.id IS NULL LIMIT 5` },
    { table: "manager_change_votes", sql: `SELECT COUNT(*) AS row_count FROM manager_change_votes v LEFT JOIN manager_change_requests r ON r.id=v.request_id WHERE r.id IS NULL`, sample: `SELECT v.request_id AS id FROM manager_change_votes v LEFT JOIN manager_change_requests r ON r.id=v.request_id WHERE r.id IS NULL LIMIT 5` },
    { table: "user_items", sql: `SELECT COUNT(*) AS row_count FROM user_items u LEFT JOIN customization_items i ON i.id=u.item_id WHERE i.id IS NULL`, sample: `SELECT u.item_id AS id FROM user_items u LEFT JOIN customization_items i ON i.id=u.item_id WHERE i.id IS NULL LIMIT 5` },
    { table: "city_items", requires: ["customization_items"], sql: `SELECT COUNT(*) AS row_count FROM city_items ci LEFT JOIN customization_items i ON i.id=ci.item_id WHERE i.id IS NULL`, sample: `SELECT ci.item_id AS id FROM city_items ci LEFT JOIN customization_items i ON i.id=ci.item_id WHERE i.id IS NULL LIMIT 5` },
    { table: "city_customization", requires: ["customization_items"], sql: `SELECT COUNT(*) AS row_count FROM city_customization cc LEFT JOIN customization_items mi ON mi.id=cc.marker_item_id WHERE cc.marker_item_id IS NOT NULL AND mi.id IS NULL`, sample: `SELECT cc.territory_id AS id FROM city_customization cc LEFT JOIN customization_items mi ON mi.id=cc.marker_item_id WHERE cc.marker_item_id IS NOT NULL AND mi.id IS NULL LIMIT 5` },
  ];
  for (const check of relationChecks) {
    if (!existing.has(check.table) || (check.requires || []).some(table => !existing.has(table))) continue;
    try {
      const result = await env.DB.prepare(check.sql).first();
      const rows = Number(result?.row_count || 0);
      if (rows) {
        const sample = await env.DB.prepare(check.sample).all();
        extraOrphans.push({ table: check.table, rows, sampleIds: (sample.results || []).map(row => String(row.id)) });
      }
    } catch (error) {
      diagnosticsWarnings.push({ table: check.table, code: "RELATION_CHECK_FAILED" });
    }
  }

  let foreignKeyViolations = { count: 0, samples: [] };
  try {
    // D1 explicitly supports PRAGMA foreign_key_check; keep only table names in the report.
    const fkRows = await env.DB.prepare(`PRAGMA foreign_key_check`).all();
    foreignKeyViolations = {
      count: (fkRows.results || []).length,
      samples: (fkRows.results || []).slice(0, 5).map(row => ({ table: String(row.table || ''), parent: String(row.parent || '') })),
    };
  } catch (error) {
    diagnosticsWarnings.push({ code: "FOREIGN_KEY_CHECK_FAILED" });
  }

  const statusCounts = {};
  for (const [table, column] of [["territories", "status"], ["users", "status"], ["screenshots", "status"], ["city_invites", "status"], ["manager_change_requests", "status"]]) {
    if (!existing.has(table)) continue;
    try {
      const rows = await env.DB.prepare(`SELECT ${sqlIdentifier(column)} AS status, COUNT(*) AS row_count FROM ${sqlIdentifier(table)} GROUP BY ${sqlIdentifier(column)}`).all();
      statusCounts[table] = Object.fromEntries((rows.results || []).map(row => [String(row.status ?? "null"), Number(row.row_count || 0)]));
    } catch (error) {
      diagnosticsWarnings.push({ table, code: "STATUS_COUNT_FAILED" });
    }
  }

  const accountLifecycle = {
    available: false,
    removedUsers: 0,
    verifiedUsers: 0,
    verifiedUsersMissingDirectory: 0,
    visibleDirectoryRowsWithoutVerifiedUser: 0,
    deletionLocks: 0,
    staleDeletionLocks: 0,
    deletionLocksWithoutUser: 0,
  };
  if (existing.has("users")) {
    try {
      const cols = await env.DB.prepare('PRAGMA table_info("users")').all();
      const names = new Set((cols.results || []).map(col => col.name));
      if (names.has("telegram_id") && names.has("status")) {
        const verifiedWithoutDirectoryExpr = existing.has("user_directory")
          ? `SUM(CASE WHEN status='verified' AND NOT EXISTS(
              SELECT 1 FROM user_directory d WHERE d.telegram_id=users.telegram_id
            ) THEN 1 ELSE 0 END)`
          : "0";
        const row = await env.DB.prepare(`
          SELECT
            SUM(CASE WHEN status='removed' THEN 1 ELSE 0 END) AS removed_users,
            SUM(CASE WHEN status='verified' THEN 1 ELSE 0 END) AS verified_users,
            ${verifiedWithoutDirectoryExpr} AS verified_without_directory
          FROM users
        `).first();
        accountLifecycle.available = true;
        accountLifecycle.removedUsers = Number(row?.removed_users || 0);
        accountLifecycle.verifiedUsers = Number(row?.verified_users || 0);
        accountLifecycle.verifiedUsersMissingDirectory = Number(row?.verified_without_directory || 0);
      }
    } catch (error) {
      diagnosticsWarnings.push({ table: "users", code: "ACCOUNT_LIFECYCLE_CHECK_FAILED" });
    }
  }
  if (existing.has("user_directory") && existing.has("users")) {
    try {
      const cols = await env.DB.prepare('PRAGMA table_info("user_directory")').all();
      const names = new Set((cols.results || []).map(col => col.name));
      if (names.has("telegram_id") && names.has("hidden")) {
        const row = await env.DB.prepare(`
          SELECT COUNT(*) AS row_count FROM user_directory d
          WHERE d.hidden=0 AND NOT EXISTS(
            SELECT 1 FROM users u WHERE u.telegram_id=d.telegram_id AND u.status='verified'
          )
        `).first();
        accountLifecycle.visibleDirectoryRowsWithoutVerifiedUser = Number(row?.row_count || 0);
      }
    } catch (error) {
      diagnosticsWarnings.push({ table: "user_directory", code: "ACCOUNT_DIRECTORY_CHECK_FAILED" });
    }
  }
  if (existing.has("account_deletion_locks")) {
    try {
      const cols = await env.DB.prepare('PRAGMA table_info("account_deletion_locks")').all();
      const names = new Set((cols.results || []).map(col => col.name));
      if (names.has("telegram_id") && names.has("locked_at")) {
        const inspectorIdentityMissing = existing.has("inspectors")
          ? `AND NOT EXISTS(SELECT 1 FROM inspectors i WHERE i.telegram_id=account_deletion_locks.telegram_id)`
          : "";
        const mainInspectorId = Number(env.INSPECTOR_CHAT_ID);
        const mainInspectorLockFilter = Number.isSafeInteger(mainInspectorId) && mainInspectorId > 0
          ? `AND account_deletion_locks.telegram_id<>${mainInspectorId}`
          : "";
        const lockRow = await env.DB.prepare(`
          SELECT COUNT(*) AS total_rows,
            SUM(CASE WHEN locked_at<? THEN 1 ELSE 0 END) AS stale_rows,
            SUM(CASE WHEN NOT EXISTS(
              SELECT 1 FROM users u WHERE u.telegram_id=account_deletion_locks.telegram_id
            ) ${inspectorIdentityMissing} ${mainInspectorLockFilter}
            THEN 1 ELSE 0 END) AS missing_user_rows
          FROM account_deletion_locks
        `).bind(Date.now() - 24 * 60 * 60 * 1000).first();
        accountLifecycle.deletionLocks = Number(lockRow?.total_rows || 0);
        accountLifecycle.staleDeletionLocks = Number(lockRow?.stale_rows || 0);
        accountLifecycle.deletionLocksWithoutUser = Number(lockRow?.missing_user_rows || 0);
      }
    } catch (error) {
      diagnosticsWarnings.push({ table: "account_deletion_locks", code: "DELETION_LOCK_CHECK_FAILED" });
    }
  }

  // Account-owned operational rows must not outlive their account. Authored comments,
  // replies and screenshots are retained with author snapshots and detached to sentinel 0;
  // ratings are deleted, and events use the same non-account creator sentinel.
  const orphanUserRelations = [];
  if (existing.has("users")) {
    const userReferenceChecks = [
      { table: "territories", column: "owner_telegram_id" },
      { table: "territories", column: "requested_by_id", sentinel: 0 },
      { table: "territory_managers", column: "telegram_id" },
      { table: "territory_managers", column: "granted_by", sentinel: 0 },
      { table: "city_memberships", column: "telegram_id" },
      { table: "territory_notification_preferences", column: "telegram_id" },
      { table: "events", column: "created_by", sentinel: 0 },
      { table: "event_reminders", column: "telegram_id" },
      { table: "event_create_requests", column: "telegram_id" },
      { table: "comments", column: "telegram_id", sentinel: 0 },
      { table: "comment_replies", column: "telegram_id", sentinel: 0 },
      { table: "screenshots", column: "telegram_id", sentinel: 0 },
      { table: "ratings", column: "telegram_id" },
      { table: "inspector_ratings", column: "telegram_id" },
      { table: "inspectors", column: "telegram_id" },
      { table: "inspectors", column: "added_by" },
      { table: "manager_change_votes", column: "voter_telegram_id" },
      { table: "city_invites", column: "target_telegram_id" },
      { table: "city_invites", column: "invited_by" },
      { table: "manager_change_requests", column: "target_telegram_id" },
      { table: "manager_change_requests", column: "initiator_telegram_id" },
      { table: "user_items", column: "telegram_id" },
      { table: "user_currency", column: "telegram_id" },
      { table: "user_preferences", column: "telegram_id" },
      { table: "gem_spend_log", column: "telegram_id" },
      { table: "financial_operations", column: "telegram_id" },
      { table: "bank_transactions", column: "actor_telegram_id" },
      { table: "bank_transactions", column: "target_telegram_id" },
      { table: "visual_discount_operations", column: "actor_telegram_id" },
      { table: "screenshots", column: "moderated_by", sentinel: 0 },
      { table: "territory_awards", column: "awarded_by_telegram_id", sentinel: 0 },
      { table: "telegram_award_packs", column: "added_by_telegram_id", sentinel: 0 },
      { table: "customization_categories", column: "created_by", sentinel: 0 },
      { table: "customization_items", column: "created_by", sentinel: 0 },
      { table: "customization_discounts", column: "updated_by_telegram_id" },
      { table: "theme_access_settings", column: "updated_by", sentinel: 0 },
      { table: "global_setting_overrides", column: "updated_by", sentinel: 0 },
    ];
    for (const { table, column, sentinel } of userReferenceChecks) {
      if (!existing.has(table)) continue;
      try {
        const cols = await env.DB.prepare(`PRAGMA table_info(${sqlIdentifier(table)})`).all();
        if (!(cols.results || []).some(col => col.name === column)) continue;
        const sentinelFilter = sentinel === undefined ? "" : `AND x.${sqlIdentifier(column)}<>${Number(sentinel)}`;
        const accountReferenceColumn = `x.${sqlIdentifier(column)}`;
        const inspectorReferenceMissing = existing.has("inspectors")
          ? `AND NOT EXISTS(SELECT 1 FROM inspectors i WHERE i.telegram_id=${accountReferenceColumn})`
          : "";
        const mainInspectorId = Number(env.INSPECTOR_CHAT_ID);
        const mainInspectorReferenceFilter = Number.isSafeInteger(mainInspectorId) && mainInspectorId > 0
          ? `AND ${accountReferenceColumn}<>${mainInspectorId}`
          : "";
        const row = await env.DB.prepare(`
          SELECT
            SUM(CASE WHEN NOT EXISTS(
              SELECT 1 FROM users u WHERE u.telegram_id=${accountReferenceColumn}
            ) ${inspectorReferenceMissing} ${mainInspectorReferenceFilter}
            THEN 1 ELSE 0 END) AS row_count,
            SUM(CASE WHEN EXISTS(
              SELECT 1 FROM users u WHERE u.telegram_id=${accountReferenceColumn} AND u.status='removed'
            ) ${inspectorReferenceMissing} ${mainInspectorReferenceFilter}
            THEN 1 ELSE 0 END) AS removed_account_rows
          FROM ${sqlIdentifier(table)} x
          WHERE x.${sqlIdentifier(column)} IS NOT NULL ${sentinelFilter}
        `).first();
        const missingRows = Number(row?.row_count || 0);
        const removedRows = Number(row?.removed_account_rows || 0);
        if (missingRows || removedRows) orphanUserRelations.push({
          table, column, missingAccountRows: missingRows, removedAccountRows: removedRows,
        });
      } catch (error) {
        diagnosticsWarnings.push({ table, code: "USER_REFERENCE_CHECK_FAILED" });
      }
    }
  }


  const workflowLifecycle = {
    available: false,
    pendingInvitesOlderThan30Days: 0,
    legacyTerminalInvites: 0,
    pendingManagerChangesPastExpiry: 0,
    legacyTerminalManagerChanges: 0,
    approvalSessionsWithoutPendingTerritory: 0,
    expiredDiscountRows: 0,
    completedVisualDiscountOperationsOlderThan24Hours: 0,
    unfinishedVisualDiscountOperations: 0,
    processingVisualDiscountOperations: 0,
    applyingVisualDiscountOperations: 0,
    oldestUnfinishedVisualDiscountOperationUpdatedAt: null,
    processingFinancialOperations: 0,
    oldestProcessingFinancialOperationAt: null,
    oldestProcessingFinancialOperationUpdatedAt: null,
    processingBankTransactions: 0,
    oldestProcessingBankTransactionAt: null,
    oldestProcessingBankTransactionUpdatedAt: null,
  };
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const telegramUpdateCutoff = Date.now() - 24 * 60 * 60 * 1000;
  if (existing.has("city_invites")) {
    try {
      const cols = await env.DB.prepare('PRAGMA table_info("city_invites")').all();
      const names = new Set((cols.results || []).map(col => col.name));
      if (names.has("status") && names.has("created_at")) {
        const row = await env.DB.prepare(`
          SELECT
            SUM(CASE WHEN status='pending' AND created_at<? THEN 1 ELSE 0 END) AS old_pending,
            SUM(CASE WHEN status<>'pending' THEN 1 ELSE 0 END) AS legacy_terminal
          FROM city_invites
        `).bind(thirtyDaysAgo).first();
        workflowLifecycle.available = true;
        workflowLifecycle.pendingInvitesOlderThan30Days = Number(row?.old_pending || 0);
        workflowLifecycle.legacyTerminalInvites = Number(row?.legacy_terminal || 0);
      }
    } catch (error) {
      diagnosticsWarnings.push({ table: "city_invites", code: "INVITE_RETENTION_CHECK_FAILED" });
    }
  }
  if (existing.has("manager_change_requests")) {
    try {
      const cols = await env.DB.prepare('PRAGMA table_info("manager_change_requests")').all();
      const names = new Set((cols.results || []).map(col => col.name));
      if (names.has("status") && names.has("expires_at")) {
        const row = await env.DB.prepare(`
          SELECT
            SUM(CASE WHEN status='pending' AND expires_at<? THEN 1 ELSE 0 END) AS pending_past_expiry,
            SUM(CASE WHEN status NOT IN ('pending','finalizing') THEN 1 ELSE 0 END) AS legacy_terminal
          FROM manager_change_requests
        `).bind(Date.now()).first();
        workflowLifecycle.available = true;
        workflowLifecycle.pendingManagerChangesPastExpiry = Number(row?.pending_past_expiry || 0);
        workflowLifecycle.legacyTerminalManagerChanges = Number(row?.legacy_terminal || 0);
      }
    } catch (error) {
      diagnosticsWarnings.push({ table: "manager_change_requests", code: "MANAGER_CHANGE_RETENTION_CHECK_FAILED" });
    }
  }
  if (existing.has("territory_approval_sessions")) {
    try {
      const cols = await env.DB.prepare('PRAGMA table_info("territory_approval_sessions")').all();
      const names = new Set((cols.results || []).map(col => col.name));
      if (names.has("territory_id")) {
        const row = await env.DB.prepare(`
          SELECT COUNT(*) AS row_count
          FROM territory_approval_sessions s
          WHERE NOT EXISTS (SELECT 1 FROM territories t WHERE t.id=s.territory_id AND t.status='pending')
        `).first();
        workflowLifecycle.approvalSessionsWithoutPendingTerritory = Number(row?.row_count || 0);
        workflowLifecycle.available = true;
      }
    } catch (error) {
      diagnosticsWarnings.push({ table: "territory_approval_sessions", code: "APPROVAL_SESSION_RETENTION_CHECK_FAILED" });
    }
  }

  if (existing.has("customization_discounts")) {
    try {
      const cols = await env.DB.prepare('PRAGMA table_info("customization_discounts")').all();
      const names = new Set((cols.results || []).map(col => col.name));
      if (names.has("expires_at")) {
        const row = await env.DB.prepare(`SELECT COUNT(*) AS row_count FROM customization_discounts WHERE expires_at<=?`).bind(Date.now()).first();
        workflowLifecycle.expiredDiscountRows = Number(row?.row_count || 0);
        workflowLifecycle.available = true;
      }
    } catch (error) {
      diagnosticsWarnings.push({ table: "customization_discounts", code: "DISCOUNT_RETENTION_CHECK_FAILED" });
    }
  }
  if (existing.has("visual_discount_operations")) {
    try {
      const cols = await env.DB.prepare('PRAGMA table_info("visual_discount_operations")').all();
      const names = new Set((cols.results || []).map(col => col.name));
      if (names.has("status") && names.has("created_at")) {
        const progressTimestamp = names.has("updated_at") ? "updated_at" : "created_at";
        const row = await env.DB.prepare(`
          SELECT
            SUM(CASE WHEN status='completed' AND created_at<? THEN 1 ELSE 0 END) AS old_completed,
            SUM(CASE WHEN status IN ('processing','applying') THEN 1 ELSE 0 END) AS unfinished,
            SUM(CASE WHEN status='processing' THEN 1 ELSE 0 END) AS processing,
            SUM(CASE WHEN status='applying' THEN 1 ELSE 0 END) AS applying,
            MIN(CASE WHEN status IN ('processing','applying') THEN ${sqlIdentifier(progressTimestamp)} END) AS oldest_unfinished_updated_at
          FROM visual_discount_operations
        `).bind(telegramUpdateCutoff).first();
        workflowLifecycle.completedVisualDiscountOperationsOlderThan24Hours = Number(row?.old_completed || 0);
        workflowLifecycle.unfinishedVisualDiscountOperations = Number(row?.unfinished || 0);
        workflowLifecycle.processingVisualDiscountOperations = Number(row?.processing || 0);
        workflowLifecycle.applyingVisualDiscountOperations = Number(row?.applying || 0);
        workflowLifecycle.oldestUnfinishedVisualDiscountOperationUpdatedAt = row?.oldest_unfinished_updated_at == null ? null : Number(row.oldest_unfinished_updated_at);
        workflowLifecycle.available = true;
      }
    } catch (error) {
      diagnosticsWarnings.push({ table: "visual_discount_operations", code: "VISUAL_DISCOUNT_RETENTION_CHECK_FAILED" });
    }
  }
  // In-progress money movement is a recovery concern, never a retention cleanup target.
  for (const [table, countKey, oldestKey, oldestUpdatedKey, code] of [
    ["financial_operations", "processingFinancialOperations", "oldestProcessingFinancialOperationAt", "oldestProcessingFinancialOperationUpdatedAt", "FINANCIAL_OPERATION_RECOVERY_CHECK_FAILED"],
    ["bank_transactions", "processingBankTransactions", "oldestProcessingBankTransactionAt", "oldestProcessingBankTransactionUpdatedAt", "BANK_TRANSACTION_RECOVERY_CHECK_FAILED"],
  ]) {
    if (!existing.has(table)) continue;
    try {
      const cols = await env.DB.prepare(`PRAGMA table_info(${sqlIdentifier(table)})`).all();
      const names = new Set((cols.results || []).map(col => col.name));
      if (!names.has("status") || !names.has("created_at")) continue;
      const progressTimestamp = names.has("updated_at") ? "updated_at" : "created_at";
      const row = await env.DB.prepare(`
        SELECT COUNT(*) AS processing_count,
          MIN(created_at) AS oldest_created_at,
          MIN(${sqlIdentifier(progressTimestamp)}) AS oldest_updated_at
        FROM ${sqlIdentifier(table)} WHERE status='processing'
      `).first();
      workflowLifecycle[countKey] = Number(row?.processing_count || 0);
      workflowLifecycle[oldestKey] = row?.oldest_created_at == null ? null : Number(row.oldest_created_at);
      workflowLifecycle[oldestUpdatedKey] = row?.oldest_updated_at == null ? null : Number(row.oldest_updated_at);
      workflowLifecycle.available = true;
    } catch (error) {
      diagnosticsWarnings.push({ table, code });
    }
  }

  const orphanDataVolumes = [];
  const orphanVolumeChecks = [
    { table: "screenshots", column: "image_data", join: "LEFT JOIN territories t ON t.id=s.territory_id", where: "s.territory_id IS NOT NULL AND t.id IS NULL", alias: "s" },
    { table: "comments", column: "text", join: "LEFT JOIN territories t ON t.id=c.territory_id", where: "c.territory_id IS NOT NULL AND t.id IS NULL", alias: "c" },
    { table: "comment_replies", column: "text", join: "JOIN comments c ON c.id=r.comment_id LEFT JOIN territories t ON t.id=c.territory_id", where: "c.territory_id IS NOT NULL AND t.id IS NULL", alias: "r" },
  ];
  for (const check of orphanVolumeChecks) {
    if (!existing.has(check.table) || !existing.has("territories")) continue;
    try {
      const cols = await env.DB.prepare(`PRAGMA table_info(${sqlIdentifier(check.table)})`).all();
      if (!(cols.results || []).some(col => col.name === check.column)) continue;
      const result = await env.DB.prepare(`SELECT COUNT(*) AS row_count, COALESCE(SUM(LENGTH(${check.alias}.${sqlIdentifier(check.column)})),0) AS total_chars, COALESCE(MAX(LENGTH(${check.alias}.${sqlIdentifier(check.column)})),0) AS max_chars FROM ${sqlIdentifier(check.table)} ${check.alias} ${check.join} WHERE ${check.where}`).first();
      orphanDataVolumes.push({ table: check.table, column: check.column, rows: Number(result?.row_count || 0), totalCharacters: Number(result?.total_chars || 0), largestValueCharacters: Number(result?.max_chars || 0) });
    } catch (error) {
      diagnosticsWarnings.push({ table: check.table, code: "ORPHAN_VOLUME_CHECK_FAILED" });
    }
  }

  const orphanTerritoryRows = orphanTerritories.reduce((sum, item) => sum + Number(item.rows || 0), 0);
  const orphanRelationRows = extraOrphans.reduce((sum, item) => sum + Number(item.rows || 0), 0);
  const largeValues = dataVolumes.filter(item => Number(item.largestValueCharacters || 0) >= 50000);
  const findings = [];
  if (Number(foreignKeyViolations.count || 0)) findings.push({
    severity: "critical", code: "FOREIGN_KEY_VIOLATIONS",
    title: "Нарушены внешние ключи",
    detail: `Обнаружено нарушений: ${foreignKeyViolations.count}.`,
    recommendation: "Проверить связанные записи и причины нарушения; ничего не удалять автоматически.",
  });
  if (accountLifecycle.removedUsers || accountLifecycle.verifiedUsersMissingDirectory || accountLifecycle.visibleDirectoryRowsWithoutVerifiedUser) findings.push({
    severity: "warning", code: "ACCOUNT_DIRECTORY_LIFECYCLE_REVIEW",
    title: "Список пользователей требует проверки",
    detail: `Удалённых аккаунтов в users: ${accountLifecycle.removedUsers}; действующих аккаунтов без записи в user_directory: ${accountLifecycle.verifiedUsersMissingDirectory}; видимых записей каталога без действующего аккаунта: ${accountLifecycle.visibleDirectoryRowsWithoutVerifiedUser}.`,
    recommendation: "Сверить users и user_directory. Не удалять и не пересоздавать записи автоматически: основной список действующих пользователей должен быть сохранён.",
  });
  if (accountLifecycle.staleDeletionLocks || accountLifecycle.deletionLocksWithoutUser) findings.push({
    severity: "warning", code: "ACCOUNT_DELETION_LOCKS_NEED_REVIEW",
    title: "Есть зависшие блокировки удаления аккаунтов",
    detail: `Всего блокировок: ${accountLifecycle.deletionLocks}; старше 24 часов: ${accountLifecycle.staleDeletionLocks}; без строки users: ${accountLifecycle.deletionLocksWithoutUser}.`,
    recommendation: "Проверить этап незавершённого удаления и только после восстановления связей снять блокировку. Не удалять lock автоматически.",
  });
  if (orphanUserRelations.length) findings.push({
    severity: "warning", code: "ACCOUNT_ROWS_REFERENCE_MISSING_USERS",
    title: "Аккаунтные записи ссылаются на отсутствующих пользователей",
    detail: `Таблиц с такими ссылками: ${orphanUserRelations.length}; строк без аккаунта: ${orphanUserRelations.reduce((sum, item) => sum + item.missingAccountRows, 0)}; строк со статусом removed: ${orphanUserRelations.reduce((sum, item) => sum + item.removedAccountRows, 0)}.`,
    recommendation: "Не удалять найденные строки массово. Комментарии, ответы и скриншоты являются сохраняемой историей: если их авторский Telegram ID отсутствует, проверить nickname snapshot и отвязать автора значением 0, сохранив содержимое и медиа. Рейтинги удаляются вместе с аккаунтом; события сохраняются с created_by=0. Остальные операционные ссылки проверять по типу владения и согласованной политике. Банковские записи, где отсутствующий аккаунт был только получателем, обезличивать в target_telegram_id и target_query, сохраняя запись у отправителя; финансовые операции проверять отдельно и не удалять автоматически.",
  });
  if (workflowLifecycle.pendingInvitesOlderThan30Days || workflowLifecycle.legacyTerminalInvites
    || workflowLifecycle.pendingManagerChangesPastExpiry || workflowLifecycle.legacyTerminalManagerChanges
    || workflowLifecycle.approvalSessionsWithoutPendingTerritory || workflowLifecycle.expiredDiscountRows
    || workflowLifecycle.completedVisualDiscountOperationsOlderThan24Hours || workflowLifecycle.unfinishedVisualDiscountOperations
    || workflowLifecycle.processingFinancialOperations || workflowLifecycle.processingBankTransactions) findings.push({
    severity: "info", code: "WORKFLOW_RECORDS_NEED_RETENTION_REVIEW",
    title: "Найдены устаревшие записи рабочих процессов",
    detail: `Ожидающие приглашения старше 30 дней: ${workflowLifecycle.pendingInvitesOlderThan30Days}; оставшиеся терминальные приглашения: ${workflowLifecycle.legacyTerminalInvites}; просроченные запросы смены управления: ${workflowLifecycle.pendingManagerChangesPastExpiry}; оставшиеся терминальные запросы смены управления: ${workflowLifecycle.legacyTerminalManagerChanges}; сессии без ожидающей заявки территории: ${workflowLifecycle.approvalSessionsWithoutPendingTerritory}; истёкшие скидки: ${workflowLifecycle.expiredDiscountRows}; завершённые команды скидок старше 24 часов: ${workflowLifecycle.completedVisualDiscountOperationsOlderThan24Hours}; незавершённые команды скидок: ${workflowLifecycle.unfinishedVisualDiscountOperations}; финансовые операции в processing: ${workflowLifecycle.processingFinancialOperations} (самая старая создана: ${workflowLifecycle.oldestProcessingFinancialOperationAt ?? "нет"}); банковские операции в processing: ${workflowLifecycle.processingBankTransactions} (самая старая создана: ${workflowLifecycle.oldestProcessingBankTransactionAt ?? "нет"}).`,
    recommendation: "Завершённые приглашения и заявки менеджеров должны удаляться при переходе в терминальное состояние; оставшиеся строки являются legacy-кандидатами для отдельной проверки. Сессии без ожидающей заявки также можно проверить и удалить отдельно. Истёкшие скидки и завершённые Telegram-команды после 24-часового срока очищаются планировщиком. Незавершённые команды скидок, финансовые операции и банковские операции processing не удалять автоматически: сначала проверить состояние балансов/проводок и восстановить, безопасно завершить или вручную разрешить операцию.",
  });
  if (orphanRelationRows) findings.push({
    severity: "warning", code: "ORPHAN_RELATIONS",
    title: "Есть ссылки на отсутствующие записи",
    detail: `Найдено строк: ${orphanRelationRows}.`,
    recommendation: "Проверить примеры ID и зависимости. Сиротские связи не входят в разрешённую историю; удалить подтверждённые остатки после резервного копирования и исправления причины их появления.",
  });
  if (legacyDeletedTerritoryArchive.rows) findings.push({
    severity: "warning", code: "LEGACY_DELETED_TERRITORY_ARCHIVE_NEEDS_CLEANUP",
    title: "Найдена устаревшая таблица архива территорий",
    detail: `Строк в deleted_territories: ${legacyDeletedTerritoryArchive.rows}. Эта таблица отсутствует в текущей схеме и не является разрешённым местом хранения удалённых территорий.`,
    recommendation: "Проверить, какие старые запросы или данные ещё зависят от таблицы. После проверки сделать резервную копию и удалить архивную таблицу вместе с её устаревшими зависимостями.",
  });
  if (orphanTerritoryRows) findings.push({
    severity: "info", code: "TERRITORY_REFERENCES_WITHOUT_LIVE_TERRITORY",
    title: "Есть записи без действующей территории",
    detail: `Найдено строк: ${orphanTerritoryRows}. Включая ссылки, совпадающие с legacy-архивом deleted_territories.`,
    recommendation: "По текущей политике записи от удалённых территорий не должны сохраняться вне названия в событиях. Проверить строки и удалить подтверждённые остатки после резервного копирования.",
  });
  if (eventLifecycle.available && eventLifecycle.overdueForPurgeRows) findings.push({
    severity: "warning", code: "EVENTS_OVERDUE_FOR_PURGE",
    title: "Есть ивенты, срок хранения которых истёк",
    detail: `Под очистку подходят строк: ${eventLifecycle.overdueForPurgeRows}.`,
    recommendation: "Проверить выполнение scheduled purge. Диагностика ничего не удаляет; не запускать ручную очистку до проверки связанной идемпотентности.",
  });
  if (eventCreateRequests.available && eventCreateRequests.completedWithoutEvent) findings.push({
    severity: "info", code: "COMPLETED_EVENT_REQUESTS_WITHOUT_EVENT",
    title: "Есть завершённые заявки на уже очищенные ивенты",
    detail: `Заявок: ${eventCreateRequests.completedWithoutEvent}. Они сохраняют защиту от повторного создания по старому ключу.`,
    recommendation: "Это может быть штатным результатом очистки. Не удалять такие заявки по возрасту: срок хранения ключей повторной отправки пока не ограничен и должен быть определён отдельно.",
  });
  if (screenshotMediaLifecycle.orphanScreenshotRows) findings.push({
    severity:"info",
    code:"SCREENSHOT_MEDIA_REFERENCES_NEED_REVIEW",
    title:"Остались Telegram-ссылки на удалённые скриншоты",
    detail:`Ссылок на сообщения без родительской строки скриншота: ${screenshotMediaLifecycle.orphanScreenshotRows} из ${screenshotMediaLifecycle.totalRows}. Разбивка по типам: ${Object.entries(screenshotMediaLifecycle.byKind).map(([kind,value])=>`${kind}: ${value.rows}, без скриншота: ${value.orphanScreenshotRows}`).join("; ")}.`,
    recommendation:"Такие ссылки остаются после неудачной попытки deleteMessage, например если сообщение старше 48 часов или Telegram отклонил удаление. Диагностика не запускает повторное удаление, а отдельного операторского retry-действия сейчас нет. Сохранить указатели для отдельного разбора; не удалять их, пока внешнее сообщение не удалено или не принято отдельное решение о его остаточном хранении.",
  });
  const rejectedScreenshot = screenshotLifecycle.byStatus?.rejected;
  if (rejectedScreenshot?.rows && rejectedScreenshot.imageCharacters) findings.push({
    severity: "info", code: "REJECTED_SCREENSHOT_MEDIA_RETAINED",
    title: "Изображения отклонённых скриншотов продолжают храниться",
    detail: `Записей: ${rejectedScreenshot.rows}; символов image_data: ${rejectedScreenshot.imageCharacters}.`,
    recommendation: "Определить срок хранения материалов модерации отдельно. Не удалять изображения автоматически без утверждённой политики.",
  });
  for (const item of largeValues) {
    const setting = item.table === "app_settings"
      ? appSettings.find(row => row.valueCharacters === item.largestValueCharacters)
      : null;
    findings.push({
      severity: "warning", code: "LARGE_TEXT_VALUE",
      title: `Крупное текстовое поле: ${item.table}.${item.column}`,
      detail: `Максимальное значение: ${item.largestValueCharacters} символов; суммарно: ${item.totalCharacters}.${setting ? ` Крупнейшая настройка: ${setting.key} (${setting.valueKind}).` : ""}`,
      recommendation: "Проверить назначение и срок жизни значения; не очищать, пока не подтверждено, что приложение его больше не использует.",
    });
  }
  if (diagnosticsWarnings.length) findings.push({
    severity: "warning", code: "INCOMPLETE_DIAGNOSTICS",
    title: "Часть проверок не выполнена",
    detail: `Предупреждений: ${diagnosticsWarnings.length}. Полный отчёт может быть неполным.`,
    recommendation: "Проверить массив warnings и повторить диагностику после устранения причины.",
  });
  const summaryStatus = findings.some(item => item.severity === "critical") ? "critical"
    : findings.some(item => item.severity === "warning") ? "attention"
      : findings.some(item => item.severity === "info") ? "review" : "ok";

  return json({
    ok: true,
    readOnly: true,
    generatedAt: Date.now(),
    summary: {
      status: summaryStatus,
      tableCount: tables.length,
      countedTableCount: counts.length,
      rowCount: counts.reduce((sum, item) => sum + Number(item.rows || 0), 0),
      indexCount,
      orphanTerritoryRows,
      orphanRelationRows,
      foreignKeyViolations: Number(foreignKeyViolations.count || 0),
      warningCount: diagnosticsWarnings.length,
      findings,
    },
    tables: counts,
    statusCounts,
    appSettings,
    screenshotStorage,
    eventLifecycle,
    eventCreateRequests,
    screenshotLifecycle,
    screenshotMediaLifecycle,
    accountLifecycle,
    orphanUserRelations,
    workflowLifecycle,
    orphanTerritories,
    orphanRelations: extraOrphans,
    foreignKeyViolations,
    largeDataFields: dataVolumes,
    orphanDataVolumes,
    legacyDeletedTerritoryArchive,
    indexInventory,
    databaseSize: {
      available: false,
      reason: "Физический размер D1 не вычисляется по длине текстовых полей или числу индексов. Для фактического объёма используйте метрики D1 в Cloudflare Dashboard.",
    },
    warnings: diagnosticsWarnings,
    note: "Отчёт read-only: снимок данных не создавался автоматически. Никакие записи не изменены или удалены. Порог 50 000 символов — ориентир для внимания, не лимит D1.",
  });
}
