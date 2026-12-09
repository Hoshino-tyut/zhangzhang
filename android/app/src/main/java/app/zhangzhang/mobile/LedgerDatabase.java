package app.zhangzhang.mobile;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class LedgerDatabase extends SQLiteOpenHelper {
    LedgerDatabase(Context context) {
        super(context, "local-ledger.db", null, 1);
    }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE ledger (id TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)");
    }

    @Override public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        throw new IllegalStateException("Unsupported ledger schema");
    }

    JSONObject snapshot() throws JSONException {
        JSONObject result = new JSONObject();
        try (Cursor rows = getReadableDatabase().rawQuery("SELECT id, value FROM ledger", null)) {
            while (rows.moveToNext()) result.put(rows.getString(0), new JSONObject(rows.getString(1)));
        }
        return result;
    }

    void apply(JSONObject changes) throws JSONException {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            JSONArray keys = changes.names();
            for (int i = 0; keys != null && i < keys.length(); i++) {
                String id = keys.getString(i);
                if (changes.isNull(id)) {
                    db.delete("ledger", "id=?", new String[]{id});
                } else {
                    ContentValues values = new ContentValues();
                    values.put("id", id);
                    values.put("value", changes.getJSONObject(id).toString());
                    if (db.insertWithOnConflict("ledger", null, values, SQLiteDatabase.CONFLICT_REPLACE) < 0)
                        throw new IllegalStateException("Ledger write failed");
                }
            }
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
    }
}
