package org.bricohams.radio

import android.app.Activity
import android.app.AlertDialog
import android.webkit.JsResult

// window.confirm() of the remote console (e.g. the warning before writing a menu item not yet checked on the radio):
// shown as a native dialog, so the write only goes ahead on an explicit OK. Back, outside taps or a closed activity
// cancel it.
object WebConfirm {
    fun show(activity: Activity, message: String?, result: JsResult): Boolean =
        show(activity, message, result::confirm, result::cancel)

    fun show(activity: Activity, message: String?, confirm: () -> Unit, cancel: () -> Unit): Boolean {
        if (activity.isFinishing || activity.isDestroyed) { cancel(); return true }
        AlertDialog.Builder(activity)
            .setMessage(message.orEmpty())
            .setPositiveButton(android.R.string.ok) { _, _ -> confirm() }
            .setNegativeButton(android.R.string.cancel) { _, _ -> cancel() }
            .setOnCancelListener { cancel() }
            .show()
        return true
    }
}
