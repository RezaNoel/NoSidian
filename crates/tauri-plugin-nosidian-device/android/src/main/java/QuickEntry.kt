package app.nosidian.device

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.service.quicksettings.TileService
import android.webkit.MimeTypeMap
import androidx.annotation.RequiresApi
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.concurrent.thread

/**
 * Ways into a quick note from outside the app: the share menu, a Quick
 * Settings tile and the shortcuts of the app icon. Each opens the app with an
 * action, like the home-screen widgets do; see [WidgetStore.setOpen].
 */
object QuickEntry {
    /** Files other apps shared wait here until the app has put them in the vault. */
    fun shareDir(c: Context) = File(c.cacheDir, "shared")
    private fun shareFile(c: Context) = File(shareDir(c), "share.json")

    fun openApp(c: Context, action: String): Intent {
        val launch = c.packageManager.getLaunchIntentForPackage(c.packageName) ?: Intent()
        return Intent(Intent.ACTION_VIEW)
            .setComponent(launch.component)
            .setData(Uri.parse("${WidgetStore.SCHEME}://quick/${Uri.encode(action)}"))
            .putExtra(WidgetStore.EXTRA, action)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }

    fun saveShare(c: Context, share: JSONObject) {
        shareDir(c).mkdirs()
        shareFile(c).writeText(share.toString())
    }

    fun takeShare(c: Context): JSONObject = try {
        val f = shareFile(c)
        val out = JSONObject(f.readText())
        f.delete()
        out
    } catch (_: Exception) { JSONObject() }

    fun clearShare(c: Context) { shareDir(c).deleteRecursively() }

    /** Shortcuts on the app icon, named in the app's language (they come with the widgets' snapshot). */
    fun updateShortcuts(c: Context, snapshot: JSONObject?) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return
        val labels = snapshot?.optJSONObject("labels") ?: return
        val manager = c.getSystemService(ShortcutManager::class.java) ?: return
        val list = listOf(
            Triple("quick-note", "quick", R.drawable.nosidian_ic_new_note),
            Triple("voice-note", "voice", R.drawable.nosidian_ic_mic),
            Triple("daily-note", "daily", R.drawable.nosidian_ic_calendar),
            Triple("search", "search", R.drawable.nosidian_ic_search),
        ).mapNotNull { (command, key, icon) ->
            val label = labels.optString(key).takeIf { it.isNotEmpty() } ?: return@mapNotNull null
            ShortcutInfo.Builder(c, command)
                .setShortLabel(label)
                .setIcon(Icon.createWithResource(c, icon))
                .setIntent(openApp(c, "cmd:$command"))
                .build()
        }
        try { manager.dynamicShortcuts = list.take(manager.maxShortcutCountPerActivity) } catch (_: Exception) { /* updated too often: next time */ }
    }
}

/** "Share" in another app: keeps the text and copies the files aside, then opens the app. */
class ShareActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val share = intent
        if (savedInstanceState != null || (share?.action != Intent.ACTION_SEND && share?.action != Intent.ACTION_SEND_MULTIPLE)) { finish(); return }
        // The right to read the shared files lasts as long as this activity.
        thread {
            try { receive(share) } catch (_: Exception) { /* nothing readable was shared */ }
            runOnUiThread {
                startActivity(QuickEntry.openApp(this, "share:"))
                finish()
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun receive(share: Intent) {
        QuickEntry.clearShare(this)
        val dir = QuickEntry.shareDir(this)
        dir.mkdirs()
        val uris = if (share.action == Intent.ACTION_SEND_MULTIPLE) share.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM) ?: arrayListOf()
        else listOfNotNull(share.getParcelableExtra<Uri>(Intent.EXTRA_STREAM))
        val files = JSONArray()
        var missed = 0
        for ((i, uri) in uris.withIndex()) {
            // Only what another app hands over, never a file of this app itself.
            if (uri.scheme != "content" || uri.authority?.startsWith(packageName) == true) { missed++; continue }
            val name = nameOf(uri, i)
            val own = File(dir, "$i")
            own.mkdirs()
            val target = File(own, name)
            try {
                contentResolver.openInputStream(uri)!!.use { from -> target.outputStream().use { from.copyTo(it) } }
                files.put(JSONObject().put("name", name).put("path", target.absolutePath))
            } catch (_: Exception) { missed++ }
        }
        val text = share.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
            ?: share.getCharSequenceArrayListExtra(Intent.EXTRA_TEXT)?.joinToString("\n") ?: ""
        QuickEntry.saveShare(this, JSONObject()
            .put("text", text)
            .put("subject", share.getStringExtra(Intent.EXTRA_SUBJECT) ?: share.getStringExtra(Intent.EXTRA_TITLE) ?: "")
            .put("files", files)
            .put("missed", missed))
    }

    private fun nameOf(uri: Uri, i: Int): String {
        val given = try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
        } catch (_: Exception) { null }
        val clean = (given ?: uri.lastPathSegment ?: "").substringAfterLast('/').replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), " ").trim().trimStart('.')
        val name = clean.ifEmpty { "Shared ${i + 1}" }.takeLast(120)
        if (name.contains('.')) return name
        val ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(contentResolver.getType(uri)) ?: return name
        return "$name.$ext"
    }
}

/** The Quick Settings tile: a quick note from any screen. */
@RequiresApi(Build.VERSION_CODES.N)
class QuickNoteTile : TileService() {
    @Suppress("DEPRECATION")
    override fun onClick() {
        super.onClick()
        unlockAndRun {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startActivityAndCollapse(WidgetStore.openIntent(this, "cmd:quick-note", 990_001))
            } else {
                @Suppress("StartActivityAndCollapseDeprecated")
                startActivityAndCollapse(QuickEntry.openApp(this, "cmd:quick-note"))
            }
        }
    }
}
