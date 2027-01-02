package com.kmjtechno.kristi.data

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.kmjtechno.kristi.MainActivity
import com.kmjtechno.kristi.R

object KristiNotificationHelper {
    private const val CHANNEL_ID = "kristi_jarvis_alerts_v1"

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Kristi AI Live Alerts",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Proactive Tier-C approvals, server alerts, and 24x7 mission updates"
                enableVibration(true)
            }
            mgr.createNotificationChannel(channel)
        }
    }

    fun showApprovalAlert(context: Context, count: Int, firstAction: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val ok = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!ok) return
        }
        ensureChannel(context)
        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pi = PendingIntent.getActivity(
            context,
            8201,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val body = if (firstAction.isNotBlank()) {
            "$count Tier-C approval(s) waiting: $firstAction"
        } else {
            "$count Tier-C approval(s) waiting in Gate tab"
        }
        val notif = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.kmj_official_icon)
            .setContentTitle("Kristi AI · Approval Required")
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        runCatching {
            NotificationManagerCompat.from(context).notify(8201, notif)
        }
    }
}
