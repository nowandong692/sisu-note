import { isNativeApp } from './native';

/**
 * 파일 내보내기. 웹에서는 브라우저 다운로드를 쓰고,
 * 안드로이드 앱에서는 앱 임시 폴더에 쓴 뒤 공유 창을 띄운다 (드라이브·카톡·파일 앱 등으로 보낸다).
 */
export async function saveTextFile(filename: string, text: string, mime = 'text/csv'): Promise<void> {
  if (isNativeApp()) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    const { uri } = await Filesystem.writeFile({
      path: filename, data: '﻿' + text, directory: Directory.Cache, encoding: Encoding.UTF8,
    });
    try {
      await Share.share({ title: filename, files: [uri] });
    } catch {
      /* 공유 창을 닫았으면 그대로 둔다 */
    }
    return;
  }
  const blob = new Blob(['﻿' + text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
