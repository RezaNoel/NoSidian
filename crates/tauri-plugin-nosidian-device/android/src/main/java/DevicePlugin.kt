package app.nosidian.device

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.os.Environment
import android.provider.DocumentsContract
import androidx.activity.result.ActivityResult
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import app.tauri.annotation.ActivityCallback
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File

@InvokeArg
class MediaArgs {
    var title: String = ""
    var artist: String = ""
    var playing: Boolean = false
    var canNext: Boolean = false
}

@InvokeArg
class ApkArgs {
    lateinit var path: String
}

/**
 * The UI side of [MediaService] and the update installer.
 * Media buttons (notification, lock screen, headset) come back to the page as
 * a "media" event with { action: play | pause | next | stop }.
 */
@TauriPlugin
class DevicePlugin(private val activity: Activity) : Plugin(activity) {
    private var webView: WebView? = null

    override fun load(webView: WebView) {
        this.webView = webView
        instance = this
    }

    override fun onDestroy(activity: AppCompatActivity) {
        if (instance === this) instance = null
    }

    // The activity pauses the page when it goes to the background. While music
    // plays, undo that right away so the audio keeps going with the screen off.
    override fun onPause(activity: AppCompatActivity) {
        if (!MediaService.active) return
        val view = webView ?: return
        Handler(Looper.getMainLooper()).post { view.onResume() }
    }

    fun emit(action: String) {
        val payload = JSObject()
        payload.put("action", action)
        trigger("media", payload)
    }

    @Command
    fun mediaUpdate(invoke: Invoke) {
        try {
            val args = invoke.parseArgs(MediaArgs::class.java)
            MediaService.show(activity.applicationContext, args.title, args.artist, args.playing, args.canNext)
            invoke.resolve()
        } catch (ex: Exception) {
            invoke.reject(ex.message)
        }
    }

    @Command
    fun mediaStop(invoke: Invoke) {
        MediaService.hide(activity.applicationContext)
        invoke.resolve()
    }

    /** Opens the system installer for an update the app downloaded to cache/updates. */
    @Command
    fun installApk(invoke: Invoke) {
        try {
            val args = invoke.parseArgs(ApkArgs::class.java)
            val dir = File(activity.cacheDir, "updates").canonicalFile
            val file = File(args.path).canonicalFile
            if (file.parentFile != dir || !file.isFile || !file.name.endsWith(".apk")) {
                invoke.reject("not-an-update")
                return
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.packageManager.canRequestPackageInstalls()) {
                // Android asks the user once to let NoSidian install updates.
                val settings = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.packageName))
                activity.startActivity(settings)
                invoke.reject("needs-permission")
                return
            }
            val uri = FileProvider.getUriForFile(activity, activity.packageName + ".updates", file)
            val intent = Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            activity.startActivity(intent)
            invoke.resolve()
        } catch (ex: Exception) {
            invoke.reject(ex.message)
        }
    }

    // ---------- Vault folders ----------
    // A vault is a plain folder the Rust side reads with normal file calls, so
    // the app needs "all files" access (Android 11+) or the storage permission
    // (Android 10 and older), and a real path for the folder the user picks.

    private fun hasStorageAccess(): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) Environment.isExternalStorageManager()
        else ContextCompat.checkSelfPermission(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED

    @Command
    fun storageAccess(invoke: Invoke) {
        val out = JSObject()
        out.put("granted", hasStorageAccess())
        invoke.resolve(out)
    }

    /** Opens the system page (or prompt) that grants access to the phone's files. */
    @Command
    fun requestStorageAccess(invoke: Invoke) {
        try {
            if (hasStorageAccess()) {
                val out = JSObject(); out.put("granted", true); invoke.resolve(out); return
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val intent = try {
                    Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + activity.packageName))
                } catch (_: Exception) {
                    Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)
                }
                try { activity.startActivity(intent) } catch (_: Exception) { activity.startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)) }
            } else {
                ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE), 4127)
            }
            val out = JSObject(); out.put("granted", false); invoke.resolve(out)
        } catch (ex: Exception) {
            invoke.reject(ex.message)
        }
    }

    /** The system folder picker; answers with the folder's file path. */
    @Command
    fun pickFolder(invoke: Invoke) {
        try {
            val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
            startActivityForResult(invoke, intent, "folderPicked")
        } catch (ex: Exception) {
            invoke.reject(ex.message)
        }
    }

    @ActivityCallback
    fun folderPicked(invoke: Invoke, result: ActivityResult) {
        val out = JSObject()
        if (result.resultCode != Activity.RESULT_OK) { out.put("path", null); invoke.resolve(out); return }
        val uri = result.data?.data
        if (uri == null) { out.put("path", null); invoke.resolve(out); return }
        out.put("uri", uri.toString())
        out.put("path", treeToPath(uri))
        invoke.resolve(out)
    }

    /** content://com.android.externalstorage.documents/tree/primary:Notes -> /storage/emulated/0/Notes */
    private fun treeToPath(uri: Uri): String? {
        if (uri.authority != "com.android.externalstorage.documents") return null
        val id = try { DocumentsContract.getTreeDocumentId(uri) } catch (_: Exception) { return null }
        val colon = id.indexOf(':')
        val volume = if (colon >= 0) id.substring(0, colon) else id
        val rel = if (colon >= 0) id.substring(colon + 1) else ""
        val base = when {
            volume.equals("primary", ignoreCase = true) -> Environment.getExternalStorageDirectory().absolutePath
            volume.equals("home", ignoreCase = true) -> Environment.getExternalStorageDirectory().absolutePath + "/Documents"
            else -> "/storage/$volume"
        }
        return if (rel.isEmpty()) base else "$base/$rel"
    }

    companion object {
        @Volatile
        var instance: DevicePlugin? = null
    }
}

/** Its own class so it never clashes with another plugin's FileProvider entry. */
class UpdateFileProvider : FileProvider()
