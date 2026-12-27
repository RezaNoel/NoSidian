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
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.PermissionState
import android.content.ContentProviderOperation
import android.provider.ContactsContract
import org.json.JSONArray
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
class WidgetDataArgs {
    var data: String = ""
}

@InvokeArg
class ApkArgs {
    lateinit var path: String
}

@InvokeArg
class NewContact {
    var name: String = ""
    var phone: String? = null
    var email: String? = null
    /** YYYY-MM-DD */
    var birthday: String? = null
}

@InvokeArg
class NewContactsArgs {
    var contacts: Array<NewContact> = arrayOf()
}

@InvokeArg
class ContactData {
    var contactId: String = ""
    var phone: String? = null
    var email: String? = null
}

@InvokeArg
class ContactIdsArgs {
    var ids: Array<String> = arrayOf()
}

@InvokeArg
class ContactDataArgs {
    var items: Array<ContactData> = arrayOf()
}

/**
 * The UI side of [MediaService] and the update installer.
 * Media buttons (notification, lock screen, headset) come back to the page as
 * a "media" event with { action: play | pause | next | stop }.
 */
@TauriPlugin(
    permissions = [
        Permission(strings = [Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS], alias = "contacts")
    ]
)
class DevicePlugin(private val activity: Activity) : Plugin(activity) {
    private var webView: WebView? = null

    override fun load(webView: WebView) {
        this.webView = webView
        instance = this
        // Opened from a home-screen widget: the app picks the action up once it is ready.
        WidgetStore.fromIntent(activity.intent)?.let { WidgetStore.setOpen(activity, it) }
    }

    override fun onNewIntent(intent: Intent) {
        val action = WidgetStore.fromIntent(intent) ?: return
        WidgetStore.setOpen(activity, action)
        widgetChanged()
    }

    /** Tells the page that a widget was tapped or ticked; it then asks with widgets_take. */
    fun widgetChanged() {
        Handler(Looper.getMainLooper()).post { trigger("widget", JSObject()) }
    }

    // ---------- Home-screen widgets ----------

    /** The app's latest snapshot for the widgets (JSON text); redraws every widget. */
    @Command
    fun widgetsUpdate(invoke: Invoke) {
        try {
            val args = invoke.parseArgs(WidgetDataArgs::class.java)
            WidgetStore.saveSnapshot(activity.applicationContext, args.data)
            WidgetStore.refreshAll(activity.applicationContext)
            QuickEntry.updateShortcuts(activity.applicationContext, WidgetStore.snapshot(activity.applicationContext))
            invoke.resolve()
        } catch (ex: Exception) {
            invoke.reject(ex.message)
        }
    }

    /** The widget tap to act on, the ticks made on widgets, and which lists and notes widgets show. */
    @Command
    fun widgetsTake(invoke: Invoke) {
        try {
            invoke.resolve(JSObject(WidgetStore.take(activity.applicationContext).toString()))
        } catch (ex: Exception) {
            invoke.reject(ex.message)
        }
    }

    /** What another app shared last: { text, subject, files: [{ name, path }], missed }. */
    @Command
    fun shareTake(invoke: Invoke) {
        try {
            invoke.resolve(JSObject(QuickEntry.takeShare(activity.applicationContext).toString()))
        } catch (ex: Exception) {
            invoke.reject(ex.message)
        }
    }

