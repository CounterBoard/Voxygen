import test from "node:test";
import assert from "node:assert/strict";
import { initializeWorldTables } from "../bot/src/db/migrations/world-schema.js";

const nodeMajor = Number(process.versions.node.split(".")[0]);
const sqliteModule = nodeMajor >= 22 ? await import("node:sqlite") : null;

function createSqliteD1(db, { failOnce } = {}) {
  let failurePending = typeof failOnce === "function";
  function statement(sql, values = []) {
    const prepared = db.prepare(sql);
    return {
      async run() {
        if (failurePending && failOnce(sql)) {
          failurePending = false;
          throw new Error("Injected one-time migration interruption");
        }
        const result = prepared.run(...values);
        return { success: true, meta: { changes: Number(result.changes || 0) } };
      },
      all() {
        return { results: prepared.all(...values).map(row => ({ ...row })) };
      },
      first() {
        const row = prepared.get(...values);
        return row ? { ...row } : null;
      },
      bind(...nextValues) {
        return statement(sql, nextValues);
      },
    };
  }
  return {
    prepare: sql => statement(sql),
    async batch(statements) {
      db.exec("BEGIN");
      try {
        const results = [];
        for (const item of statements) results.push(await item.run());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

function migrationDependencies() {
  return {
    ensureManagerChangeTables: async () => {},
    cleanupCustomizationCategories: async () => {},
    ensureUserDirectoryTable: async () => {},
  };
}

test("world schema v45 to v48 adds Telegram media tracking and reply nickname snapshots without losing existing content", { skip: !sqliteModule }, async () => {
  const db = new sqliteModule.DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE territories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        owner_telegram_id INTEGER,
        status TEXT NOT NULL DEFAULT 'approved',
        requested_by_id INTEGER,
        created_at INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE users (
        telegram_id INTEGER PRIMARY KEY,
        mc_nickname TEXT,
        status TEXT NOT NULL DEFAULT 'verified'
      );
      CREATE TABLE user_directory (
        telegram_id INTEGER PRIMARY KEY,
        telegram_username TEXT,
        mc_nickname TEXT
      );
      CREATE TABLE customization_items (
        id TEXT PRIMARY KEY,
        category_id TEXT NOT NULL,
        name TEXT NOT NULL,
        price INTEGER NOT NULL DEFAULT 0,
        image_data TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_by INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);

    const env = { DB: createSqliteD1(db) };
    const dependencies = migrationDependencies();

    // Build the current schema, then remove only the two v47 additions to
    // represent the relevant v45 shape before applying the upgrade.
    await initializeWorldTables(env, dependencies);
    db.exec(`
      DROP TABLE screenshot_media_messages;
      DROP TABLE customization_item_media;
      ALTER TABLE comment_replies DROP COLUMN author_mc_nickname;
      UPDATE voxygen_schema_meta SET value='2026-12-v45' WHERE key='world_schema_version';
      DROP TRIGGER guard_territory_requests_deletion_lock_update;
      CREATE TRIGGER guard_territory_requests_deletion_lock_update
        BEFORE UPDATE OF requested_by_id ON territories
        WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=OLD.requested_by_id OR telegram_id=NEW.requested_by_id)
        BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END;
      DROP TRIGGER guard_territory_manager_granter_deletion_lock_update;
      CREATE TRIGGER guard_territory_manager_granter_deletion_lock_update
        BEFORE UPDATE OF granted_by ON territory_managers
        WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=OLD.granted_by OR telegram_id=NEW.granted_by)
        BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END;
      INSERT INTO territories(id,name,status,requested_by_id,created_at) VALUES
        ('territory-a','Territory A','approved',101,100),
        ('territory-b','Territory B','approved',NULL,200);
      INSERT INTO territory_managers(territory_id,telegram_id,granted_by,granted_at)
        VALUES ('territory-a',202,101,250);
      INSERT INTO users(telegram_id,mc_nickname,status) VALUES
        (101,'CurrentNick','verified');
      INSERT INTO user_directory(telegram_id,telegram_username,mc_nickname) VALUES
        (202,'directory_user','DirectoryNick'),
        (303,'reply_user','ReplyNick');
      INSERT INTO city_memberships(telegram_id,territory_id,joined_at) VALUES
        (101,'territory-a',111),
        (202,'territory-b',222);
      INSERT INTO comments(id,territory_id,telegram_id,telegram_username,text,role,created_at,author_mc_nickname) VALUES
        ('comment-backfill','territory-a',101,'current_user','Comment body','user',300,NULL),
        ('comment-snapshot','territory-a',202,'directory_user','Preserve snapshot','user',301,'OriginalNick');
      INSERT INTO screenshots(id,territory_id,telegram_id,telegram_username,file_id,status,created_at,author_mc_nickname) VALUES
        ('screenshot-backfill','territory-a',202,'directory_user','telegram-file','approved',400,NULL);
      INSERT INTO comment_replies(comment_id,telegram_id,text,created_at) VALUES
        ('comment-backfill',303,'Reply body',500);
      INSERT INTO ratings(id,territory_id,telegram_id,role,integrity,comfort,atmosphere,detail,created_at) VALUES
        ('player-rating','territory-a',101,'user',4,4,4,4,600),
        ('inspector-rating-to-migrate','territory-b',202,'inspector',5,5,5,5,601);
    `);

    const interruptedEnv = {
      DB: createSqliteD1(db, {
        failOnce: sql => sql.includes("CREATE TRIGGER IF NOT EXISTS guard_territory_requests_deletion_lock_update"),
      }),
    };
    await assert.rejects(
      initializeWorldTables(interruptedEnv, dependencies),
      /Injected one-time migration interruption/,
    );

    // D1 batch rollback must preserve the previous trigger if CREATE fails;
    // no isolate should observe a gap in deletion-lock protection.
    const requestTriggerSql = db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='guard_territory_requests_deletion_lock_update'").get()?.sql || "";
    assert.match(requestTriggerSql, /OLD\.requested_by_id/);
    await initializeWorldTables(env, dependencies);

    // v48 must allow detaching an old locked ID while still preventing writes
    // that assign a locked ID to either attribution field.
    db.prepare("INSERT INTO account_deletion_locks(telegram_id,locked_at) VALUES (?,?)").run(101, 700);
    db.prepare("UPDATE territories SET requested_by_id=NULL WHERE id='territory-a'").run();
    db.prepare("UPDATE territory_managers SET granted_by=0 WHERE territory_id='territory-a' AND telegram_id=202").run();
    assert.throws(
      () => db.prepare("UPDATE territories SET requested_by_id=101 WHERE id='territory-a'").run(),
      /account deletion in progress/,
    );
    assert.throws(
      () => db.prepare("UPDATE territory_managers SET granted_by=101 WHERE territory_id='territory-a' AND telegram_id=202").run(),
      /account deletion in progress/,
    );

    // A failed legacy cleanup must also leave the old version marker in place.
    // The operation is safe to retry after earlier DDL and data updates succeeded.
    db.prepare("UPDATE voxygen_schema_meta SET value='2026-12-v45' WHERE key='world_schema_version'").run();
    let cleanupFailurePending = true;
    const cleanupInterruptedDependencies = {
      ...dependencies,
      cleanupCustomizationCategories: async () => {
        if (cleanupFailurePending) {
          cleanupFailurePending = false;
          throw new Error("Injected one-time category cleanup interruption");
        }
      },
    };
    await assert.rejects(
      initializeWorldTables(env, cleanupInterruptedDependencies),
      /Injected one-time category cleanup interruption/,
    );
    assert.equal(
      db.prepare("SELECT value FROM voxygen_schema_meta WHERE key='world_schema_version'").get().value,
      "2026-12-v45",
    );
    await initializeWorldTables(env, dependencies);
    assert.equal(
      db.prepare("SELECT value FROM voxygen_schema_meta WHERE key='world_schema_version'").get().value,
      "2026-12-v48",
    );

    assert.equal(
      db.prepare("SELECT value FROM voxygen_schema_meta WHERE key='world_schema_version'").get().value,
      "2026-12-v47",
    );

    assert.deepEqual(
      db.prepare("SELECT id,telegram_id,text,author_mc_nickname FROM comments ORDER BY id").all().map(row => ({ ...row })),
      [
        { id: "comment-backfill", telegram_id: 101, text: "Comment body", author_mc_nickname: "CurrentNick" },
        { id: "comment-snapshot", telegram_id: 202, text: "Preserve snapshot", author_mc_nickname: "OriginalNick" },
      ],
    );
    assert.deepEqual(
      db.prepare("SELECT id,telegram_id,file_id,author_mc_nickname FROM screenshots").all().map(row => ({ ...row })),
      [
        { id: "screenshot-backfill", telegram_id: 202, file_id: "telegram-file", author_mc_nickname: "DirectoryNick" },
      ],
    );
    assert.deepEqual(
      db.prepare("SELECT comment_id,telegram_id,text,author_mc_nickname FROM comment_replies").all().map(row => ({ ...row })),
      [
        { comment_id: "comment-backfill", telegram_id: 303, text: "Reply body", author_mc_nickname: "ReplyNick" },
      ],
    );
    assert.deepEqual(
      db.prepare("SELECT telegram_id,territory_id,joined_at FROM city_memberships ORDER BY telegram_id").all().map(row => ({ ...row })),
      [
        { telegram_id: 101, territory_id: "territory-a", joined_at: 111 },
        { telegram_id: 202, territory_id: "territory-b", joined_at: 222 },
      ],
    );
    assert.deepEqual(
      db.prepare("SELECT id,role FROM ratings ORDER BY id").all().map(row => ({ ...row })),
      [{ id: "player-rating", role: "user" }],
    );
    assert.deepEqual(
      db.prepare("SELECT id,territory_id,telegram_id FROM inspector_ratings WHERE id='inspector-rating-to-migrate'").all().map(row => ({ ...row })),
      [{ id: "inspector-rating-to-migrate", territory_id: "territory-b", telegram_id: 202 }],
    );

    const mediaTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='screenshot_media_messages'").get();
    assert.ok(mediaTable, "v48 must create screenshot_media_messages");
    const mediaColumns = db.prepare("PRAGMA table_info(screenshot_media_messages)").all().map(row => row.name);
    assert.deepEqual(mediaColumns, ["screenshot_id", "chat_id", "message_id", "kind", "created_at"]);
    const visualMediaTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='customization_item_media'").get();
    assert.ok(visualMediaTable, "v48 must create customization_item_media");
    const visualMediaColumns = db.prepare("PRAGMA table_info(customization_item_media)").all().map(row => row.name);
    assert.deepEqual(visualMediaColumns, ["item_id", "file_id", "file_unique_id", "chat_id", "message_id", "mime_type", "file_name", "file_size", "created_at"]);
    db.prepare("INSERT INTO customization_items (id,category_id,name,price,active,created_by,created_at) VALUES (?,?,?,?,?,?,?)")
      .run("visual-media","category-1","Visual",0,1,1,1);
    db.prepare("INSERT INTO customization_item_media (item_id,file_id,file_unique_id,chat_id,message_id,mime_type,file_name,file_size,created_at) VALUES (?,?,?,?,?,?,?,?,?)")
      .run("visual-media","telegram-file","telegram-unique","-100123",701,"image/png","visual-visual-media.png",4,2);
    assert.deepEqual(
      { ...db.prepare("SELECT item_id,file_id,file_unique_id,chat_id,message_id,mime_type,file_name,file_size FROM customization_item_media WHERE item_id='visual-media'").get() },
      { item_id:"visual-media",file_id:"telegram-file",file_unique_id:"telegram-unique",chat_id:"-100123",message_id:701,mime_type:"image/png",file_name:"visual-visual-media.png",file_size:4 },
    );
    assert.equal(db.prepare("SELECT image_data FROM customization_items WHERE id='visual-media'").get().image_data, null);

    // Exercise the second replacement trigger independently. If CREATE fails
    // inside its D1 batch, the old predicate must remain installed until retry.
    db.exec(`
      UPDATE voxygen_schema_meta SET value='2026-12-v45' WHERE key='world_schema_version';
      DROP TRIGGER guard_territory_manager_granter_deletion_lock_update;
      CREATE TRIGGER guard_territory_manager_granter_deletion_lock_update
        BEFORE UPDATE OF granted_by ON territory_managers
        WHEN EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=OLD.granted_by OR telegram_id=NEW.granted_by)
        BEGIN SELECT RAISE(ABORT,'account deletion in progress'); END;
    `);
    const secondTriggerInterruptedEnv = {
      DB: createSqliteD1(db, {
        failOnce: sql => sql.includes("CREATE TRIGGER IF NOT EXISTS guard_territory_manager_granter_deletion_lock_update"),
      }),
    };
    await assert.rejects(
      initializeWorldTables(secondTriggerInterruptedEnv, dependencies),
      /Injected one-time migration interruption/,
    );
    const granterTriggerSql = db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='guard_territory_manager_granter_deletion_lock_update'").get()?.sql || "";
    assert.match(granterTriggerSql, /OLD\.granted_by/);
    await initializeWorldTables(env, dependencies);
    assert.equal(
      db.prepare("SELECT value FROM voxygen_schema_meta WHERE key='world_schema_version'").get().value,
      "2026-12-v47",
    );
    db.prepare("UPDATE territory_managers SET granted_by=0 WHERE territory_id='territory-a' AND telegram_id=202").run();
    assert.throws(
      () => db.prepare("UPDATE territory_managers SET granted_by=101 WHERE territory_id='territory-a' AND telegram_id=202").run(),
      /account deletion in progress/,
    );
  } finally {
    db.close();
  }
});
