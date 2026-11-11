package dev.boothy.app;

import org.json.*;
import org.junit.Test;
import static org.junit.Assert.*;

public class CloudDataTest {
  private JSONObject payload() throws Exception {
    return new JSONObject("{\"state\":{\"config\":{\"items\":[\"Bag\"],\"destination\":\"Private place\",\"parkingNote\":\"Secret\"},\"ride\":{\"stage\":\"inTransit\",\"clockAt\":99,\"location\":{\"lat\":1}}},\"options\":{\"sound\":true,\"tone\":\"ripple\"},\"voice\":true,\"diagnostics\":\"Secret log\"}");
  }
  @Test public void backupNeverCopiesLocationsAlarmsOrDiagnostics() throws Exception {
    JSONObject backup=CloudData.export(payload(),new JSONArray());
    CloudData.validate(backup);
    assertEquals("ripple",backup.getJSONObject("options").getString("tone"));
    assertFalse(backup.toString().contains("Secret"));
    assertFalse(backup.toString().contains("Private place"));
    assertFalse(backup.has("ride"));
    assertEquals("Bag",backup.getJSONArray("items").getString(0));
  }
  @Test public void restoreChangesOnlyApprovedPreferences() throws Exception {
    JSONObject local=payload(), backup=CloudData.export(local,new JSONArray());
    backup.put("items",new JSONArray("[\"Keys\"]"));
    JSONObject restored=CloudData.restore(local,backup);
    assertEquals("inTransit",restored.getJSONObject("state").getJSONObject("ride").getString("stage"));
    assertEquals("Private place",restored.getJSONObject("state").getJSONObject("config").getString("destination"));
    assertEquals("Bag",local.getJSONObject("state").getJSONObject("config").getJSONArray("items").getString(0));
    assertEquals("Keys",restored.getJSONObject("state").getJSONObject("config").getJSONArray("items").getString(0));
  }
  @Test(expected=JSONException.class) public void rejectsUnexpectedCloudFields() throws Exception {
    JSONObject backup=CloudData.export(payload(),new JSONArray());backup.put("location",1);CloudData.validate(backup);
  }
  @Test(expected=JSONException.class) public void rejectsUnexpectedSummaryFields() throws Exception {
    JSONObject backup=CloudData.export(payload(),new JSONArray("[{\"id\":\"t\",\"endedAt\":1,\"itemCount\":2,\"lat\":1}]"));
    CloudData.validate(backup);
  }
}
