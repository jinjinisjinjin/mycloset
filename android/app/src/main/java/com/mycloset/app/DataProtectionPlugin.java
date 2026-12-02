package com.mycloset.app;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.*;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "DataProtection")
public class DataProtectionPlugin extends Plugin {
    private static final String ALIAS = "closet_session_v1";
    private SharedPreferences prefs() { return getContext().getSharedPreferences("closet_secure_session", 0); }
    private synchronized javax.crypto.SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore"); store.load(null);
        if (!store.containsAlias(ALIAS)) {
            KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            gen.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
            gen.generateKey();
        }
        return (javax.crypto.SecretKey) store.getKey(ALIAS, null);
    }
    @PluginMethod public void getSession(PluginCall call) {
        try {
            String name = call.getString("key"); if (name == null) throw new IllegalArgumentException();
            String saved = prefs().getString(name, null); JSObject result = new JSObject();
            if (saved == null) result.put("value", org.json.JSONObject.NULL);
            else {
                String[] parts = saved.split(":", 2); Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
                cipher.updateAAD(name.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                result.put("value", new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), java.nio.charset.StandardCharsets.UTF_8));
            }
            call.resolve(result);
        } catch (Exception e) { call.reject("登录凭证无法恢复，请重新登录", "SESSION_STORAGE_ERROR"); }
    }
    @PluginMethod public void setSession(PluginCall call) {
        try {
            String name = call.getString("key"), value = call.getString("value");
            if (name == null || value == null) throw new IllegalArgumentException();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.ENCRYPT_MODE, key());
            cipher.updateAAD(name.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            String encrypted = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":" +
                Base64.encodeToString(cipher.doFinal(value.getBytes(java.nio.charset.StandardCharsets.UTF_8)), Base64.NO_WRAP);
            if (!prefs().edit().putString(name, encrypted).commit()) throw new IOException();
            call.resolve();
        } catch (Exception e) { call.reject("登录凭证未能安全保存", "SESSION_STORAGE_ERROR"); }
    }
    @PluginMethod public void removeSession(PluginCall call) {
        String name = call.getString("key");
        if (name == null || !prefs().edit().remove(name).commit()) call.reject("登录凭证清理失败"); else call.resolve();
    }
    @PluginMethod public void clearSessions(PluginCall call) {
        if (prefs().edit().clear().commit()) call.resolve(); else call.reject("登录凭证清理失败");
    }
    @PluginMethod public void saveBackup(PluginCall call) {
        try {
            File source = new File(call.getString("path", "")).getCanonicalFile();
            File allowed = new File(getContext().getCacheDir(), "backup_exports").getCanonicalFile();
            if (!source.getPath().startsWith(allowed.getPath()+File.separator) || !source.isFile()) throw new IOException();
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, call.getString("name", "穿什么呀备份.zip"));
            startActivityForResult(call, intent, "backupSaved");
        } catch (Exception e) { call.reject("无法打开保存窗口，请重试"); }
    }
    @ActivityCallback private void backupSaved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            new File(call.getString("path", "")).delete();
            JSObject out = new JSObject(); out.put("cancelled", true); call.resolve(out); return;
        }
        execute(() -> {
            try {
                try (InputStream in = new FileInputStream(call.getString("path"));
                     OutputStream out = getContext().getContentResolver().openOutputStream(result.getData().getData(), "wt")) {
                    if (out == null) throw new IOException();
                    byte[] buffer = new byte[65536]; int count;
                    while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
                    out.flush();
                }
                // Closing the document may still fail; report success only afterward.
                JSObject value = new JSObject(); value.put("cancelled", false); call.resolve(value);
            } catch (Exception e) {
                try { getContext().getContentResolver().delete(result.getData().getData(), null, null); } catch (Exception ignored) {}
                call.reject("备份没有保存完整，请检查空间并重新导出");
            }
            finally { new File(call.getString("path", "")).delete(); }
        });
    }
}
