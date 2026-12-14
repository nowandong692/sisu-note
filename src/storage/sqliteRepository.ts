import type { DayNote, End, Gear, Settings } from '../domain/types';
import { DEFAULT_SETTINGS } from '../domain/types';
import type { Repository } from './repository';

/** SQLite에 문장을 보내는 최소한의 통로. 앱에서는 Capacitor SQLite 플러그인, 시험에서는 node:sqlite로 채운다 */
export interface SqlDriver {
  /** 표 만들기처럼 값이 없는 문장들 (세미콜론으로 이어 붙여도 된다) */
  exec(sql: string): Promise<void>;
  query(sql: string, params?: unknown[]): Promise<Record<string, unknown>[]>;
  /** 여러 문장을 한 트랜잭션으로: 모두 되거나, 하나도 안 된다 */
  batch(stmts: { sql: string; params: unknown[] }[]): Promise<void>;
}

type Stmt = { sql: string; params: unknown[] };

const SCHEMA = `
CREATE TABLE IF NOT EXISTS gear (id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ends (id TEXT PRIMARY KEY NOT NULL, date TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ends_date ON ends (date);
CREATE TABLE IF NOT EXISTS days (date TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
`;

/** 예전(IndexedDB) 기록을 옮겼다는 표시. 이게 있으면 다시 옮기지 않는다 */
export const MIGRATED_KEY = 'migratedFromIndexedDb';

const putGear = (g: Gear): Stmt => ({ sql: 'INSERT OR REPLACE INTO gear (id, data) VALUES (?, ?)', params: [g.id, JSON.stringify(g)] });
const putEnd = (e: End): Stmt => ({ sql: 'INSERT OR REPLACE INTO ends (id, date, data) VALUES (?, ?, ?)', params: [e.id, e.date, JSON.stringify(e)] });
const putDay = (d: DayNote): Stmt => ({ sql: 'INSERT OR REPLACE INTO days (date, data) VALUES (?, ?)', params: [d.date, JSON.stringify(d)] });
const putKv = (key: string, value: unknown): Stmt => ({ sql: 'INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', params: [key, JSON.stringify(value)] });
/** 이미 있으면 건드리지 않는다 (옮기기에서 앱에 먼저 적힌 기록을 덮지 않도록) */
const keep = (s: Stmt): Stmt => ({ ...s, sql: s.sql.replace('INSERT OR REPLACE', 'INSERT OR IGNORE') });

/**
 * 안드로이드 앱의 기록 저장소. 한 줄에 기록 하나를 JSON으로 통째로 담는다
 * (기록에 칸이 늘어도 표를 고칠 필요가 없고, IndexedDB 구현과 똑같은 값을 돌려준다).
 * 정렬도 IndexedDB 구현과 같게 맞춘다: 장비는 id, 순은 날짜·id, 하루 메모는 날짜 차례.
 */
export class SqliteRepository implements Repository {
  private ready: Promise<void>;
  /** 읽고-고치고-쓰는 작업(장비 지우기)이 다른 저장과 엇갈리지 않도록 한 줄로 세운다 */
  private queue: Promise<unknown> = Promise.resolve();

  private db: SqlDriver;

  constructor(db: SqlDriver) {
    this.db = db;
    this.ready = db.exec(SCHEMA);
  }

  private run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(() => this.ready).then(fn);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async rows<T>(sql: string, col = 'data'): Promise<T[]> {
    return (await this.db.query(sql)).map((r) => JSON.parse(String(r[col])) as T);
  }

  private async kv(key: string): Promise<unknown> {
    const r = await this.db.query('SELECT value FROM kv WHERE key = ?', [key]);
    return r.length ? JSON.parse(String(r[0].value)) : undefined;
  }

  loadAll() {
    return this.run(async () => {
      const gear = await this.rows<Gear>('SELECT data FROM gear ORDER BY id');
      const ends = await this.rows<End>('SELECT data FROM ends ORDER BY date, id');
      const days = await this.rows<DayNote>('SELECT data FROM days ORDER BY date');
      const s = (await this.kv('settings')) as Partial<Settings> | undefined;
      const settings = { ...DEFAULT_SETTINGS, ...(s ?? {}) };
      return { gear, ends, days, settings };
    });
  }

  putGear(g: Gear) {
    return this.run(() => this.db.batch([putGear(g)]));
  }

  deleteGear(id: string) {
    return this.run(async () => {
      const stmts: Stmt[] = [{ sql: 'DELETE FROM gear WHERE id = ?', params: [id] }];
      for (const e of await this.rows<End>('SELECT data FROM ends')) {
        if (e.bowId !== id && e.ringId !== id && e.arrowId !== id && e.stringId !== id) continue;
        const next = { ...e };
        if (next.bowId === id) next.bowId = null;
        if (next.ringId === id) next.ringId = null;
        if (next.arrowId === id) next.arrowId = null;
        if (next.stringId === id) next.stringId = null;
        stmts.push(putEnd(next));
      }
      await this.db.batch(stmts);
    });
  }

  putEnd(e: End) {
    return this.run(() => this.db.batch([putEnd(e)]));
  }

  deleteEnd(id: string) {
    return this.run(() => this.db.batch([{ sql: 'DELETE FROM ends WHERE id = ?', params: [id] }]));
  }

  putDay(d: DayNote) {
    return this.run(() => this.db.batch([
      d.memo.trim() || d.draft?.trim() ? putDay(d) : { sql: 'DELETE FROM days WHERE date = ?', params: [d.date] },
    ]));
  }

  saveSettings(s: Settings) {
    return this.run(() => this.db.batch([putKv('settings', s)]));
  }

  replaceAll(data: { gear: Gear[]; ends: End[]; days?: DayNote[] }) {
    return this.run(() => this.db.batch([
      { sql: 'DELETE FROM gear', params: [] },
      { sql: 'DELETE FROM ends', params: [] },
      ...data.gear.map(putGear),
      ...data.ends.map(putEnd),
      ...(data.days ? [{ sql: 'DELETE FROM days', params: [] }, ...data.days.map(putDay)] : []),
    ]));
  }

  /** 예전 기록을 이미 옮겼는지 */
  isMigrated() {
    return this.run(async () => (await this.kv(MIGRATED_KEY)) !== undefined);
  }

  /**
   * 예전 저장소(IndexedDB)의 기록을 한 번에 옮기고, 옮겼다고 적는다. 한 트랜잭션이라 중간에 끊기면 아무것도 안 옮겨진 채로 남아
   * 다음 실행 때 다시 옮긴다. 이미 이 저장소에 있는 기록·설정은 덮지 않는다.
   */
  importOnce(old: { gear: Gear[]; ends: End[]; days: DayNote[]; settings?: Partial<Settings> }) {
    return this.run(() => this.db.batch([
      ...old.gear.map((g) => keep(putGear(g))),
      ...old.ends.map((e) => keep(putEnd(e))),
      ...old.days.map((d) => keep(putDay(d))),
      ...(old.settings ? [keep(putKv('settings', old.settings))] : []),
      putKv(MIGRATED_KEY, { at: Date.now(), gear: old.gear.length, ends: old.ends.length, days: old.days.length }),
    ]));
  }
}
