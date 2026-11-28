package app.nosidian.device

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

/**
 * Keeps NoSidian alive while music plays (a media playback foreground
 * service) and shows the system media player: the notification, the
 * pull-down panel player and lock-screen controls. Playback itself stays in
 * the page; this only mirrors its state and sends button presses back.
 */
class MediaService : Service() {
    private var session: MediaSession? = null
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        current = this
        active = true
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL, "Music", NotificationManager.IMPORTANCE_LOW)
            channel.setShowBadge(false)
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
        session = MediaSession(this, "NoSidian").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() = send("play")
                override fun onPause() = send("pause")
                override fun onSkipToNext() = send("next")
                override fun onStop() = send("stop")
            })
            isActive = true
        }
        wakeLock = (getSystemService(Context.POWER_SERVICE) as PowerManager)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "NoSidian:music")
            .apply { setReferenceCounted(false) }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_PLAY -> send("play")
            ACTION_PAUSE -> send("pause")
            ACTION_NEXT -> send("next")
            ACTION_STOP -> {
                send("stop")
                stopSelf()
                return START_NOT_STICKY
            }
        }
        refresh()
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        active = false
        if (current === this) current = null
        wakeLock?.let { if (it.isHeld) it.release() }
        session?.release()
        session = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE) else @Suppress("DEPRECATION") stopForeground(true)
        super.onDestroy()
    }

    private fun send(action: String) {
        DevicePlugin.instance?.emit(action)
    }

    private fun pending(action: String, code: Int): PendingIntent =
        PendingIntent.getService(this, code, Intent(this, MediaService::class.java).setAction(action), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    fun refresh() {
        val s = session ?: return
        s.setMetadata(
            MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
                .build()
        )
        var actions = PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_STOP
        if (canNext) actions = actions or PlaybackState.ACTION_SKIP_TO_NEXT
        s.setPlaybackState(
            PlaybackState.Builder()
                .setActions(actions)
                .setState(if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
                .build()
        )

        val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
            it.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
            PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL) else @Suppress("DEPRECATION") Notification.Builder(this)
        val toggle = if (playing)
            Notification.Action.Builder(android.R.drawable.ic_media_pause, "Pause", pending(ACTION_PAUSE, 1)).build()
        else
            Notification.Action.Builder(android.R.drawable.ic_media_play, "Play", pending(ACTION_PLAY, 2)).build()
        builder.setSmallIcon(R.drawable.nosidian_stat_music)
            .setContentTitle(title)
            .setContentText(artist)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(playing)
            .setShowWhen(false)
            .setDeleteIntent(pending(ACTION_STOP, 4))
            .addAction(toggle)
        if (open != null) builder.setContentIntent(open)
        val compact = if (canNext) {
            builder.addAction(Notification.Action.Builder(android.R.drawable.ic_media_next, "Next", pending(ACTION_NEXT, 3)).build())
            intArrayOf(0, 1)
        } else intArrayOf(0)
        builder.setStyle(Notification.MediaStyle().setMediaSession(s.sessionToken).setShowActionsInCompactView(*compact))
        val notification = builder.build()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
        } catch (_: Exception) {
            // Not allowed right now (app in the background): show it as a plain notification.
            getSystemService(NotificationManager::class.java)?.notify(NOTIFICATION_ID, notification)
        }
        wakeLock?.let { if (playing && !it.isHeld) it.acquire(6 * 60 * 60 * 1000L) else if (!playing && it.isHeld) it.release() }
    }

    companion object {
        private const val CHANNEL = "nosidian-music"
        private const val NOTIFICATION_ID = 7341
        private const val ACTION_PLAY = "app.nosidian.device.PLAY"
        private const val ACTION_PAUSE = "app.nosidian.device.PAUSE"
        private const val ACTION_NEXT = "app.nosidian.device.NEXT"
        private const val ACTION_STOP = "app.nosidian.device.STOP"

        @Volatile
        var active = false
        @Volatile
        private var current: MediaService? = null
        private var title = ""
        private var artist = ""
        private var playing = false
        private var canNext = false

        fun show(context: Context, title: String, artist: String, playing: Boolean, canNext: Boolean) {
            this.title = title
            this.artist = artist
            this.playing = playing
            this.canNext = canNext
            val running = current
            if (running != null) {
                running.refresh()
                return
            }
            val intent = Intent(context, MediaService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent) else context.startService(intent)
        }

        fun hide(context: Context) {
            context.stopService(Intent(context, MediaService::class.java))
        }
    }
}
