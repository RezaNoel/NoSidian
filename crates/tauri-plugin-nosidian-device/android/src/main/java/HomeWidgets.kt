package app.nosidian.device

import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.util.TypedValue
import android.view.View
import android.view.ViewGroup
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.RemoteViews
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Home-screen widgets. The app sends a snapshot (JSON) of what the widgets
 * show: lists such as today's tasks, every open task, habits, recent and
 * starred notes, bookmarks; the vault folder; the app's colours and words.
 * Widgets draw from that snapshot, so they work while the app is closed.
 *
 * A tap opens the app with an action ("note:Path.md", "cmd:new-note"...).
 * Ticking a task or a habit on the widget is queued here and applied by the
 * app the next time it runs (it keeps the notes the truth).
 */
object WidgetStore {
    private const val PREFS = "nosidian_widgets"
    const val SCHEME = "nosidian-widget"
    const val EXTRA = "nosidian_widget"
    const val ACTION_CHECK = "app.nosidian.device.WIDGET_CHECK"

    private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun snapshot(c: Context): JSONObject? =
        prefs(c).getString("snapshot", null)?.let { try { JSONObject(it) } catch (_: Exception) { null } }

    fun saveSnapshot(c: Context, json: String) = prefs(c).edit().putString("snapshot", json).apply()

    fun config(c: Context, id: Int): String? = prefs(c).getString("w_$id", null)
    fun setConfig(c: Context, id: Int, value: String) = prefs(c).edit().putString("w_$id", value).apply()
    fun removeConfig(c: Context, id: Int) = prefs(c).edit().remove("w_$id").apply()

    /** An action the app runs when it opens (the last tap wins). */
    fun setOpen(c: Context, action: String) = prefs(c).edit().putString("open", action).apply()

    fun addPending(c: Context, action: JSONObject) {
        val arr = try { JSONArray(prefs(c).getString("pending", "[]")) } catch (_: Exception) { JSONArray() }
        arr.put(action)
        prefs(c).edit().putString("pending", arr.toString()).apply()
    }

    /** What the app should do now: the tapped action and the queued ticks. Clears both. */
    fun take(c: Context): JSONObject {
        val p = prefs(c)
        val out = JSONObject()
        out.put("open", p.getString("open", null) ?: JSONObject.NULL)
        out.put("actions", try { JSONArray(p.getString("pending", "[]")) } catch (_: Exception) { JSONArray() })
        p.edit().remove("open").remove("pending").apply()
        val mgr = AppWidgetManager.getInstance(c)
        val cards = JSONArray()
        mgr.getAppWidgetIds(ComponentName(c, CardWidgetProvider::class.java)).forEach { id -> config(c, id)?.let { cards.put(it) } }
        val notes = JSONArray()
        mgr.getAppWidgetIds(ComponentName(c, NoteWidgetProvider::class.java)).forEach { id -> config(c, id)?.let { notes.put(it) } }
        out.put("cards", cards)
        out.put("notes", notes)
        return out
    }

    /** Reads the widget action from an intent that opened the app, and forgets it there. */
    fun fromIntent(intent: Intent?): String? {
        if (intent == null) return null
        val a = intent.getStringExtra(EXTRA) ?: return null
        intent.removeExtra(EXTRA)
        return a
    }

    fun refreshAll(c: Context) {
        val mgr = AppWidgetManager.getInstance(c)
        mgr.getAppWidgetIds(ComponentName(c, CardWidgetProvider::class.java)).forEach { WidgetRender.card(c, mgr, it) }
        mgr.getAppWidgetIds(ComponentName(c, NoteWidgetProvider::class.java)).forEach { WidgetRender.note(c, mgr, it) }
        mgr.getAppWidgetIds(ComponentName(c, QuickWidgetProvider::class.java)).forEach { WidgetRender.quick(c, mgr, it) }
    }

