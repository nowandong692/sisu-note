import { isNativeApp } from '../platform/native';
import { IndexedDbRepository } from './indexedDbRepository';
import type { Repository } from './repository';

/**
 * 웹(PWA)은 IndexedDB, 안드로이드 앱은 SQLite에 기록을 둔다.
 * SQLite 쪽 코드는 앱에서만 불러오므로 웹 화면에는 실리지 않는다.
 */
let backend: Promise<Repository> | null = null;
const open = (): Promise<Repository> => (backend ??= isNativeApp()
  ? Promise.all([import('./nativeRepository'), import('./capacitorSqlite')])
    .then(([n, c]) => n.openNativeRepository(c.openCapacitorSqlite))
  : Promise.resolve(new IndexedDbRepository()));

export const repository: Repository = {
  loadAll: () => open().then((r) => r.loadAll()),
  putGear: (g) => open().then((r) => r.putGear(g)),
  deleteGear: (id) => open().then((r) => r.deleteGear(id)),
  putEnd: (e) => open().then((r) => r.putEnd(e)),
  deleteEnd: (id) => open().then((r) => r.deleteEnd(id)),
  putDay: (d) => open().then((r) => r.putDay(d)),
  saveSettings: (s) => open().then((r) => r.saveSettings(s)),
  replaceAll: (data) => open().then((r) => r.replaceAll(data)),
};
export type { Repository };
