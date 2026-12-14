import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import type { SqlDriver } from './sqliteRepository';

/** 앱 안 SQLite 파일 이름 (안드로이드: 앱 데이터의 databases/gukgungrokSQLite.db) */
const DB = 'gukgungrok';

/** Capacitor SQLite 플러그인으로 저장소 통로를 연다. 안드로이드 앱에서만 부른다 */
export async function openCapacitorSqlite(): Promise<SqlDriver> {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  // 화면만 새로 읽힌 경우(앱은 그대로) 네이티브 쪽 연결이 남아 있을 수 있다
  const consistent = (await sqlite.checkConnectionsConsistency()).result;
  const exists = (await sqlite.isConnection(DB, false)).result;
  const db = consistent && exists
    ? await sqlite.retrieveConnection(DB, false)
    : await sqlite.createConnection(DB, false, 'no-encryption', 1, false);
  if (!(await db.isDBOpen()).result) await db.open();
  return {
    exec: async (sql) => { await db.execute(sql, true); },
    query: async (sql, params = []) => (await db.query(sql, params)).values ?? [],
    batch: async (stmts) => {
      if (!stmts.length) return;
      await db.executeSet(stmts.map((s) => ({ statement: s.sql, values: s.params })), true);
    },
  };
}