    /** Opens the app (or brings it forward) and hands it `action`. */
    fun openIntent(c: Context, action: String, code: Int): PendingIntent {
        val launch = c.packageManager.getLaunchIntentForPackage(c.packageName) ?: Intent()
        val intent = Intent(Intent.ACTION_VIEW)
            .setComponent(launch.component)
            .setData(Uri.parse("$SCHEME://open/$code/${Uri.encode(action)}"))
            .putExtra(EXTRA, action)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        return PendingIntent.getActivity(c, code, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    fun checkIntent(c: Context, check: JSONObject, code: Int): PendingIntent {
        val intent = Intent(c, CardWidgetProvider::class.java)
            .setAction(ACTION_CHECK)
            .setData(Uri.parse("$SCHEME://check/$code"))
            .putExtra("check", check.toString())
        return PendingIntent.getBroadcast(c, code, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    /** A tick on the widget: queue it for the app and show it done right away. */
    fun check(c: Context, raw: String) {
        val check = try { JSONObject(raw) } catch (_: Exception) { return }
        addPending(c, check)
        val snap = snapshot(c) ?: return
        val key = check.optString("key")
        val cards = snap.optJSONArray("cards") ?: return
        for (i in 0 until cards.length()) {
            val card = cards.optJSONObject(i) ?: continue
            val items = card.optJSONArray("items") ?: continue
            val kept = JSONArray()
            for (j in 0 until items.length()) {
                val item = items.optJSONObject(j) ?: continue
                val k = item.optJSONObject("check")?.optString("key")
                if (k != null && k == key) {
                    // Tasks leave the list; habits stay, shown done.
                    if (check.optString("kind") == "task") continue
                    item.put("done", true)
                }
                kept.put(item)
            }
            card.put("items", kept)
        }
        saveSnapshot(c, snap.toString())
    }

    fun label(c: Context, snap: JSONObject?, key: String, fallback: Int): String =
        snap?.optJSONObject("labels")?.optString(key)?.takeIf { it.isNotEmpty() } ?: c.getString(fallback)
}

private class Theme(snap: JSONObject?) {
    private val t = snap?.optJSONObject("theme")
    private fun color(k: String, d: String): Int = try { Color.parseColor(t?.optString(k)?.takeIf { it.startsWith("#") } ?: d) } catch (_: Exception) { Color.parseColor(d) }
    val bg = color("bg", "#161a24")
    val fg = color("fg", "#eef0f6")
    val muted = color("muted", "#868ea4")
    val accent = color("accent", "#3b7ddd")
    val line = Color.argb(40, Color.red(fg), Color.green(fg), Color.blue(fg))
}

object WidgetRender {
    private fun base(rv: RemoteViews, th: Theme) {
        rv.setInt(R.id.nw_bg, "setColorFilter", th.bg)
        rv.setInt(R.id.nw_bg, "setImageAlpha", 245)
    }

    private fun heightDp(mgr: AppWidgetManager, id: Int, fallback: Int): Int {
        val o = mgr.getAppWidgetOptions(id)
        val h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0)
        return if (h > 0) h else fallback
    }

    fun card(c: Context, mgr: AppWidgetManager, id: Int) {
        val snap = WidgetStore.snapshot(c)
        val th = Theme(snap)
        val cfg = WidgetStore.config(c, id) ?: "tasks-today"
        var card: JSONObject? = null
        snap?.optJSONArray("cards")?.let { arr -> for (i in 0 until arr.length()) arr.optJSONObject(i)?.takeIf { it.optString("id") == cfg }?.let { card = it } }
        val rv = RemoteViews(c.packageName, R.layout.nosidian_widget_card)
        base(rv, th)
        rv.setTextColor(R.id.nw_title, th.fg)
        rv.setTextColor(R.id.nw_sub, th.muted)
        rv.setTextColor(R.id.nw_empty, th.muted)
        rv.setTextColor(R.id.nw_more, th.accent)
        rv.setInt(R.id.nw_action, "setColorFilter", th.accent)
        rv.removeAllViews(R.id.nw_rows)
        val k = card
        if (k == null) {
            rv.setTextViewText(R.id.nw_title, c.getString(R.string.nosidian_widget_app))
            rv.setTextViewText(R.id.nw_sub, "")
            rv.setViewVisibility(R.id.nw_sub, View.GONE)
            rv.setTextViewText(R.id.nw_empty, WidgetStore.label(c, snap, "openApp", R.string.nosidian_widget_open_app))
            rv.setViewVisibility(R.id.nw_empty, View.VISIBLE)
            rv.setViewVisibility(R.id.nw_more, View.GONE)
            rv.setViewVisibility(R.id.nw_action, View.GONE)
            rv.setOnClickPendingIntent(R.id.nw_root, WidgetStore.openIntent(c, "cmd:open", id * 100 + 99))
            mgr.updateAppWidget(id, rv)
            return
        }
        val open = k.optString("open", "cmd:open")
        rv.setTextViewText(R.id.nw_title, k.optString("title"))
        val sub = k.optString("sub")
        rv.setTextViewText(R.id.nw_sub, sub)
        rv.setViewVisibility(R.id.nw_sub, if (sub.isEmpty()) View.GONE else View.VISIBLE)
        rv.setOnClickPendingIntent(R.id.nw_head, WidgetStore.openIntent(c, open, id * 100 + 99))
        val add = k.optString("add")
        if (add.isNotEmpty()) {
            rv.setViewVisibility(R.id.nw_action, View.VISIBLE)
            rv.setContentDescription(R.id.nw_action, k.optString("addLabel"))
            rv.setOnClickPendingIntent(R.id.nw_action, WidgetStore.openIntent(c, add, id * 100 + 98))
        } else rv.setViewVisibility(R.id.nw_action, View.GONE)

        val items = k.optJSONArray("items") ?: JSONArray()
        val room = ((heightDp(mgr, id, 180) - (if (sub.isEmpty()) 58 else 74)) / 38).coerceIn(1, 16)
        val shown = minOf(room, items.length())
        for (i in 0 until shown) {
            val item = items.optJSONObject(i) ?: continue
            val row = RemoteViews(c.packageName, R.layout.nosidian_widget_row)
            row.setTextViewText(R.id.nw_text, item.optString("text"))
            row.setTextColor(R.id.nw_text, if (item.optBoolean("done")) th.muted else th.fg)
            val s = item.optString("sub")
            row.setTextViewText(R.id.nw_row_sub, s)
            row.setTextColor(R.id.nw_row_sub, if (item.optBoolean("late")) Color.parseColor("#e5534b") else th.muted)
            row.setViewVisibility(R.id.nw_row_sub, if (s.isEmpty()) View.GONE else View.VISIBLE)
            val check = item.optJSONObject("check")
            if (check != null) {
                row.setViewVisibility(R.id.nw_check, View.VISIBLE)
                row.setImageViewResource(R.id.nw_check, if (item.optBoolean("done")) R.drawable.nosidian_ic_checked else R.drawable.nosidian_ic_circle)
                row.setInt(R.id.nw_check, "setColorFilter", if (item.optBoolean("done")) th.accent else th.muted)
                row.setContentDescription(R.id.nw_check, WidgetStore.label(c, snap, "done", R.string.nosidian_widget_done))
                if (!item.optBoolean("done")) row.setOnClickPendingIntent(R.id.nw_check, WidgetStore.checkIntent(c, check, id * 100 + i))
            } else row.setViewVisibility(R.id.nw_check, View.GONE)
            row.setOnClickPendingIntent(R.id.nw_row_body, WidgetStore.openIntent(c, item.optString("open", open), id * 100 + i + 40))
            rv.addView(R.id.nw_rows, row)
        }
        if (items.length() == 0) {
            rv.setTextViewText(R.id.nw_empty, k.optString("empty"))
            rv.setViewVisibility(R.id.nw_empty, View.VISIBLE)
        } else rv.setViewVisibility(R.id.nw_empty, View.GONE)
        if (items.length() > shown) {
            val more = WidgetStore.label(c, snap, "more", R.string.nosidian_widget_more).replace("{n}", (items.length() - shown).toString())
            rv.setTextViewText(R.id.nw_more, more)
            rv.setViewVisibility(R.id.nw_more, View.VISIBLE)
            rv.setOnClickPendingIntent(R.id.nw_more, WidgetStore.openIntent(c, open, id * 100 + 97))
        } else rv.setViewVisibility(R.id.nw_more, View.GONE)
        mgr.updateAppWidget(id, rv)
    }

    /** The first part of a note, as plain text: no front matter or Markdown marks. */
    private fun noteText(snap: JSONObject?, path: String): String? {
        val root = snap?.optString("vault")?.takeIf { it.isNotEmpty() } ?: return null
        val f = File(root, path)
        if (!f.isFile || f.length() > 4_000_000) return null
        var s = try { f.readText() } catch (_: Exception) { return null }
        if (s.startsWith("---")) {
            val end = s.indexOf("\n---", 3)
            if (end > 0) s = s.substring(s.indexOf('\n', end + 1).let { if (it < 0) s.length else it + 1 })
        }
        val out = StringBuilder()
        for (raw in s.lineSequence()) {
            var l = raw.trimEnd()
            l = l.replace(Regex("^#{1,6}\\s+"), "")
                .replace(Regex("^(\\s*)[-*+] \\[[xX]\\]\\s+"), "$1✓ ")
                .replace(Regex("^(\\s*)[-*+] \\[ \\]\\s+"), "$1○ ")
                .replace(Regex("^(\\s*)[-*+]\\s+"), "$1• ")
                .replace(Regex("!\\[\\[[^\\]]*\\]\\]"), "")
                .replace(Regex("\\[\\[([^\\]|]+)\\|([^\\]]+)\\]\\]"), "$2")
                .replace(Regex("\\[\\[([^\\]]+)\\]\\]"), "$1")
                .replace(Regex("\\[([^\\]]+)\\]\\([^)]*\\)"), "$1")
                .replace(Regex("(\\*\\*|__|~~|==|`)"), "")
            out.append(l).append('\n')
            if (out.length > 1500) break
        }
        return out.toString().replace(Regex("\n{3,}"), "\n\n").trim()
    }

    fun note(c: Context, mgr: AppWidgetManager, id: Int) {
        val snap = WidgetStore.snapshot(c)
        val th = Theme(snap)
        val path = WidgetStore.config(c, id)
        val rv = RemoteViews(c.packageName, R.layout.nosidian_widget_note)
        base(rv, th)
        rv.setTextColor(R.id.nw_title, th.fg)
        rv.setTextColor(R.id.nw_body, th.muted)
        rv.setInt(R.id.nw_icon, "setColorFilter", th.accent)
        if (path == null) {
            rv.setTextViewText(R.id.nw_title, c.getString(R.string.nosidian_widget_app))
            rv.setTextViewText(R.id.nw_body, WidgetStore.label(c, snap, "openApp", R.string.nosidian_widget_open_app))
            rv.setOnClickPendingIntent(R.id.nw_root, WidgetStore.openIntent(c, "cmd:open", id * 100 + 99))
        } else {
            rv.setTextViewText(R.id.nw_title, path.substringAfterLast('/').removeSuffix(".md"))
            rv.setTextViewText(R.id.nw_body, noteText(snap, path) ?: WidgetStore.label(c, snap, "noteMissing", R.string.nosidian_widget_note_missing))
            rv.setOnClickPendingIntent(R.id.nw_root, WidgetStore.openIntent(c, "note:$path", id * 100 + 99))
        }
        mgr.updateAppWidget(id, rv)
    }

    private val QUICK = listOf(
        Triple(R.id.nw_q1, "newNote", "cmd:new-note"),
        Triple(R.id.nw_q2, "daily", "cmd:daily-note"),
        Triple(R.id.nw_q3, "tasks", "view:projects"),
        Triple(R.id.nw_q4, "search", "cmd:search"),
    )
    private val QUICK_TEXT = listOf(R.id.nw_q1_text, R.id.nw_q2_text, R.id.nw_q3_text, R.id.nw_q4_text)
    private val QUICK_ICON = listOf(R.id.nw_q1_icon, R.id.nw_q2_icon, R.id.nw_q3_icon, R.id.nw_q4_icon)
    private val QUICK_FALLBACK = listOf(R.string.nosidian_widget_new_note, R.string.nosidian_widget_daily, R.string.nosidian_widget_tasks, R.string.nosidian_widget_search)

    fun quick(c: Context, mgr: AppWidgetManager, id: Int) {
        val snap = WidgetStore.snapshot(c)
        val th = Theme(snap)
        val rv = RemoteViews(c.packageName, R.layout.nosidian_widget_quick)
        base(rv, th)
        QUICK.forEachIndexed { i, (cell, key, action) ->
            rv.setTextViewText(QUICK_TEXT[i], WidgetStore.label(c, snap, key, QUICK_FALLBACK[i]))
            rv.setTextColor(QUICK_TEXT[i], th.fg)
            rv.setInt(QUICK_ICON[i], "setColorFilter", th.accent)
            rv.setOnClickPendingIntent(cell, WidgetStore.openIntent(c, action, id * 100 + i))
        }
        mgr.updateAppWidget(id, rv)
    }
}

/** A list from the vault: today's tasks, open tasks, habits, recent or starred notes, bookmarks... */
class CardWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(c: Context, mgr: AppWidgetManager, ids: IntArray) = ids.forEach { WidgetRender.card(c, mgr, it) }
    override fun onAppWidgetOptionsChanged(c: Context, mgr: AppWidgetManager, id: Int, o: Bundle) = WidgetRender.card(c, mgr, id)
    override fun onDeleted(c: Context, ids: IntArray) = ids.forEach { WidgetStore.removeConfig(c, it) }
    override fun onReceive(c: Context, intent: Intent) {
        if (intent.action == WidgetStore.ACTION_CHECK) {
            intent.getStringExtra("check")?.let { WidgetStore.check(c, it) }
            WidgetStore.refreshAll(c)
            DevicePlugin.instance?.widgetChanged()
            return
        }
        super.onReceive(c, intent)
    }
}

/** One note, shown as text; a tap opens it. */
class NoteWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(c: Context, mgr: AppWidgetManager, ids: IntArray) = ids.forEach { WidgetRender.note(c, mgr, it) }
    override fun onDeleted(c: Context, ids: IntArray) = ids.forEach { WidgetStore.removeConfig(c, it) }
}

/** New note, today's note, tasks and search in one row. */
class QuickWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(c: Context, mgr: AppWidgetManager, ids: IntArray) = ids.forEach { WidgetRender.quick(c, mgr, it) }
}

