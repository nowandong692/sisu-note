import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { StoreProvider } from './state/store';
import { repository } from './storage';
import './styles.css';
import { applySavedAppearance } from './platform/theme';
import { AdminPage } from './screens/AdminPage';
import { appReturnUrl, takeLoginReturn } from './platform/login';
import { isNativeApp } from './platform/native';
import { startBilling } from './platform/billing';

applySavedAppearance();

// 안드로이드 앱: 광고 제거 구독 중인지 구글 플레이에 물어본다 (확인되기 전에는 광고를 띄우지 않는다)
startBilling();

// 기기 화면의 긴 변이 700px보다 짧으면(iPhone SE 667px) 습사 탭 인사를 한 줄로 줄인다 (styles.css .short-screen).
// mini(812px)·갤럭시 S24(780px)처럼 세로가 넉넉한 폰은 두 줄 그대로 다 보여 준다
if (Math.max(screen.width, screen.height) < 700) document.documentElement.classList.add('short-screen');

// 브라우저에 이 앱 저장소를 함부로 비우지 말아 달라고 부탁한다 (저장 공간이 모자랄 때 먼저 지우는 대상에서 빠진다).
// 홈 화면에 추가한 앱이면 대개 바로 허락된다. 거절돼도 앱은 그대로 쓴다
void navigator.storage?.persist?.().catch(() => false);

/** 주소가 #admin이면 앱 대신 관리자 페이지를 연다 (앱 안에는 들어가는 버튼이 없다) */
const isAdmin = () => location.hash === '#admin';
const admin = isAdmin();
window.addEventListener('hashchange', () => { if (isAdmin() !== admin) location.reload(); });

// 안드로이드 앱에서 시작한 로그인이 이 웹 주소로 돌아왔으면 (앱이 연 크롬 탭 안), 결과를 앱으로 넘기고 앱 화면은 그리지 않는다
const toApp = isNativeApp() ? null : appReturnUrl(location.search);
if (toApp) location.replace(toApp);

// 카카오·구글 로그인 화면에서 돌아왔으면, 화면을 그리기 전에 주소를 원래 탭으로 돌려놓고 결과만 넘긴다
const loginReturn = admin || toApp ? null : takeLoginReturn();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {toApp ? (
      <div className="app"><section className="card" style={{ marginTop: 48, textAlign: 'center' }}>
        <p>로그인했습니다. 국궁록 앱으로 돌아갑니다.</p>
        <p><a className="btn" style={{ textDecoration: 'none' }} href={toApp}>앱으로 돌아가기</a></p>
      </section></div>
    ) : admin ? <AdminPage /> : (
      <StoreProvider repo={repository}>
        <App loginReturn={loginReturn} />
      </StoreProvider>
    )}
  </StrictMode>,
);
