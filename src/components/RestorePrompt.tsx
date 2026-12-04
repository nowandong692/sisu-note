import { useState } from 'react';
import { LoginButtons } from './LoginButtons';
import { RestoreForm } from '../screens/RankingScreen';
import { onlineAvailable } from '../platform/online';
import { useStore } from '../state/store';

/**
 * 참여 정보가 없는 기기(처음이거나 브라우저 데이터를 지운 기기)에서 보이는 안내.
 * 브라우저 데이터를 지우면 이 기기의 기록과 복구 코드가 함께 지워져, 서버에 남아 있는 내 메모도 "내 것"으로 보이지 않는다.
 * 새 닉네임을 만들면 예전 닉네임과 갈라지므로, 먼저 로그인이나 복구 코드로 되찾도록 이끈다.
 */
export function RestorePrompt({ text }: { text: string }) {
  const store = useStore();
  const [code, setCode] = useState(false);
  if (store.online || !onlineAvailable()) return null;
  return (
    <div className="restore-prompt">
      <div className="small">{text}</div>
      {code ? (
        <RestoreForm onBack={() => setCode(false)} onDone={() => setCode(false)} backLabel="닫기" />
      ) : (
        <>
          <LoginButtons purpose="login" label={(n) => `${n} 로그인으로 되찾기`} />
          <button type="button" className="btn ghost small" onClick={() => setCode(true)}>복구 코드로 되찾기</button>
        </>
      )}
    </div>
  );
}
