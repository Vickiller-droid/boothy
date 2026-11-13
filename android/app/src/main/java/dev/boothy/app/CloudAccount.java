package dev.boothy.app;

import android.app.AlertDialog;
import android.content.*;
import android.os.*;
import android.widget.*;
import androidx.credentials.*;
import androidx.credentials.exceptions.*;
import com.google.android.libraries.identity.googleid.*;
import com.google.firebase.*;
import com.google.firebase.auth.*;
import com.google.firebase.firestore.*;
import org.json.*;
import java.util.*;

// Cloud backup is independent of local alarms. No OAuth tokens cross the WebView bridge.
final class CloudAccount {
  private final MainActivity activity;
  private final SharedPreferences prefs;
  private FirebaseAuth auth;
  private FirebaseFirestore db;
  private final Handler handler=new Handler(Looper.getMainLooper());
  private boolean busy, closing;
  private int generation;
  private String status="Never backed up";
  private String queued="";
  private long retryAfter;
  private Runnable scheduled;
  private TextView statusView;
  private final FirebaseAuth.AuthStateListener authListener = ignored -> recover();
  private final android.content.BroadcastReceiver reconnect = new android.content.BroadcastReceiver(){
    public void onReceive(Context c, Intent i){ if(!busy) {retryAfter=0;schedule();} }
  };

  CloudAccount(MainActivity a) {
    activity=a;
    prefs=a.getSharedPreferences("boothy_cloud_account",0);
    if(BuildConfig.FIREBASE_APP_ID.isBlank() || BuildConfig.FIREBASE_API_KEY.isBlank()
        || BuildConfig.FIREBASE_PROJECT_ID.isBlank() || BuildConfig.GOOGLE_WEB_CLIENT_ID.isBlank())return;
    try {
      FirebaseApp app;
      try { app=FirebaseApp.getInstance("boothy-account"); }
      catch(IllegalStateException e){
        app=FirebaseApp.initializeApp(a,new FirebaseOptions.Builder()
            .setApplicationId(BuildConfig.FIREBASE_APP_ID).setApiKey(BuildConfig.FIREBASE_API_KEY)
            .setProjectId(BuildConfig.FIREBASE_PROJECT_ID).build(),"boothy-account");
      }
      auth=FirebaseAuth.getInstance(app);
      db=FirebaseFirestore.getInstance(app);
      db.setFirestoreSettings(new FirebaseFirestoreSettings.Builder()
          .setLocalCacheSettings(MemoryCacheSettings.newBuilder().build()).build());
      auth.addAuthStateListener(authListener);
      androidx.core.content.ContextCompat.registerReceiver(a,reconnect,
          new IntentFilter("android.net.conn.CONNECTIVITY_CHANGE"),
          androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED);
    }catch(Exception e){auth=null;db=null;}
  }

  private boolean active() {
    JSONObject state=TripStore.state(activity);
    if(state==null)return false;
    String stage=TripEngine.obj(state,"ride").optString("stage");
    return !List.of("ready","complete","cancelled").contains(stage)
        && !("arrived".equals(stage) && TripEngine.obj(TripEngine.obj(state,"ride"),"end").optBoolean("done"));
  }
  private String uid(){return auth==null || auth.getCurrentUser()==null ? "" : auth.getCurrentUser().getUid();}
  private boolean attached(){return !uid().isEmpty() && uid().equals(prefs.getString("owner",""));}
  private DocumentReference document(String uid){return db.collection("users").document(uid).collection("backups").document("main");}
  private JSONArray history(){
    try{return new JSONArray(prefs.getString("history","[]"));}catch(Exception e){return new JSONArray();}
  }
  private JSONObject export(){return CloudData.export(TripStore.read(activity),history());}
  private void message(String value){status=value;if(statusView!=null)statusView.setText(value);activity.evaluate("document.dispatchEvent(new Event('boothyaccountchanged'))");}
  private boolean current(String owner,int g){return !closing && g==generation && owner.equals(uid());}

