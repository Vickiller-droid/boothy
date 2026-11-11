package dev.boothy.app;

import org.json.*;
import java.util.*;

// An explicit allow-list: never serialize TripStore payloads or route/location data to Firebase.
final class CloudData {
  private static Set<String> keys(JSONObject object) {
    Set<String> result=new HashSet<>();
    Iterator<String> it=object.keys();
    while(it.hasNext())result.add(it.next());
    return result;
  }
  static JSONObject export(JSONObject payload, JSONArray history) {
    JSONObject out = new JSONObject(), config = TripEngine.obj(TripEngine.obj(payload, "state"), "config");
    JSONArray items = config.optJSONArray("items"), safeItems = new JSONArray();
    if (items != null) for (int i=0; i<Math.min(30,items.length()); i++) {
      String item = items.optString(i).strip();
      if (!item.isEmpty()) safeItems.put(item.substring(0,Math.min(80,item.length())));
    }
    TripEngine.put(out,"items",safeItems);
    JSONObject options = TripEngine.obj(payload,"options"), safe = new JSONObject();
    for (String key: List.of("sound","vibration","notifications"))
      TripEngine.put(safe,key,options.optBoolean(key));
    String tone=options.optString("tone","chime");
    TripEngine.put(safe,"tone",List.of("chime","ripple","bright").contains(tone)?tone:"chime");
    TripEngine.put(out,"options",safe);
    TripEngine.put(out,"voice",payload.optBoolean("voice"));
    TripEngine.put(out,"history",history);
    return out;
  }
  static void validate(JSONObject data) throws JSONException {
    if (!keys(data).equals(Set.of("items","options","voice","history"))
        || data.toString().length()>60000 || !(data.get("voice") instanceof Boolean))
      throw new JSONException("Invalid backup");
    JSONArray items=data.getJSONArray("items"), history=data.getJSONArray("history");
    if(items.length()>30 || history.length()>100) throw new JSONException("Backup too large");
    for(int i=0;i<items.length();i++)
      if(!(items.get(i) instanceof String) || items.getString(i).length()>80)
        throw new JSONException("Invalid item");
    JSONObject options=data.getJSONObject("options");
    if(!keys(options).equals(Set.of("sound","vibration","notifications","tone")))
      throw new JSONException("Invalid preferences");
    for(String key:List.of("sound","vibration","notifications"))
      if(!(options.get(key) instanceof Boolean))throw new JSONException("Invalid preference");
    if(!List.of("chime","ripple","bright").contains(options.getString("tone")))
      throw new JSONException("Invalid tone");
    for(int i=0;i<history.length();i++){
      JSONObject row=history.getJSONObject(i);
      if(!keys(row).equals(Set.of("id","endedAt","itemCount"))
          || row.getString("id").length()>100 || row.getLong("endedAt")<0
          || row.getInt("itemCount")<0 || row.getInt("itemCount")>30)
        throw new JSONException("Invalid trip summary");
    }
  }
  static JSONObject restore(JSONObject payload, JSONObject data) throws JSONException {
    validate(data);
    JSONObject next=TripEngine.copy(payload), config=TripEngine.obj(TripEngine.obj(next,"state"),"config");
    TripEngine.put(config,"items",data.getJSONArray("items"));
    TripEngine.put(next,"options",data.getJSONObject("options"));
    TripEngine.put(next,"voice",data.getBoolean("voice"));
    return next;
  }
}
