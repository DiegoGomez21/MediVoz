package com.medivoz.dosealarm

import android.content.Context
import android.content.Intent
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.service.NotificationsService
import expo.modules.notifications.service.delegates.ExpoPresentationDelegate

/** The receiver of expo-notifications with what a medicine alarm needs. */
class DoseAlarmService : NotificationsService() {
  /**
   * Marks every alert as an alarm. Recent Android versions play a channel's alarm sound as a common notification
   * unless the alert has this category, and then a phone on silent does not ring.
   */
  override fun getPresentationDelegate(context: Context) = object : ExpoPresentationDelegate(context) {
    override suspend fun createNotification(notification: Notification, notificationBehavior: NotificationBehaviorRecord?) =
      super.createNotification(notification, notificationBehavior).apply {
        category = android.app.Notification.CATEGORY_ALARM
      }
  }

  /** The phone was turned on: rings the doses whose time passed while it was off, which expo-notifications drops. */
  override fun onSetupScheduledNotifications(context: Context, intent: Intent) {
    val now = System.currentTimeMillis()
    val presentation = getPresentationDelegate(context)
    getSchedulingDelegate(context).getAllScheduledNotifications()
      .filter { isMissedDose(it.content.body?.optLong("at") ?: 0, now) }
      .forEach { presentation.presentNotification(Notification(it), null) }
    super.onSetupScheduledNotifications(context, intent)
  }
}

// Later than this, "take one" could fall too close to the next dose: it stays as pending in the app.
private const val MISSED_WINDOW_MS = 2 * 60 * 60 * 1000L

internal fun isMissedDose(at: Long, now: Long) = at in (now - MISSED_WINDOW_MS) until now