/** Picks what a list widget shows, or which note a note widget shows. */
class WidgetConfigActivity : Activity() {
    private var widgetId = AppWidgetManager.INVALID_APPWIDGET_ID

    private fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        widgetId = intent?.extras?.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID) ?: AppWidgetManager.INVALID_APPWIDGET_ID
        setResult(RESULT_CANCELED, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return }

        val mgr = AppWidgetManager.getInstance(this)
        val isNote = mgr.getAppWidgetInfo(widgetId)?.provider?.className?.endsWith("NoteWidgetProvider") == true
        val snap = WidgetStore.snapshot(this)
        val options = mutableListOf<Pair<String, String>>()
        if (isNote) {
            snap?.optJSONArray("notes")?.let { arr -> for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { options.add(it.optString("t") to it.optString("p")) } }
        } else {
            snap?.optJSONArray("cards")?.let { arr -> for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { options.add(it.optString("title") to it.optString("id")) } }
            if (options.isEmpty()) {
                options.add(getString(R.string.nosidian_widget_card_today) to "tasks-today")
                options.add(getString(R.string.nosidian_widget_card_tasks) to "tasks-all")
                options.add(getString(R.string.nosidian_widget_card_habits) to "habits")
                options.add(getString(R.string.nosidian_widget_card_recent) to "recent")
            }
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(18), dp(20), dp(8))
        }
        root.addView(TextView(this).apply {
            text = WidgetStore.label(this@WidgetConfigActivity, snap, if (isNote) "pickNote" else "pickCard", if (isNote) R.string.nosidian_widget_pick_note else R.string.nosidian_widget_pick_card)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            setPadding(0, 0, 0, dp(10))
        })
        val listAdapter = ArrayAdapter(this, android.R.layout.simple_list_item_1, options.map { it.first }.toMutableList())
        var visible = options.toList()
        if (isNote) {
            if (options.isEmpty()) {
                root.addView(TextView(this).apply { text = WidgetStore.label(this@WidgetConfigActivity, snap, "openApp", R.string.nosidian_widget_open_app); setPadding(0, dp(8), 0, dp(16)) })
            } else {
                root.addView(EditText(this).apply {
                    hint = WidgetStore.label(this@WidgetConfigActivity, snap, "searchNotes", R.string.nosidian_widget_search)
                    isSingleLine = true
                    addTextChangedListener(object : TextWatcher {
                        override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, d: Int) {}
                        override fun onTextChanged(s: CharSequence?, a: Int, b: Int, d: Int) {}
                        override fun afterTextChanged(s: Editable?) {
                            val q = s?.toString()?.trim()?.lowercase() ?: ""
                            visible = if (q.isEmpty()) options.toList() else options.filter { it.first.lowercase().contains(q) || it.second.lowercase().contains(q) }
                            listAdapter.clear(); listAdapter.addAll(visible.map { it.first }); listAdapter.notifyDataSetChanged()
                        }
                    })
                })
            }
        }
        val list = ListView(this).apply {
            adapter = listAdapter
            onItemClickListener = AdapterView.OnItemClickListener { _, _, pos, _ ->
                val pick = visible.getOrNull(pos) ?: return@OnItemClickListener
                WidgetStore.setConfig(this@WidgetConfigActivity, widgetId, pick.second)
                if (isNote) WidgetRender.note(this@WidgetConfigActivity, mgr, widgetId) else WidgetRender.card(this@WidgetConfigActivity, mgr, widgetId)
                setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
                DevicePlugin.instance?.widgetChanged()
                finish()
            }
        }
        root.addView(list, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(420)))
        setContentView(root)
    }
}
