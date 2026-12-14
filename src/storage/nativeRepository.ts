import { IndexedDbRepository } from './indexedDbRepository';
import type { Repository } from './repository';
import { SqliteRepository, type SqlDriver } from './sqliteRepository';

/**
 * 안드로이드 앱의 저장소를 연다: SQLite. 처음 열 때 예전 저장소(웹뷰 IndexedDB)에 쌓인 기록을 한 번 옮긴다.
 * 예전 저장소는 지우지 않고 그대로 둔다 (만일을 위한 사본).
 * SQLite를 못 열면 기록이 사라져 보이지 않도록 예전 저장소를 그대로 쓴다.
 */
export async function openNativeRepository(
  openDriver: () => Promise<SqlDriver>,
  oldDb: () => IndexedDbRepository = () => new IndexedDbRepository(),
): Promise<Repository> {
  let sql: SqliteRepository;
  try {
    sql = new SqliteRepository(await openDriver());
    if (await sql.isMigrated()) return sql;
  } catch (e) {
    console.error('SQLite 저장소를 열지 못해 예전 저장소를 씁니다', e);
    return oldDb();
  }
  const idb = oldDb();
  try {
    await sql.importOnce(await idb.loadForMigration());
  } catch (e) {
    // 옮기기는 한 트랜잭션이라 실패하면 아무것도 안 바뀐다. 다음 실행 때 다시 해 본다.
    // 그동안 새로 적는 기록은 SQLite에 쌓이고, 나중에 옮길 때 덮이지 않는다
    console.error('예전 기록을 SQLite로 옮기지 못했습니다. 다음 실행 때 다시 합니다', e);
  } finally {
    idb.close();
  }
  return sql;
}
