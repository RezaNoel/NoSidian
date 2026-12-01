package app.nosidian.device

import android.app.Activity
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

    companion object {
        @Volatile
        var instance: DevicePlugin? = null
    }
}

/** Its own class so it never clashes with another plugin's FileProvider entry. */
class UpdateFileProvider : FileProvider()
