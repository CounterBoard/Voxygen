import test from "node:test";
import assert from "node:assert/strict";
import { initializeWorldTables } from "../bot/src/db/migrations/world-schema.js";

const nodeMajor = Number(process.versions.node.split(".")[0]);
const sqliteModule = nodeMajor >= 22 ? await import("node:sqlite") : null;

function createSqliteD1(db) {
  function statement(sql, values = []) {
    const prepared = db.prepare(sql);
    return {
      async run() {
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
  return { prepare: sql => statement(sql) };
}

function migrationDependencies() {
  return {
    ensureManagerChangeTables: async () => {},
    cleanupCustomizationCategories: async () => {},
    ensureUserDirectoryTable: async () => {},
  };
}

test("world schema v45 to v47 adds screenshot media tracking and reply nickname snapshots without losing existing content", { skip: !sqliteModule }, async () => {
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
      ALTER TABLE comment_replies DROP COLUMN author_mc_nickname;
      UPDATE voxygen_schema_meta SET value='2026-12-v45' WHERE key='world_schema_version';
      INSERT INTO territories(id,name,status,created_at) VALUES
        ('territory-a','Territory A','approved',100),
        ('territory-b','Territory B','approved',200);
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

    await initializeWorldTables(env, dependencies);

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
    assert.ok(mediaTable, "v47 must create screenshot_media_messages");
    const mediaColumns = db.prepare("PRAGMA table_info(screenshot_media_messages)").all().map(row => row.name);
    assert.deepEqual(mediaColumns, ["screenshot_id", "chat_id", "message_id", "kind", "created_at"]);
  } finally {
    db.close();
  }
});
