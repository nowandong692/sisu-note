package kr.gukgungrok.app;

import android.content.pm.ApplicationInfo;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 이 설치 파일이 시험용(debug) 빌드인지 알려 준다.
 * 시험용 APK에는 실제 광고 대신 구글 시험 광고를 띄워, 직접 써 보다 광고를 눌러도 무효 클릭이 되지 않게 한다 (src/platform/ads.ts).
 */
@CapacitorPlugin(name = "BuildInfo")
public class BuildInfoPlugin extends Plugin {
    @PluginMethod
    public void get(PluginCall call) {
        boolean debuggable = (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        JSObject ret = new JSObject();
        ret.put("debuggable", debuggable);
        call.resolve(ret);
    }
}