  // Only continue an already confirmed account session; never attach another account's device copy.
  private void recover(){
    if(closing)return;
    if(attached()){
      message(prefs.getLong("syncedAt",0)>0 ? "Last synced: "+android.text.format.DateFormat.format("dd MMM, HH:mm",prefs.getLong("syncedAt",0)) : "Never backed up");
      schedule();
    }
  }
  JSONObject summary(){
    JSONObject out=new JSONObject();
    TripEngine.put(out,"signedIn",!uid().isEmpty());
    TripEngine.put(out,"name",auth!=null&&auth.getCurrentUser()!=null?auth.getCurrentUser().getDisplayName():"");
    TripEngine.put(out,"status",auth==null?"Google sign-in is not connected in this build.":status);
    TripEngine.put(out,"history",history());
    return out;
  }
  void show(){
    if(activity.isFinishing() || closing)return;
    if(auth==null){
      new AlertDialog.Builder(activity).setTitle("Account backup")
          .setMessage("Google sign-in is not connected in this build. Your reminders still work on this phone.")
          .setPositiveButton("Close",null).show();return;
    }
    if(active()){
      new AlertDialog.Builder(activity).setTitle("Finish your trip first")
          .setMessage("Account changes are available after your current trip. Reminders keep running.")
          .setPositiveButton("OK",null).show();return;
    }
    android.widget.LinearLayout content=new android.widget.LinearLayout(activity);
    content.setOrientation(android.widget.LinearLayout.VERTICAL);content.setPadding(32,20,32,16);
    statusView=new TextView(activity);
    statusView.setText((uid().isEmpty()?"No account":auth.getCurrentUser().getEmail())+"\n"+status);
    content.addView(statusView);
    TextView detail=new TextView(activity);
    detail.setText("Back up your belongings list, sound and voice choices, and completed-trip counts. Exact locations and active trips stay on this phone.");
    content.addView(detail);
    if(uid().isEmpty())add(content,"Sign in with Google",this::signIn);
    else {
      if(!attached())add(content,"Choose what to keep",this::choose);
      else {
        add(content,"Back up now",()->save(true));
        add(content,"Restore cloud copy",()->load(true));
        add(content,"Saved trip summaries",()->new AlertDialog.Builder(activity).setTitle("Completed trips")
            .setMessage(historyText()).setPositiveButton("Close",null).show());
        add(content,"Delete cloud backup",()->new AlertDialog.Builder(activity)
            .setTitle("Delete your cloud backup?").setMessage("This removes the server copy. This phone's copy stays. Backups will pause until you reconnect this account.")
            .setNegativeButton("Cancel",null).setPositiveButton("Delete", (d,w)->deleteBackup()).show());
      }
      add(content,"Sign out",this::signOut);
    }
    new AlertDialog.Builder(activity).setTitle("Account & backup").setView(content)
        .setPositiveButton("Close",null).show();
  }
  private String historyText(){
    JSONArray h=history();StringBuilder out=new StringBuilder();
    for(int i=0;i<h.length();i++){
      JSONObject row=h.optJSONObject(i);if(row==null)continue;
      out.append(android.text.format.DateFormat.format("dd MMM yyyy, HH:mm",row.optLong("endedAt")))
          .append(" · ").append(row.optInt("itemCount")).append(" items\n");
    }
    return out.length()==0 ? "No completed trips saved yet." : out.toString();
  }
  private void add(android.widget.LinearLayout view,String text,Runnable action){
    Button button=new Button(activity);button.setText(text);
    button.setOnClickListener(v->{if(!busy)action.run();else message("Please wait for the current request.");});
    view.addView(button);
  }
  private void signIn(){
    if(active()||busy)return;
    busy=true;message("Opening Google sign-in…");
    CredentialManager manager=CredentialManager.create(activity);
    GetCredentialRequest req=new GetCredentialRequest.Builder()
        .addCredentialOption(new GetSignInWithGoogleOption.Builder(BuildConfig.GOOGLE_WEB_CLIENT_ID).build()).build();
    manager.getCredentialAsync(activity,req,null,androidx.core.content.ContextCompat.getMainExecutor(activity),
        new CredentialManagerCallback<GetCredentialResponse,GetCredentialException>(){
          public void onResult(GetCredentialResponse result){
            try{
              Credential c=result.getCredential();
              if(!(c instanceof CustomCredential))throw new IllegalStateException();
              String token=GoogleIdTokenCredential.createFrom(c.getData()).getIdToken();
              auth.signInWithCredential(GoogleAuthProvider.getCredential(token,null))
                  .addOnCompleteListener(task->{
                    busy=false;
                    if(closing)return;
                    if(task.isSuccessful()){generation++;message("Signed in. Choose what to keep.");choose();}
                    else message("Sign-in failed. Check your connection and try again.");
                  });
            }catch(Exception e){busy=false;message("Google sign-in could not finish. Please try again.");}
          }
          public void onError(GetCredentialException error){
            busy=false;message(error instanceof GetCredentialCancellationException ? "Sign-in cancelled. Nothing changed." : "Google sign-in unavailable. Check your connection and try again.");
          }
        });
  }
  private void choose(){
    if(uid().isEmpty()||active()||busy)return;
    load(false);
  }
  private void rememberGuest() {
    if(!prefs.contains("guest"))
      prefs.edit().putString("guest",CloudData.export(TripStore.read(activity),new JSONArray()).toString()).commit();
  }
  private void load(boolean confirmRestore){
    String owner=uid();int g=generation;
    busy=true;message("Checking your cloud backup…");
    document(owner).get(Source.SERVER).addOnCompleteListener(task->{
      busy=false;if(!current(owner,g))return;
      if(!task.isSuccessful()){message("Could not reach your backup. Try again when connected.");return;}
      DocumentSnapshot snapshot=task.getResult();
      if(!snapshot.exists()){
        if(confirmRestore){message("No cloud backup found.");return;}
        new AlertDialog.Builder(activity).setTitle("Start backing up?")
            .setMessage("Save this phone’s belongings and preferences to this Google account? You can continue without an account.")
            .setNegativeButton("Not now",(d,w)->signOut())
            .setPositiveButton("Back up this phone",(d,w)->{
              if(!current(owner,g)||active())return;
              rememberGuest();prefs.edit().putString("owner",owner).putLong("revision",0).putString("history","[]").remove("fingerprint").commit();
              save(true);show();
            }).show();return;
      }
      try{
        String raw=snapshot.getString("data");
        JSONObject data=new JSONObject(raw);CloudData.validate(data);
        long revision=((Number)snapshot.get("revision")).longValue();
        new AlertDialog.Builder(activity).setTitle("Restore your saved data?")
            .setMessage("This replaces this phone’s belongings list and sound/voice preferences with your account copy. It does not restore active reminders or locations.")
            .setNegativeButton("Keep both unchanged",null)
            .setPositiveButton("Restore",(d,w)->{
              if(!current(owner,g)||active())return;
              try{
                rememberGuest();
                TripStore.write(activity,CloudData.restore(TripStore.read(activity),data));
                prefs.edit().putString("owner",owner).putLong("revision",revision)
                    .putString("history",data.getJSONArray("history").toString())
                    .putString("fingerprint",data.toString()).putLong("syncedAt",System.currentTimeMillis()).commit();
                activity.sendState();
                activity.evaluate("window.BoothyNative?.receiveCloudPreferences("+data.getJSONObject("options")+","+data.getBoolean("voice")+")");
                message("Restored from your account.");show();
              }catch(Exception e){message("Restore failed. Your local copy was kept.");}
            }).show();
      }catch(Exception e){message("This backup format is not supported. Nothing was restored.");}
    });
  }

