package kr.gukgungrok.app;

import android.content.pm.ApplicationInfo;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 이 설치 파일이 어떤 빌드인지 알려 준다 (src/platform/buildInfo.ts).
 * - debuggable: 시험용 빌드면 true. 실제 광고 대신 구글 시험 광고를 띄워, 직접 써 보다 눌러도 무효 클릭이 되지 않게 한다.
 * - appId: 패키지 이름. 광고 시험용 APK(kr.gukgungrok.app.adtest)는 로그인 결과를 받을 수 없어 로그인 버튼을 숨긴다.
 */
@CapacitorPlugin(name = "BuildInfo")
public class BuildInfoPlugin extends Plugin {
    @PluginMethod
    public void get(PluginCall call) {
        boolean debuggable = (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        JSObject ret = new JSObject();
        ret.put("debuggable", debuggable);
        ret.put("appId", getContext().getPackageName());
        call.resolve(ret);
    }
}