    /** The shared files are in the vault, or were not wanted. */
    @Command
    fun shareDone(invoke: Invoke) {
        QuickEntry.clearShare(activity.applicationContext)
        invoke.resolve()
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

    // ---------- Phone contacts ----------
    // People notes and the phone's address book: read every contact, add new
    // ones, and add a missing phone number or e-mail to a contact.

    private fun withContacts(invoke: Invoke, then: String, run: () -> Unit) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) run()
        else requestPermissionForAlias("contacts", invoke, then)
    }

    @Command
    fun contactsList(invoke: Invoke) = withContacts(invoke, "contactsListAllowed") { readContacts(invoke) }

    @PermissionCallback
    fun contactsListAllowed(invoke: Invoke) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) readContacts(invoke) else invoke.reject("denied")
    }

    private fun readContacts(invoke: Invoke) {
        Thread {
            try {
                val byId = LinkedHashMap<String, JSObject>()
                val phones = HashMap<String, JSONArray>()
                val emails = HashMap<String, JSONArray>()
                val websites = HashMap<String, JSONArray>()
                val relations = HashMap<String, JSONArray>()
                val events = HashMap<String, JSONArray>()
                val ims = HashMap<String, JSONArray>()
                val projection = arrayOf(
                    ContactsContract.Data.CONTACT_ID, ContactsContract.Data.MIMETYPE, ContactsContract.Data.DATA1,
                    ContactsContract.Data.DATA2, ContactsContract.Data.DISPLAY_NAME,
                    ContactsContract.Data.DATA4, ContactsContract.Data.DATA5, ContactsContract.Data.DATA6,
                    ContactsContract.Data.PHOTO_URI, ContactsContract.Data.DATA3
                )
                activity.contentResolver.query(ContactsContract.Data.CONTENT_URI, projection, null, null, ContactsContract.Data.DISPLAY_NAME + " ASC")?.use { c ->
                    while (c.moveToNext()) {
                        val id = c.getString(0) ?: continue
                        val mime = c.getString(1) ?: ""
                        val data = c.getString(2) ?: ""
                        val obj = byId.getOrPut(id) {
                            val o = JSObject(); o.put("id", id); o.put("name", c.getString(4) ?: ""); o
                        }
                        if (!c.isNull(8)) obj.put("hasPhoto", true)
                        when (mime) {
                            ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE -> if (data.isNotBlank()) phones.getOrPut(id) { JSONArray() }.put(data)
                            ContactsContract.CommonDataKinds.Email.CONTENT_ITEM_TYPE -> if (data.isNotBlank()) emails.getOrPut(id) { JSONArray() }.put(data)
                            ContactsContract.CommonDataKinds.Event.CONTENT_ITEM_TYPE ->
                                if (c.getInt(3) == ContactsContract.CommonDataKinds.Event.TYPE_BIRTHDAY && data.isNotBlank()) obj.put("birthday", data)
                                else if (data.isNotBlank()) {
                                    val r = JSObject(); r.put("date", data)
                                    r.put("type", ContactsContract.CommonDataKinds.Event.getTypeLabel(activity.resources, c.getInt(3), c.getString(9) ?: "").toString())
                                    events.getOrPut(id) { JSONArray() }.put(r)
                                }
                            ContactsContract.CommonDataKinds.Organization.CONTENT_ITEM_TYPE -> {
                                if (data.isNotBlank()) obj.put("org", data)
                                c.getString(5)?.takeIf { it.isNotBlank() }?.let { obj.put("title", it) }
                                c.getString(6)?.takeIf { it.isNotBlank() }?.let { obj.put("department", it) }
                            }
                            ContactsContract.CommonDataKinds.Nickname.CONTENT_ITEM_TYPE -> if (data.isNotBlank()) obj.put("nickname", data)
                            ContactsContract.CommonDataKinds.Note.CONTENT_ITEM_TYPE -> if (data.isNotBlank()) obj.put("note", data)
                            ContactsContract.CommonDataKinds.Website.CONTENT_ITEM_TYPE -> if (data.isNotBlank()) websites.getOrPut(id) { JSONArray() }.put(data)
                            ContactsContract.CommonDataKinds.Relation.CONTENT_ITEM_TYPE -> if (data.isNotBlank()) {
                                val r = JSObject(); r.put("name", data)
                                r.put("type", ContactsContract.CommonDataKinds.Relation.getTypeLabel(activity.resources, c.getInt(3), c.getString(9) ?: "").toString())
                                relations.getOrPut(id) { JSONArray() }.put(r)
                            }
                            ContactsContract.CommonDataKinds.Im.CONTENT_ITEM_TYPE -> if (data.isNotBlank()) {
                                val r = JSObject(); r.put("handle", data)
                                val proto = if (c.isNull(6)) -1 else c.getInt(6)
                                r.put("service", if (proto == ContactsContract.CommonDataKinds.Im.PROTOCOL_CUSTOM) (c.getString(7) ?: "") else ContactsContract.CommonDataKinds.Im.getProtocolLabel(activity.resources, proto, "").toString())
                                ims.getOrPut(id) { JSONArray() }.put(r)
                            }
                            ContactsContract.CommonDataKinds.StructuredPostal.CONTENT_ITEM_TYPE -> if (data.isNotBlank()) obj.put("address", data)
                        }
                    }
                }
                val list = JSONArray()
                for ((id, o) in byId) {
                    if ((o.getString("name") ?: "").isBlank()) continue
                    o.put("phones", phones[id] ?: JSONArray())
                    o.put("emails", emails[id] ?: JSONArray())
                    o.put("websites", websites[id] ?: JSONArray())
                    o.put("relations", relations[id] ?: JSONArray())
                    o.put("events", events[id] ?: JSONArray())
                    o.put("ims", ims[id] ?: JSONArray())
                    list.put(o)
                }
                val out = JSObject(); out.put("contacts", list)
                invoke.resolve(out)
            } catch (ex: Exception) {
                invoke.reject(ex.message)
            }
        }.start()
    }

    /** Each contact's photo (the large one when there is one) as base64 JPEG, or null. */
    @Command
    fun contactsPhotos(invoke: Invoke) = withContacts(invoke, "contactsPhotosAllowed") { readPhotos(invoke) }

    @PermissionCallback
    fun contactsPhotosAllowed(invoke: Invoke) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) readPhotos(invoke) else invoke.reject("denied")
    }

    private fun readPhotos(invoke: Invoke) {
        val args = try { invoke.parseArgs(ContactIdsArgs::class.java) } catch (ex: Exception) { invoke.reject(ex.message); return }
        Thread {
            try {
                val out = JSONArray()
                for (id in args.ids) {
                    val uri = android.content.ContentUris.withAppendedId(ContactsContract.Contacts.CONTENT_URI, id.toLongOrNull() ?: -1)
                    val bytes = try {
                        ContactsContract.Contacts.openContactPhotoInputStream(activity.contentResolver, uri, true)?.use { it.readBytes() }
                    } catch (_: Exception) { null }
                    out.put(if (bytes != null && bytes.size < 4 * 1024 * 1024) android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP) else org.json.JSONObject.NULL)
                }
                val res = JSObject(); res.put("photos", out)
                invoke.resolve(res)
            } catch (ex: Exception) {
                invoke.reject(ex.message)
            }
        }.start()
    }

    @Command
    fun contactsAdd(invoke: Invoke) = withContacts(invoke, "contactsAddAllowed") { addContacts(invoke) }

    @PermissionCallback
    fun contactsAddAllowed(invoke: Invoke) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) addContacts(invoke) else invoke.reject("denied")
    }

    private fun addContacts(invoke: Invoke) {
        val args = try { invoke.parseArgs(NewContactsArgs::class.java) } catch (ex: Exception) { invoke.reject(ex.message); return }
        Thread {
            try {
                val ids = JSONArray()
                for (n in args.contacts) {
                    if (n.name.isBlank()) { ids.put(org.json.JSONObject.NULL); continue }
                    val ops = ArrayList<ContentProviderOperation>()
                    ops.add(ContentProviderOperation.newInsert(ContactsContract.RawContacts.CONTENT_URI)
                        .withValue(ContactsContract.RawContacts.ACCOUNT_TYPE, null)
                        .withValue(ContactsContract.RawContacts.ACCOUNT_NAME, null).build())
                    ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                        .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0)
                        .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE)
                        .withValue(ContactsContract.CommonDataKinds.StructuredName.DISPLAY_NAME, n.name).build())
                    n.phone?.takeIf { it.isNotBlank() }?.let {
                        ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                            .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0)
                            .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE)
                            .withValue(ContactsContract.CommonDataKinds.Phone.NUMBER, it)
                            .withValue(ContactsContract.CommonDataKinds.Phone.TYPE, ContactsContract.CommonDataKinds.Phone.TYPE_MOBILE).build())
                    }
                    n.email?.takeIf { it.isNotBlank() }?.let {
                        ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                            .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0)
                            .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Email.CONTENT_ITEM_TYPE)
                            .withValue(ContactsContract.CommonDataKinds.Email.ADDRESS, it)
                            .withValue(ContactsContract.CommonDataKinds.Email.TYPE, ContactsContract.CommonDataKinds.Email.TYPE_HOME).build())
                    }
                    n.birthday?.takeIf { it.isNotBlank() }?.let {
                        ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                            .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0)
                            .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Event.CONTENT_ITEM_TYPE)
                            .withValue(ContactsContract.CommonDataKinds.Event.START_DATE, it)
                            .withValue(ContactsContract.CommonDataKinds.Event.TYPE, ContactsContract.CommonDataKinds.Event.TYPE_BIRTHDAY).build())
                    }
                    val res = activity.contentResolver.applyBatch(ContactsContract.AUTHORITY, ops)
                    val rawId = res.firstOrNull()?.uri?.lastPathSegment
                    var contactId: String? = null
                    if (rawId != null) {
                        activity.contentResolver.query(ContactsContract.RawContacts.CONTENT_URI, arrayOf(ContactsContract.RawContacts.CONTACT_ID),
                            ContactsContract.RawContacts._ID + "=?", arrayOf(rawId), null)?.use { c -> if (c.moveToFirst()) contactId = c.getString(0) }
                    }
                    ids.put(contactId ?: org.json.JSONObject.NULL)
                }
                val out = JSObject(); out.put("ids", ids)
                invoke.resolve(out)
            } catch (ex: Exception) {
                invoke.reject(ex.message)
            }
        }.start()
    }

    @Command
    fun contactsAddData(invoke: Invoke) = withContacts(invoke, "contactsAddDataAllowed") { addContactData(invoke) }

    @PermissionCallback
    fun contactsAddDataAllowed(invoke: Invoke) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) addContactData(invoke) else invoke.reject("denied")
    }

    private fun addContactData(invoke: Invoke) {
        val args = try { invoke.parseArgs(ContactDataArgs::class.java) } catch (ex: Exception) { invoke.reject(ex.message); return }
        Thread {
            try {
                var added = 0
                for (item in args.items) {
                    var rawId: String? = null
                    activity.contentResolver.query(ContactsContract.RawContacts.CONTENT_URI, arrayOf(ContactsContract.RawContacts._ID),
                        ContactsContract.RawContacts.CONTACT_ID + "=?", arrayOf(item.contactId), null)?.use { c -> if (c.moveToFirst()) rawId = c.getString(0) }
                    val raw = rawId ?: continue
                    val ops = ArrayList<ContentProviderOperation>()
                    item.phone?.takeIf { it.isNotBlank() }?.let {
                        ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                            .withValue(ContactsContract.Data.RAW_CONTACT_ID, raw)
                            .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE)
                            .withValue(ContactsContract.CommonDataKinds.Phone.NUMBER, it)
                            .withValue(ContactsContract.CommonDataKinds.Phone.TYPE, ContactsContract.CommonDataKinds.Phone.TYPE_MOBILE).build())
                    }
                    item.email?.takeIf { it.isNotBlank() }?.let {
                        ops.add(ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                            .withValue(ContactsContract.Data.RAW_CONTACT_ID, raw)
                            .withValue(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Email.CONTENT_ITEM_TYPE)
                            .withValue(ContactsContract.CommonDataKinds.Email.ADDRESS, it)
                            .withValue(ContactsContract.CommonDataKinds.Email.TYPE, ContactsContract.CommonDataKinds.Email.TYPE_HOME).build())
                    }
                    if (ops.isEmpty()) continue
                    activity.contentResolver.applyBatch(ContactsContract.AUTHORITY, ops)
                    added++
                }
                val out = JSObject(); out.put("updated", added)
                invoke.resolve(out)
            } catch (ex: Exception) {
                invoke.reject(ex.message)
            }
        }.start()
    }

    companion object {
        @Volatile
        var instance: DevicePlugin? = null
    }
}

/** Its own class so it never clashes with another plugin's FileProvider entry. */
class UpdateFileProvider : FileProvider()