  void changed(JSONObject state){
    if(!attached()||closing)return;
    JSONObject ride=TripEngine.obj(state,"ride");
    if("arrived".equals(ride.optString("stage")) && TripEngine.obj(ride,"end").optBoolean("done")){
      JSONArray h=history();String id=ride.optString("id");
      boolean found=false;for(int i=0;i<h.length();i++)if(id.equals(h.optJSONObject(i).optString("id")))found=true;
      if(!id.isEmpty()&&!found){
        JSONObject row=new JSONObject();TripEngine.put(row,"id",id);
        TripEngine.put(row,"endedAt",System.currentTimeMillis());
        JSONArray items=ride.optJSONArray("items");TripEngine.put(row,"itemCount",Math.min(30,items==null?0:items.length()));
        JSONArray next=new JSONArray();next.put(row);for(int i=0;i<Math.min(99,h.length());i++)next.put(h.opt(i));
        prefs.edit().putString("history",next.toString()).commit();
      }
    }
    schedule();
  }
  private void schedule(){
    if(!attached()||closing||System.currentTimeMillis()<retryAfter)return;
    String raw=export().toString();
    if(raw.equals(queued))return;
    queued=raw;
    if(scheduled!=null)handler.removeCallbacks(scheduled);
    scheduled=()->{queued="";save(false);};handler.postDelayed(scheduled,1800);
  }
  private void save(boolean explicit){
    if(!attached()||busy||closing)return;
    String owner=uid();int g=generation;
    String raw=export().toString();
    if(!explicit&&raw.equals(prefs.getString("fingerprint","")))return;
    long revision=prefs.getLong("revision",0);
    busy=true;message("Syncing…");
    DocumentReference ref=document(owner);
    db.runTransaction(tx->{
      DocumentSnapshot previous=tx.get(ref);
      long remote=previous.exists()?((Number)previous.get("revision")).longValue():0;
      if(remote!=revision)throw new FirebaseFirestoreException("Newer cloud copy",FirebaseFirestoreException.Code.ABORTED);
      Map<String,Object> backup=new HashMap<>();
      backup.put("schema",1L);backup.put("revision",revision+1);backup.put("data",raw);
      backup.put("updatedAt",FieldValue.serverTimestamp());tx.set(ref,backup);
      return revision+1;
    }).addOnCompleteListener(task->{
      busy=false;if(!current(owner,g))return;
      if(task.isSuccessful()){
        prefs.edit().putLong("revision",task.getResult()).putString("fingerprint",raw)
            .putLong("syncedAt",System.currentTimeMillis()).commit();
        message("Backed up just now.");
        if(!raw.equals(export().toString()))schedule();
      }else {retryAfter=System.currentTimeMillis()+60000;message("Not backed up. Check your connection. If another device saved changes, restore its cloud copy first.");}
    });
  }
  private void deleteBackup(){
    if(!attached()||active()||busy)return;
    String owner=uid();int g=generation;busy=true;
    document(owner).delete().addOnCompleteListener(task->{
      busy=false;if(!current(owner,g))return;
      if(task.isSuccessful()){
        prefs.edit().remove("owner").remove("revision").remove("fingerprint").remove("syncedAt").commit();
        message("Cloud backup deleted. Automatic backup paused.");
      }else message("Could not delete the backup. Try again when connected.");
    });
  }
  private void signOut(){
    if(active()||busy)return;
    // Restore the pre-account belongings/preferences so another user cannot inherit this account's copy.
    try{
      String guest=prefs.getString("guest",null);
      if(guest!=null){
        JSONObject clean=CloudData.restore(TripStore.read(activity),new JSONObject(guest));
        JSONObject state=TripEngine.obj(clean,"state");
        JSONObject ready=new JSONObject();TripEngine.put(ready,"stage","ready");TripEngine.put(ready,"elapsed",0);TripEngine.put(ready,"events",new JSONArray());
        TripEngine.put(state,"ride",ready);
        TripStore.write(activity,clean);
      }
    }catch(Exception e){message("Could not safely detach your data. Please try again.");return;}
    generation++;auth.signOut();prefs.edit().clear().commit();
    if(scheduled!=null)handler.removeCallbacks(scheduled);
    activity.sendState();
    JSONObject payload=TripStore.read(activity);
    activity.evaluate("window.BoothyNative?.receiveCloudPreferences("+TripEngine.obj(payload,"options")+","+payload.optBoolean("voice")+")");
    message("Signed out. Account data is no longer shown.");show();
  }
  void close(){
    closing=true;generation++;
    handler.removeCallbacksAndMessages(null);
    if(auth!=null){auth.removeAuthStateListener(authListener);try{activity.unregisterReceiver(reconnect);}catch(Exception ignored){}}
    statusView=null;
  }
}
