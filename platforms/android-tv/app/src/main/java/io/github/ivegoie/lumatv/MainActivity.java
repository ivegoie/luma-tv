package io.github.ivegoie.lumatv;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.media.tv.TvContract;
import android.speech.RecognizerIntent;
import android.webkit.ConsoleMessage;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceError;
import android.webkit.WebResourceResponse;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Installed TV launcher for hosted LUMA. No JavaScript interface is exposed to the page. The page asks for three things by
 * writing a console line that starts with "luma-native:" (voice search, the home screen's continue-watching row, updating
 * this app), and is answered only through window.lumaVoice / window.lumaOpen / window.lumaUpdate with values this class has checked.
 */
public final class MainActivity extends Activity {
    private static final String APP_URL = "https://ivegoie.github.io/luma-tv/index.html";
    private static final String NATIVE = "luma-native:";
    private static final String APK_URL = "https://ivegoie.github.io/luma-tv/luma.apk";
    private static final String INSTALLED = "io.github.ivegoie.lumatv.INSTALLED";
    private static final int VOICE = 7;
    private boolean updating;
    private WebView web;
    private LinearLayout root;
    private View errorPanel;
    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(Color.rgb(11,12,16));
        // No system keyboard: it steals the D-pad whenever focus crosses a field. LUMA has its own on-screen keyboard.
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_ALT_FOCUSABLE_IM, WindowManager.LayoutParams.FLAG_ALT_FOCUSABLE_IM);
        if(BuildConfig.DEVTOOLS) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this); web.setBackgroundColor(Color.BLACK); web.setFocusable(true); web.setFocusableInTouchMode(true);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true); settings.setDomStorageEnabled(true); settings.setMediaPlaybackRequiresUserGesture(false);
        // Chromecast/Google TV user agents lack "TV"; the frontend needs it to pick its light TV mode.
        settings.setUserAgentString(settings.getUserAgentString()+" LumaAndroidTV/5"); // the number tells the page which native requests this build understands
        settings.setAllowFileAccess(false); settings.setAllowContentAccess(false); settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage message) {
                String text=message.message(), page=web.getUrl();
                if(text==null||!text.startsWith(NATIVE)||page==null||!page.startsWith("https://ivegoie.github.io/luma-tv/")) return super.onConsoleMessage(message);
                try { command(new JSONObject(text.substring(NATIVE.length()))); } catch(Exception ignored) { }
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                Uri url=request.getUrl();
                return !("https".equals(url.getScheme()) && "ivegoie.github.io".equals(url.getHost()) && url.getPath()!=null && url.getPath().startsWith("/luma-tv/"));
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) { if(request.isForMainFrame()) showError(); }
            // A 404 or 503 page (GitHub Pages mid-deploy) has no way back: the same retry panel as an offline start.
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) { if(request.isForMainFrame()&&response.getStatusCode()>=400) showError(); }
            // The page's process died (often memory on small TVs): a fresh WebView instead of the whole app closing.
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) { restart(); return true; }
        });
        root.addView(web, new LinearLayout.LayoutParams(-1,-1)); setContentView(root);
        web.loadUrl(startUrl(getIntent())); web.requestFocus();
    }
    /** A title picked on the TV's home screen arrives as luma://open/movie/tt1234567; anything else starts LUMA normally. */
    private static String[] opened(Intent intent) {
        Uri data=intent==null?null:intent.getData();
        if(data==null||!"luma".equals(data.getScheme())||!"open".equals(data.getHost())) return null;
        List<String> parts=data.getPathSegments();
        if(parts.size()!=2||!parts.get(0).matches("movie|series")||!parts.get(1).matches("tt\\d{5,10}")) return null;
        return new String[]{parts.get(0),parts.get(1)};
    }
    private static String startUrl(Intent intent) { String[] title=opened(intent); return title==null?APP_URL:APP_URL+"#open="+title[0]+":"+title[1]; }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if(INSTALLED.equals(intent.getAction())) { installed(intent); return; }
        setIntent(intent);
        String[] title=opened(intent);
        if(title!=null&&errorPanel==null) web.evaluateJavascript("window.lumaOpen&&window.lumaOpen('"+title[0]+"','"+title[1]+"')",null);
    }
    private void command(JSONObject request) {
        String what=request.optString("do");
        if("voice".equals(what)) {
            Intent listen=new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            listen.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            listen.putExtra(RecognizerIntent.EXTRA_LANGUAGE,"hr-HR"); listen.putExtra(RecognizerIntent.EXTRA_PROMPT,"Reci naslov ili glumca");
            try { startActivityForResult(listen,VOICE); } catch(Exception none) { heard(null); } // no speech service on this TV
        } else if("watchnext".equals(what)) {
            final JSONArray items=request.optJSONArray("items");
            if(items!=null) new Thread(() -> watchNext(items)).start();
        } else if("update".equals(what)) update();
    }
    /** Downloads the published app and hands it to the system installer, which asks the viewer before it replaces anything. The address is fixed here; the page cannot choose it. */
    private void update() {
        if(updating) return;
        updating=true;
        new Thread(() -> {
            PackageInstaller installer=getPackageManager().getPackageInstaller(); int id=-1;
            try {
                PackageInstaller.SessionParams params=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(getPackageName());
                id=installer.createSession(params);
                try(PackageInstaller.Session session=installer.openSession(id)) {
                    HttpURLConnection link=(HttpURLConnection)new URL(APK_URL).openConnection(); link.setConnectTimeout(15000); link.setReadTimeout(30000);
                    try(InputStream in=link.getInputStream(); OutputStream out=session.openWrite("luma.apk",0,-1)) {
                        byte[] part=new byte[65536]; long total=0; int n;
                        while((n=in.read(part))>0) { total+=n; if(total>20_000_000) throw new java.io.IOException("too large"); out.write(part,0,n); }
                        session.fsync(out);
                    } finally { link.disconnect(); }
                    PendingIntent done=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class).setAction(INSTALLED),PendingIntent.FLAG_UPDATE_CURRENT|(Build.VERSION.SDK_INT>=31?PendingIntent.FLAG_MUTABLE:0));
                    session.commit(done.getIntentSender());
                }
            } catch(Exception problem) {
                if(BuildConfig.DEVTOOLS) android.util.Log.w("LUMA","update failed",problem);
                if(id>=0) try { installer.abandonSession(id); } catch(Exception gone) { }
                runOnUiThread(() -> updateEnded(false));
            }
        }).start();
    }
    /** The installer reports back here: first to show its own question, then with the outcome. */
    private void installed(Intent report) {
        int status=report.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
        if(BuildConfig.DEVTOOLS) android.util.Log.i("LUMA","installer status "+status+" "+report.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
        if(status==PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent ask=report.getParcelableExtra(Intent.EXTRA_INTENT);
            try { startActivity(ask); } catch(Exception problem) { updateEnded(false); }
        } else updateEnded(status==PackageInstaller.STATUS_SUCCESS||status==PackageInstaller.STATUS_FAILURE_ABORTED); // backing out of the question is not a failure
    }
    private void updateEnded(boolean quiet) { updating=false; if(!quiet&&web!=null) web.evaluateJavascript("window.lumaUpdate&&window.lumaUpdate('failed')",null); }
    private void heard(String text) { web.evaluateJavascript("window.lumaVoice&&window.lumaVoice("+(text==null?"null":JSONObject.quote(text))+")",null); }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if(request!=VOICE) return;
        ArrayList<String> said=result==RESULT_OK&&data!=null?data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS):null;
        if(said!=null&&!said.isEmpty()) heard(said.get(0)); else if(result==RESULT_OK) heard(null); // backing out of the microphone says nothing
    }
    /** Replaces this app's rows in the home screen's continue-watching list with the titles the page sent (at most five). */
    private void watchNext(JSONArray items) {
        try {
            ContentResolver resolver=getContentResolver(); Uri rows=TvContract.WatchNextPrograms.CONTENT_URI;
            resolver.delete(rows,null,null); // the provider only ever touches this app's own rows
            for(int i=0;i<Math.min(5,items.length());i++) {
                JSONObject item=items.getJSONObject(i); String type=item.optString("type"), id=item.optString("id"), title=item.optString("title"), poster=item.optString("poster");
                if(!type.matches("movie|series")||!id.matches("tt\\d{5,10}")||title.isEmpty()||title.length()>300) continue;
                ContentValues row=new ContentValues();
                row.put(TvContract.WatchNextPrograms.COLUMN_TYPE,"movie".equals(type)?TvContract.WatchNextPrograms.TYPE_MOVIE:TvContract.WatchNextPrograms.TYPE_TV_SERIES);
                row.put(TvContract.WatchNextPrograms.COLUMN_WATCH_NEXT_TYPE,TvContract.WatchNextPrograms.WATCH_NEXT_TYPE_CONTINUE);
                row.put(TvContract.WatchNextPrograms.COLUMN_TITLE,title);
                if(poster.startsWith("https://")&&poster.length()<600) { row.put(TvContract.WatchNextPrograms.COLUMN_POSTER_ART_URI,poster); row.put(TvContract.WatchNextPrograms.COLUMN_POSTER_ART_ASPECT_RATIO,TvContract.WatchNextPrograms.ASPECT_RATIO_2_3); }
                long position=Math.max(0,item.optLong("position")), duration=Math.max(0,item.optLong("duration"));
                if(duration>0&&duration<=Integer.MAX_VALUE) { row.put(TvContract.WatchNextPrograms.COLUMN_DURATION_MILLIS,(int)duration); row.put(TvContract.WatchNextPrograms.COLUMN_LAST_PLAYBACK_POSITION_MILLIS,(int)Math.min(position,duration)); }
                row.put(TvContract.WatchNextPrograms.COLUMN_LAST_ENGAGEMENT_TIME_UTC_MILLIS,item.optLong("at",System.currentTimeMillis()));
                row.put(TvContract.WatchNextPrograms.COLUMN_INTERNAL_PROVIDER_ID,type+":"+id);
                row.put(TvContract.WatchNextPrograms.COLUMN_INTENT_URI,new Intent(Intent.ACTION_VIEW,Uri.parse("luma://open/"+type+"/"+id)).setClass(this,MainActivity.class).toUri(Intent.URI_INTENT_SCHEME));
                resolver.insert(rows,row);
            }
            if(BuildConfig.DEVTOOLS) { android.database.Cursor mine=resolver.query(rows,new String[]{TvContract.WatchNextPrograms.COLUMN_TITLE,TvContract.WatchNextPrograms.COLUMN_LAST_PLAYBACK_POSITION_MILLIS,TvContract.WatchNextPrograms.COLUMN_INTENT_URI},null,null,null); StringBuilder seen=new StringBuilder(); if(mine!=null){ while(mine.moveToNext()) seen.append(mine.getString(0)).append(" @").append(mine.getInt(1)).append(" ").append(mine.getString(2)).append(" | "); mine.close(); } android.util.Log.i("LUMA","watch next: "+seen); }
        } catch(Exception problem) { if(BuildConfig.DEVTOOLS) android.util.Log.w("LUMA","watch next failed",problem); } // a TV without this list (or without the permission) simply shows nothing
    }
    private void restart() {
        root.removeView(web); web.destroy(); web=null; recreate();
    }
    private void showError() {
        if(errorPanel!=null) return;
        LinearLayout panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);panel.setPadding(80,80,80,80);
        TextView text=new TextView(this);text.setText("ChillDuck se ne može učitati. Provjeri internetsku vezu.");text.setTextColor(Color.WHITE);text.setTextSize(22);
        Button retry=new Button(this);retry.setText("Pokušaj ponovno");retry.setOnClickListener(v->{root.removeView(errorPanel);errorPanel=null;web.setVisibility(View.VISIBLE);web.loadUrl(APP_URL);web.requestFocus();});
        panel.addView(text);panel.addView(retry);errorPanel=panel;web.setVisibility(View.GONE);root.addView(panel);retry.requestFocus();
    }
    private void key(int code) {
        web.evaluateJavascript("(function(){var e=new KeyboardEvent('keydown',{key:'"+(code==27?"Escape":"Media")+"',bubbles:true,cancelable:true});Object.defineProperty(e,'keyCode',{value:"+code+"});Object.defineProperty(e,'which',{value:"+code+"});document.dispatchEvent(e);})()",null);
    }
    @Override public void onBackPressed() { if(errorPanel!=null) finish(); else key(27); }
    @Override public boolean onKeyDown(int code,KeyEvent event) {
        if(errorPanel==null){switch(code){case KeyEvent.KEYCODE_MEDIA_PLAY:key(415);return true;case KeyEvent.KEYCODE_MEDIA_PAUSE:key(19);return true;case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:key(179);return true;case KeyEvent.KEYCODE_MEDIA_STOP:key(413);return true;case KeyEvent.KEYCODE_MEDIA_REWIND:key(412);return true;case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:key(417);return true;default:break;}}
        return super.onKeyDown(code,event);
    }
    @Override protected void onPause(){if(web!=null)web.onPause();super.onPause();}
    @Override protected void onResume(){super.onResume();if(web!=null)web.onResume();}
    @Override protected void onDestroy(){if(web!=null){web.stopLoading();web.destroy();}super.onDestroy();}
}
