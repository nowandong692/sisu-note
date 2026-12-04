import { Sheet } from './ui';
import { useStore } from '../state/store';
import type { Palette, TextSize, ThemeMode } from '../domain/types';

// eslint-disable-next-line react-refresh/only-export-components
export const TEXT_SIZES: [TextSize, string][] = [[1, '보통'], [2, '크게'], [3, '아주 크게']];

/**
 * 처음 온 사람에게 한 번만 글자 크기를 묻는다. 누르는 대로 앱 전체 글자가 바로 바뀌어 미리 볼 수 있다.
 * 고르지 않고 닫아도 지금 크기로 정한 것으로 보고 다시 묻지 않는다 (나중에 설정 > 화면에서 바꾼다).
 */
export function TextSizeWelcome({ onDone }: { onDone: () => void }) {
  const { settings, updateSettings } = useStore();
  const cur = settings.appearance ?? { mode: 'system' as ThemeMode, palette: 'hong' as Palette };
  const text = cur.text ?? 1;
  const pick = (t: TextSize) => updateSettings({ appearance: { ...cur, text: t } });
  const done = () => { if (cur.text == null) pick(1); onDone(); };
  return (
    <Sheet title="글자 크기를 골라 주세요" onClose={done}>
      <div className="small muted">누르면 화면 글자가 바로 바뀝니다. 읽기 편한 크기를 고르세요.</div>
      <div className="ts-welcome" role="group" aria-label="글자 크기">
        {TEXT_SIZES.map(([t, l]) => (
          <button key={t} className={text === t ? 'on' : ''} aria-pressed={text === t} onClick={() => pick(t)}>
            <span className={`ts-check ${text === t ? 'on' : ''}`} aria-hidden="true">{text === t ? '✓' : ''}</span>
            <b>{l}</b>
            <span className="ts-line" aria-hidden="true" style={{ fontSize: `${15 * [1, 1.25, 1.5][t - 1]}px` }}>오늘 5순 18중</span>
          </button>
        ))}
      </div>
      <div className="small muted">나중에 설정 &gt; 화면에서 언제든 바꿀 수 있습니다.</div>
      <button className="btn" onClick={done}>이 크기로 시작하기</button>
    </Sheet>
  );
}
