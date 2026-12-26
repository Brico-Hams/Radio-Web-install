package org.bricohams.radio

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

enum class RemoteLinkState { OPENING, CONNECTED, LOST }

/** What the page answers to window.radicodexLink(): "true", "false", or "null" when the agent is older and has no answer. */
internal fun nextLinkState(previous: RemoteLinkState, answer: String?): RemoteLinkState = when (answer) {
    "true" -> RemoteLinkState.CONNECTED
    // Not connected yet is not a loss.
    "false" -> if (previous == RemoteLinkState.OPENING) RemoteLinkState.OPENING else RemoteLinkState.LOST
    else -> previous
}

/**
 * Keeps the remote console listening while its screen is not in front, always with a visible notification: the station,
 * the link state and a button to disconnect. It holds no key or session and never keys the radio: RemoteShackActivity
 * releases the PTT before going to the background, and only a new press of the operator can key it again.
 */
class RemoteShackService : Service() {
    companion object {
        internal const val ACTION_DISCONNECT = "org.bricohams.radio.REMOTE_DISCONNECT"
        internal const val EXTRA_STATION = "station"
        internal const val EXTRA_STATE = "state"
        internal const val CHANNEL_STATUS = "remote_status"
        internal const val CHANNEL_LOST = "remote_lost"
        internal const val STATUS_ID = 731
        internal const val LOST_ID = 732

        /** Set by the open console; runs on the main thread. */
        internal var onDisconnect: (() -> Unit)? = null
        var running = false
            private set

        /** Only from the foreground. False when Android refuses: the console then stops in the background, as without it. */
        fun show(context: Context, station: String, state: RemoteLinkState): Boolean = try {
            context.startService(Intent(context, RemoteShackService::class.java)
                .putExtra(EXTRA_STATION, station).putExtra(EXTRA_STATE, state.name)) != null
        } catch (error: IllegalStateException) { false }

        fun stop(context: Context) {
            onDisconnect = null
            context.stopService(Intent(context, RemoteShackService::class.java))
        }
    }

    private var shown: RemoteLinkState? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL_STATUS, getString(R.string.remote_channel_status), NotificationManager.IMPORTANCE_LOW))
        manager.createNotificationChannel(NotificationChannel(CHANNEL_LOST, getString(R.string.remote_channel_lost), NotificationManager.IMPORTANCE_HIGH))
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent == null || intent.action == ACTION_DISCONNECT) {
            val disconnect = onDisconnect
            stopSelf()
            disconnect?.invoke()
            return START_NOT_STICKY
        }
        val station = intent.getStringExtra(EXTRA_STATION).orEmpty()
        val state = RemoteLinkState.entries.firstOrNull { it.name == intent.getStringExtra(EXTRA_STATE) } ?: RemoteLinkState.OPENING
        try {
            val notice = status(station, state)
            if (Build.VERSION.SDK_INT >= 29) startForeground(STATUS_ID, notice, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            else startForeground(STATUS_ID, notice)
            running = true
        } catch (error: IllegalStateException) {
            // Android 12+: not allowed to go to the foreground from here.
            stopSelf()
            return START_NOT_STICKY
        }
        val manager = getSystemService(NotificationManager::class.java)
        if (state == RemoteLinkState.LOST && shown != RemoteLinkState.LOST) manager.notify(LOST_ID, lost(station))
        if (state == RemoteLinkState.CONNECTED) manager.cancel(LOST_ID)
        shown = state
        return START_NOT_STICKY
    }

    private fun open(): PendingIntent = PendingIntent.getActivity(this, 0,
        Intent(this, RemoteShackActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)

    private fun status(station: String, state: RemoteLinkState): Notification {
        val disconnect = PendingIntent.getService(this, 1,
            Intent(this, RemoteShackService::class.java).setAction(ACTION_DISCONNECT), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL_STATUS)
            .setSmallIcon(R.drawable.ic_radio)
            .setContentTitle(getString(when (state) {
                RemoteLinkState.OPENING -> R.string.remote_notice_opening
                RemoteLinkState.CONNECTED -> R.string.remote_notice_connected
                RemoteLinkState.LOST -> R.string.remote_notice_lost
            }))
            .setContentText(station)
            .setContentIntent(open())
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .addAction(Notification.Action.Builder(null, getString(R.string.remote_disconnect_now), disconnect).build())
            .build()
    }

    private fun lost(station: String): Notification = Notification.Builder(this, CHANNEL_LOST)
        .setSmallIcon(R.drawable.ic_warning)
        .setContentTitle(getString(R.string.remote_notice_lost))
        .setContentText(getString(R.string.remote_notice_lost_detail))
        .setSubText(station)
        .setContentIntent(open())
        .setAutoCancel(true)
        .setVisibility(Notification.VISIBILITY_PRIVATE)
        .build()

    /** Swiping the app away closes the console, so nothing is left to keep alive. */
    override fun onTaskRemoved(rootIntent: Intent?) { stopSelf() }

    override fun onDestroy() {
        running = false
        getSystemService(NotificationManager::class.java).cancel(LOST_ID)
        super.onDestroy()
    }
}
