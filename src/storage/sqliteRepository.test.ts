import 'fake-indexeddb/auto';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../domain/types';
import type { DayNote, End, Gear } from '../domain/types';
import { IndexedDbRepository } from './indexedDbRepository';
import { openNativeRepository } from './nativeRepository';
import type { Repository } from './repository';
import { MIGRATED_KEY, SqliteRepository, type SqlDriver } from './sqliteRepository';

/** 앱의 플러그인 대신 node:sqlite로 같은 통로를 만든다. 파일 하나를 여러 번 여는 것처럼 같은 DB를 돌려줄 수 있다 */
function nodeDriver(db = new DatabaseSync(':memory:'), opts: { failBatchAfter?: number } = {}): SqlDriver & { db: DatabaseSync } {
  let batches = 0;
  return {
    db,
    exec: async (sql) => { db.exec(sql); },
    query: async (sql, params = []) => db.prepare(sql).all(...(params as never[])) as Record<string, unknown>[],
    batch: async (stmts) => {
      db.exec('BEGIN');
      try {
        if (opts.failBatchAfter !== undefined && batches++ >= opts.failBatchAfter) {
          db.prepare(stmts[0].sql).run(...(stmts[0].params as never[]));
          throw new Error('중간에 끊김');
        }
        for (const s of stmts) db.prepare(s.sql).run(...(s.params as never[]));
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

const gear: Gear = { id: 'g1', category: 'bow', nickname: '검은 활', startedOn: '2026-11-01', archived: false, updatedAt: 1 };
const end: End = { id: 'e1', date: '2026-11-12', recordedAt: 1, bowId: 'g1', ringId: null, arrowId: null, shots: [], tags: ['줌손'], memo: '메모', updatedAt: 1 };
const day: DayNote = { date: '2026-11-12', memo: '사범님: 줌손 더 밀기', updatedAt: 1 };

describe('SQLite 저장소', () => {
  it('처음에는 비어 있고 기본 설정을 돌려준다', async () => {
    expect(await new SqliteRepository(nodeDriver()).loadAll()).toEqual({ gear: [], ends: [], days: [], settings: DEFAULT_SETTINGS });
  });

  it('장비, 순, 설정을 저장하고 다시 열어도 그대로다', async () => {
    const d = nodeDriver();
    const repo = new SqliteRepository(d);
    await repo.putGear(gear);
    await repo.putEnd(end);
    await repo.saveSettings({ ...DEFAULT_SETTINGS, hand: 'left', grid: false });
    const again = await new SqliteRepository(nodeDriver(d.db)).loadAll();
    expect(again.gear).toEqual([gear]);
    expect(again.ends).toEqual([end]);
    expect(again.settings.hand).toBe('left');
    expect(again.settings.grid).toBe(false);
    await repo.deleteEnd('e1');
    expect((await repo.loadAll()).ends).toEqual([]);
  });

  it('장비를 지우면 그 장비를 쓴 기록은 남고 장비만 비운다', async () => {
    const repo = new SqliteRepository(nodeDriver());
    await repo.putGear(gear);
    await repo.putEnd(end);
    await repo.putEnd({ ...end, id: 'e2', bowId: 'g2', ringId: 'g1', stringId: 'g1' });
    await repo.deleteGear('g1');
    const d = await repo.loadAll();
    expect(d.gear).toEqual([]);
    expect(d.ends.map((e) => [e.id, e.bowId, e.ringId, e.stringId])).toEqual([['e1', null, null, undefined], ['e2', 'g2', null, null]]);
  });

  it('replaceAll은 기존 기록을 모두 바꾸고, days를 줄 때만 하루 메모도 바꾼다', async () => {
    const repo = new SqliteRepository(nodeDriver());
    await repo.putEnd(end);
    await repo.putDay(day);
    await repo.replaceAll({ gear: [gear], ends: [] });
    let d = await repo.loadAll();
    expect(d.ends).toEqual([]);
    expect(d.gear).toEqual([gear]);
    expect(d.days).toEqual([day]);
    await repo.replaceAll({ gear: [], ends: [], days: [] });
    d = await repo.loadAll();
    expect(d.days).toEqual([]);
  });

  it('하루 메모: 비우면 지우고, 초안이 있으면 남긴다', async () => {
    const repo = new SqliteRepository(nodeDriver());
    await repo.putDay(day);
    await repo.putDay({ date: '2026-11-13', memo: '바람 셌음', updatedAt: 2 });
    await repo.putDay({ ...day, memo: '  ', updatedAt: 3 });
    expect((await repo.loadAll()).days.map((x) => x.date)).toEqual(['2026-11-13']);
    await repo.putDay({ date: '2026-11-16', memo: '', share: 'all', draft: '아직 확인 전', updatedAt: 1 });
    expect((await repo.loadAll()).days.map((x) => x.date)).toEqual(['2026-11-13', '2026-11-16']);
  });

  it('한 번에 여러 저장을 걸어도 장비 지우기와 엇갈리지 않는다', async () => {
    const repo = new SqliteRepository(nodeDriver());
    await repo.putGear(gear);
    await Promise.all([repo.putEnd(end), repo.deleteGear('g1'), repo.putEnd({ ...end, id: 'e3', bowId: 'g1' })]);
    const ends = (await repo.loadAll()).ends;
    expect(ends.find((e) => e.id === 'e1')?.bowId).toBeNull();
    expect(ends.find((e) => e.id === 'e3')?.bowId).toBe('g1');
  });

  it('IndexedDB 구현과 같은 일을 하면 같은 결과를 돌려준다 (정렬 포함)', async () => {
    const run = async (r: Repository) => {
      await r.putGear({ ...gear, id: 'g2' });
      await r.putGear(gear);
      await r.putEnd({ ...end, id: 'b', date: '2026-11-20' });
      await r.putEnd({ ...end, id: 'c', date: '2026-11-03' });
      await r.putEnd({ ...end, id: 'a', date: '2026-11-20' });
      await r.putDay({ ...day, date: '2026-11-20' });
      await r.putDay(day);
      await r.deleteGear('g2');
      await r.saveSettings({ ...DEFAULT_SETTINGS, hand: 'left' });
      return r.loadAll();
    };
    expect(await run(new SqliteRepository(nodeDriver()))).toEqual(await run(new IndexedDbRepository('t-parity')));
  });
});

describe('앱 첫 실행: 예전 기록 옮기기', () => {
  async function oldDevice(name: string) {
    const idb = new IndexedDbRepository(name);
    await idb.putGear(gear);
    await idb.putEnd(end);
    await idb.putEnd({ ...end, id: 'e2', date: '2026-11-01' });
    await idb.putDay(day);
    await idb.saveSettings({ ...DEFAULT_SETTINGS, hand: 'left', grid: false });
    return { before: await idb.loadAll(), old: () => new IndexedDbRepository(name) };
  }

  it('예전 저장소의 장비·기록·하루 메모·설정을 모두 옮기고, 예전 저장소는 그대로 둔다', async () => {
    const { before, old } = await oldDevice('m-all');
    const d = nodeDriver();
    const repo = await openNativeRepository(async () => d, old);
    expect(repo).toBeInstanceOf(SqliteRepository);
    expect(await repo.loadAll()).toEqual(before);
    expect(await old().loadAll()).toEqual(before);
    const mark = d.db.prepare('SELECT value FROM kv WHERE key = ?').get(MIGRATED_KEY) as { value: string };
    expect(JSON.parse(mark.value)).toMatchObject({ gear: 1, ends: 2, days: 1 });
  });

  it('한 번 옮긴 뒤에는 다시 옮기지 않는다 (앱에서 지운 기록이 되살아나지 않음)', async () => {
    const { old } = await oldDevice('m-once');
    const d = nodeDriver();
    const first = await openNativeRepository(async () => d, old);
    await first.deleteEnd('e1');
    const second = await openNativeRepository(async () => nodeDriver(d.db), old);
    expect((await second.loadAll()).ends.map((e) => e.id)).toEqual(['e2']);
  });

  it('설정을 한 번도 바꾸지 않은 예전 기기는 설정을 적지 않는다 (기본값을 그대로 따른다)', async () => {
    const idb = new IndexedDbRepository('m-nosettings');
    await idb.putEnd(end);
    const d = nodeDriver();
    await openNativeRepository(async () => d, () => new IndexedDbRepository('m-nosettings'));
    expect(d.db.prepare("SELECT * FROM kv WHERE key = 'settings'").all()).toEqual([]);
  });

  it('옮기다 끊기면 아무것도 안 옮겨진 채로 두고, 다음 실행 때 다시 옮긴다. 그사이 앱에 적은 기록은 덮지 않는다', async () => {
    const { before, old } = await oldDevice('m-retry');
    const db = new DatabaseSync(':memory:');
    const broken = await openNativeRepository(async () => nodeDriver(db, { failBatchAfter: 0 }), old);
    expect((await new SqliteRepository(nodeDriver(db)).loadAll()).ends).toEqual([]);
    expect(broken).toBeInstanceOf(SqliteRepository);
    // 그사이 앱에서 e1 기록을 고쳤다
    const edited = { ...end, memo: '앱에서 고침', updatedAt: 9 };
    await new SqliteRepository(nodeDriver(db)).putEnd(edited);
    const repo = await openNativeRepository(async () => nodeDriver(db), old);
    const after = await repo.loadAll();
    expect(after.ends).toEqual([before.ends[0], edited]);
    expect(after.gear).toEqual(before.gear);
  });

  it('SQLite를 못 열면 예전 저장소를 그대로 써서 기록이 보인다', async () => {
    const { before, old } = await oldDevice('m-fallback');
    const repo = await openNativeRepository(async () => { throw new Error('플러그인 없음'); }, old);
    expect(repo).toBeInstanceOf(IndexedDbRepository);
    expect(await repo.loadAll()).toEqual(before);
  });

  it('처음 설치한 기기(예전 기록 없음)도 빈 채로 열린다', async () => {
    const repo = await openNativeRepository(async () => nodeDriver(), () => new IndexedDbRepository('m-fresh'));
    expect(await repo.loadAll()).toEqual({ gear: [], ends: [], days: [], settings: DEFAULT_SETTINGS });
  });
});
