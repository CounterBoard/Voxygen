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
    "city_customization", "city_treasury", "territory_approval_sessions",
    "manager_change_requests", "gem_spend_log", "achievement_awards",
  ];
  const hasArchive = existing.has("deleted_territories");
  for (const table of territoryRelations) {
    if (!existing.has(table)) continue;
    try {
      const quoted = sqlIdentifier(table);
      const archivedHistoryTable = ["gem_spend_log", "achievement_awards"].includes(table);
      const archivedWorkflowTable = ["city_invites", "manager_change_requests"].includes(table);
      const archiveJoin = hasArchive && (archivedHistoryTable || archivedWorkflowTable) ? `LEFT JOIN deleted_territories a ON a.id=x.territory_id` : "";
      const archiveFilter = !hasArchive ? "" : archivedHistoryTable ? "AND a.id IS NULL"
        : archivedWorkflowTable ? "AND (a.id IS NULL OR x.status='pending')" : "";
      const countResult = await env.DB.prepare(`SELECT COUNT(*) AS row_count FROM ${quoted} x
        LEFT JOIN territories t ON t.id=x.territory_id ${archiveJoin}
        WHERE x.territory_id IS NOT NULL AND t.id IS NULL ${archiveFilter}`).first();
      const orphanRows = Number(countResult?.row_count || 0);
      if (orphanRows) {
        const sample = await env.DB.prepare(`SELECT DISTINCT x.territory_id AS id FROM ${quoted} x
          LEFT JOIN territories t ON t.id=x.territory_id ${archiveJoin}
          WHERE x.territory_id IS NOT NULL AND t.id IS NULL ${archiveFilter} LIMIT 5`).all();
        orphanTerritories.push({ table, rows: orphanRows, sampleIds: (sample.results || []).map(row => String(row.id)) });
      }
    } catch (error) {
      diagnosticsWarnings.push({ table, code: "ORPHAN_CHECK_FAILED" });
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

  const retainedHistory = {};
  if (existing.has("deleted_territories")) {
    for (const table of ["gem_spend_log", "achievement_awards", "city_invites", "manager_change_requests"]) {
      if (!existing.has(table)) continue;
      try {
        const closedWorkflowFilter = ["city_invites", "manager_change_requests"].includes(table) ? "AND x.status<>'pending'" : "";
        const row = await env.DB.prepare(`SELECT COUNT(*) AS row_count FROM ${sqlIdentifier(table)} x JOIN deleted_territories a ON a.id=x.territory_id WHERE 1=1 ${closedWorkflowFilter}`).first();
        retainedHistory[table] = Number(row?.row_count || 0);
      } catch (error) {
        diagnosticsWarnings.push({ table, code: "ARCHIVE_HISTORY_CHECK_FAILED" });
      }
    }
    if (existing.has("manager_change_votes") && existing.has("manager_change_requests")) {
      try {
        const row = await env.DB.prepare(`SELECT COUNT(*) AS row_count FROM manager_change_votes v
          JOIN manager_change_requests r ON r.id=v.request_id
          JOIN deleted_territories a ON a.id=r.territory_id
          WHERE r.status<>'pending'`).first();
        retainedHistory.manager_change_votes = Number(row?.row_count || 0);
      } catch (error) {
        diagnosticsWarnings.push({ table: "manager_change_votes", code: "ARCHIVE_HISTORY_CHECK_FAILED" });
      }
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
  if (orphanRelationRows) findings.push({
    severity: "warning", code: "ORPHAN_RELATIONS",
    title: "Есть ссылки на отсутствующие записи",
    detail: `Найдено строк: ${orphanRelationRows}.`,
    recommendation: "Сверить таблицы и примеры ID. Это может быть следствием сохранённой истории, а не повреждением данных.",
  });
  if (orphanTerritoryRows) findings.push({
    severity: "info", code: "TERRITORY_REFERENCES_WITHOUT_LIVE_TERRITORY",
    title: "Есть записи без действующей территории",
    detail: `Найдено строк: ${orphanTerritoryRows}. Диагностика отдельно учитывает архив deleted_territories, если он существует.`,
    recommendation: "Проверить, относятся ли ссылки к намеренно сохранённой истории. Финансовые и наградные записи не удалять без отдельного решения.",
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
    orphanTerritories,
    orphanRelations: extraOrphans,
    foreignKeyViolations,
    largeDataFields: dataVolumes,
    orphanDataVolumes,
    retainedArchivedHistory: retainedHistory,
    indexInventory,
    databaseSize: {
      available: false,
      reason: "Физический размер D1 не вычисляется по длине текстовых полей или числу индексов. Для фактического объёма используйте метрики D1 в Cloudflare Dashboard.",
    },
    warnings: diagnosticsWarnings,
    note: "Отчёт read-only: снимок данных не создавался автоматически. Никакие записи не изменены или удалены. Порог 50 000 символов — ориентир для внимания, не лимит D1.",
  });
}
