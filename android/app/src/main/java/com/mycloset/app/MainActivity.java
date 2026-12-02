package com.mycloset.app;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle state) {
        registerPlugin(DataProtectionPlugin.class);
        super.onCreate(state);
    }
}
