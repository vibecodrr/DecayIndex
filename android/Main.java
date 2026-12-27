package uk.co.decayindex.community;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.view.*;
import android.widget.*;

public class Main extends Activity {
    private WebView web;
    private static final int SAVE_MAP = 45;
    private String exporting;
    // A save starts from a tap in the first-party page. No JavaScript interface,
    // filesystem path, generic download proxy or storage permission is exposed.
    private boolean trustedPage() {
        return !isFinishing() && !isDestroyed() && web != null && web.getUrl()!=null && internal(Uri.parse(web.getUrl()));
    }
    private void finishBackup(String id, String result) {
        if(!id.equals(exporting)) return;
        exporting=null;
        if(trustedPage()) web.evaluateJavascript("window.diBackupResult?.('"+id+"','"+result+"')",null);
        if("saved".equals(result)) Toast.makeText(this, "GeoJSON backup saved", Toast.LENGTH_SHORT).show();
        if("failed".equals(result)) Toast.makeText(this, "Could not save backup. Please try again.", Toast.LENGTH_LONG).show();
    }
    private void saveMap(String id) {
        if(exporting!=null || id==null || !id.matches("[0-9a-f]{24}")) return;
        exporting=id;
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType("application/geo+json")
            .putExtra(Intent.EXTRA_TITLE,"DecayIndex-"+new java.text.SimpleDateFormat("yyyy-MM-dd-HHmmss", java.util.Locale.ROOT).format(new java.util.Date())+".geojson");
        try { startActivityForResult(create,SAVE_MAP); }
        catch(Exception ignored) { finishBackup(id,"failed"); }
    }
    // Read bounded pieces under the WebView IPC limit, only after a destination was chosen.
    private void collectBackup(String id, Uri target, StringBuilder json) {
        if(!id.equals(exporting)) return;
        if(!trustedPage()) { finishBackup(id,"failed"); return; }
        web.evaluateJavascript("window.diBackupChunk?.('"+id+"',"+json.length()+")", raw -> {
            if(!id.equals(exporting)) return;
            try {
                Object next = new org.json.JSONTokener(raw).nextValue();
                if(!(next instanceof String)) { finishBackup(id,"failed"); return; }
                String piece = (String)next;
                if(piece.length()>49152 || json.length()+piece.length()>16000000) { finishBackup(id,"failed"); return; }
                if(!piece.isEmpty()) {
                    json.append(piece);
                    collectBackup(id,target,json);
                    return;
                }
                if(json.indexOf("{\"type\":\"FeatureCollection\",\"features\":[")!=0) { finishBackup(id,"failed"); return; }
                new Thread(() -> {
                    try(java.io.OutputStream out=getContentResolver().openOutputStream(target,"wt")) {
                        if(out==null) throw new java.io.IOException();
                        java.io.Writer writer=new java.io.OutputStreamWriter(out,java.nio.charset.StandardCharsets.UTF_8);
                        writer.append(json);
                        writer.close();
                    } catch(Exception ignored) {
                        runOnUiThread(() -> finishBackup(id,"failed"));
                        return;
                    }
                    runOnUiThread(() -> finishBackup(id,"saved"));
                }, "MapBackup").start();
            } catch(Exception ignored) { finishBackup(id,"failed"); }
        });
    }
    private void sharePage() {
        Uri page=Uri.parse(web.getUrl());
        String path=page.getEncodedPath();
        if(path==null || !path.matches("/(places|forum|kit|profile)/[A-Za-z0-9_.-]+")) return;
        Intent send=new Intent(Intent.ACTION_SEND).setType("text/plain")
            .putExtra(Intent.EXTRA_TEXT, "https://app.decayindex.co.uk"+path);
        try { startActivity(Intent.createChooser(send, "Share DecayIndex link")); }
        catch(Exception ignored) { Toast.makeText(this,"No sharing apps available",Toast.LENGTH_SHORT).show(); }
    }
    private static final String FINE = android.Manifest.permission.ACCESS_FINE_LOCATION;
    private static final String COARSE = android.Manifest.permission.ACCESS_COARSE_LOCATION;
    private boolean hasLocationPermission() {
        return checkSelfPermission(COARSE)==0 || checkSelfPermission(FINE)==0;
    }
    private void hideBars() {
        if(android.os.Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if(controller != null) {
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsets.Type.systemBars());
            }
        } else getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE |
            View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }
    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if(focused) hideBars();
    }
    private GeolocationPermissions.Callback locationCallback;
    private String locationOrigin;
    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] grants){
        super.onRequestPermissionsResult(code, permissions, grants);
        if(code==44 && web.getUrl()!=null && internal(Uri.parse(web.getUrl()))) {
            web.evaluateJavascript("window.dispatchEvent(new CustomEvent('diLocation',{detail:"+hasLocationPermission()+"}))",null);
        }
        if(code==43 && locationCallback!=null){
            locationCallback.invoke(locationOrigin, hasLocationPermission(),false);
            locationCallback=null;
        }
    }
    private ValueCallback<Uri[]> file;
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if(request==SAVE_MAP && exporting!=null) {
            Uri target=data==null?null:data.getData();
            if(result!=RESULT_OK) finishBackup(exporting,"cancelled");
            else if(target==null || !"content".equals(target.getScheme())) finishBackup(exporting,"failed");
            else collectBackup(exporting,target,new StringBuilder());
            return;
        }
        if (request != 42 || file == null) return;
        Uri uri = data == null ? null : data.getData();
        java.util.ArrayList<Uri> picked = new java.util.ArrayList<>();
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                for(int i=0;i<data.getClipData().getItemCount() && i<4;i++) {
                    Uri item = data.getClipData().getItemAt(i).getUri();
                    if(item != null && "content".equals(item.getScheme())) picked.add(item);
                }
            } else if(uri != null && "content".equals(uri.getScheme())) picked.add(uri);
        }
        file.onReceiveValue(picked.isEmpty()?null:picked.toArray(new Uri[0]));
        file = null;
    }
    private static boolean internal(Uri u) {
        return "https".equals(u.getScheme()) && ("decayindex.co.uk".equals(u.getHost()) || "app.decayindex.co.uk".equals(u.getHost())) && (u.getPort() == -1 || u.getPort() == 443);
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        Window window = getWindow();
        window.setNavigationBarColor(android.graphics.Color.TRANSPARENT);
        if(android.os.Build.VERSION.SDK_INT >= 29) window.setNavigationBarContrastEnforced(false);
        window.setStatusBarColor(android.graphics.Color.TRANSPARENT);
        if(android.os.Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false);
            window.setStatusBarContrastEnforced(false);
        }
        if(android.os.Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams params = window.getAttributes();
            params.layoutInDisplayCutoutMode = android.os.Build.VERSION.SDK_INT >= 30
                ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(params);
        }
        web = new WebView(this);
        web.setBackgroundColor(0xff111511);
        FrameLayout frame = new FrameLayout(this);
        frame.addView(web, -1, -1);
        frame.setOnApplyWindowInsetsListener((v,i) -> {
            if(android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = i.getInsets(WindowInsets.Type.navigationBars() | WindowInsets.Type.displayCutout());
                v.setPadding(safe.left,0,safe.right,i.getInsets(WindowInsets.Type.ime()).bottom);
            } else v.setPadding(i.getSystemWindowInsetLeft(),0,i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom()>100*getResources().getDisplayMetrics().density ? i.getSystemWindowInsetBottom() : 0);
            // Let the page draw behind the cutout and position controls with safe-area-inset-top.
            return i;
        });
        setContentView(frame);
        hideBars();
        WebSettings s = web.getSettings();
        s.setGeolocationEnabled(true);
        s.setUserAgentString(s.getUserAgentString() + " DecayIndexApp/10");
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("decayindex".equals(u.getScheme()) && ("backup".equals(u.getHost()) || "share".equals(u.getHost()))) {
                    if(request.isForMainFrame() && request.hasGesture() && trustedPage()) {
                        if("share".equals(u.getHost())) sharePage();
                        else saveMap(u.getQueryParameter("id"));
                    }
                    return true;
                }
                if ("decayindex://location".equals(u.toString())) {
                    if(request.isForMainFrame() && view.getUrl()!=null && internal(Uri.parse(view.getUrl()))) {
                        if(hasLocationPermission()) view.evaluateJavascript("window.dispatchEvent(new CustomEvent('diLocation',{detail:true}))",null);
                        else if(request.hasGesture()) requestPermissions(new String[]{FINE,COARSE},44);
                        else view.evaluateJavascript("window.dispatchEvent(new CustomEvent('diLocation',{detail:false}))",null);
                    }
                    return true;
                }
                if (internal(u)) return false;
                if ("https".equals(u.getScheme()) && request.isForMainFrame())
                    try { startActivity(new Intent(Intent.ACTION_VIEW,u)); } catch(Exception ignored) {}
                return true;
            }
            @Override public void onReceivedError(WebView view,WebResourceRequest request,WebResourceError error){
                if (!request.isForMainFrame()) return;
                Button retry = new Button(Main.this);
                retry.setText("Connection lost. Tap to retry DecayIndex");
                Uri failed=request.getUrl();
                retry.setOnClickListener(v -> {
                    setContentView(frame);
                    hideBars();
                    web.loadUrl(internal(failed)?failed.toString():"https://decayindex.co.uk/");
                });
                setContentView(retry);
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback){
                if(!internal(Uri.parse(origin)) || locationCallback!=null){callback.invoke(origin,false,false);return;}
                if(hasLocationPermission()){callback.invoke(origin,true,false);return;}
                locationCallback=callback;
                locationOrigin=origin;
                requestPermissions(new String[]{FINE,COARSE},43);
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params){
                if (!internal(Uri.parse(view.getUrl()))) return false;
                if (file != null) file.onReceiveValue(null);
                file = callback;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                for (String type : params.getAcceptTypes()) {
                    if (type.startsWith("image/")) { pick.setType("image/*"); break; }
                }
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(pick,42); }
                catch (Exception e) { file.onReceiveValue(null); file = null; }
                return true;
            }
        });
        web.setDownloadListener((url,ua,cd,mime,length)->{
            Uri u = Uri.parse(url);
            if(internal(u))try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception ignored){}
        });
        if(android.os.Build.VERSION.SDK_INT>=33)
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::onBackPressed);
        web.loadUrl("https://decayindex.co.uk/");
    }
    private void backInHistory() {
        if(web.getParent()!=null && web.isAttachedToWindow() && web.canGoBack()) web.goBack();
        else finish();
    }
    @Override public void onBackPressed(){
        if(!web.isAttachedToWindow() || !trustedPage()) { backInHistory(); return; }
        web.evaluateJavascript("!!window.diBack?.()", handled -> {
            if(!isDestroyed() && !isFinishing() && !"true".equals(handled)) backInHistory();
        });
    }
    @Override protected void onPause(){CookieManager.getInstance().flush();super.onPause();}
    @Override protected void onDestroy(){web.destroy();super.onDestroy();}
}
