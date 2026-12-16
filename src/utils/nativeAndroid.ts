import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Booking, HallSettings } from '../types/booking';
import {
  formatCurrency,
  getDayDifferenceFromToday,
  getPeriodLabel,
  getRemainingAmount,
  parseLocalDate,
} from './formatters';

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function checkNativeNotificationPermission(): Promise<
  'granted' | 'denied' | 'prompt'
> {
  if (!isNativeAndroid()) return 'denied';
  try {
    const status = await LocalNotifications.checkPermissions();
    if (status.display === 'granted') return 'granted';
    if (status.display === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'denied';
  }
}

export async function requestNativeNotificationPermission(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const status = await LocalNotifications.checkPermissions();
    if (status.display === 'granted') return true;
    const requested = await LocalNotifications.requestPermissions();
    return requested.display === 'granted';
  } catch {
    return false;
  }
}

export async function sendNativeImmediateNotification(
  title: string,
  body: string
): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.floor(Date.now() % 100000000),
          title,
          body,
          schedule: { at: new Date(Date.now() + 1000) },
        },
      ],
    });
  } catch {
    // Ignore native notification errors
  }
}

function hashIdToInt(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % 100000000;
}

/**
 * Schedules native Android local notifications for Today & Tomorrow bookings.
 * Safely no-ops on standard web browsers.
 */
export async function syncNativeBookingNotifications(
  bookings: Booking[],
  settings: HallSettings
): Promise<void> {
  if (!isNativeAndroid()) return;

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    // Clear previously scheduled notifications before re-syncing
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }

    const now = Date.now();
    const toSchedule = [];

    for (const booking of bookings) {
      if (booking.status === 'cancelled') continue;
      const diff = getDayDifferenceFromToday(booking.date);
      if (diff !== 0 && diff !== 1) continue;

      const eventDate = parseLocalDate(booking.date);
      // Morning reminder at 08:30 AM on the appointment day (or in 15s if Today morning has passed)
      const triggerAt = new Date(
        eventDate.getFullYear(),
        eventDate.getMonth(),
        eventDate.getDate(),
        8,
        30,
        0
      );

      let scheduleTime = triggerAt.getTime();
      if (diff === 0 && scheduleTime <= now) {
        // Schedule a prompt reminder if today's 08:30 has already passed
        scheduleTime = now + 15 * 1000;
      }

      if (scheduleTime <= now) continue;

      const remaining = getRemainingAmount(booking);
      const balanceText =
        remaining > 0
          ? `المتبقي: ${formatCurrency(remaining, settings.currency)}`
          : 'مدفوع بالكامل';
      const timeText = booking.appointmentTime ? ` · الساعة ${booking.appointmentTime}` : '';
      const serviceText = booking.serviceType ? ` · ${booking.serviceType}` : '';

      toSchedule.push({
        id: hashIdToInt(booking.id),
        title:
          diff === 0
            ? `موعد اليوم — ${settings.hallName}`
            : `تذكير موعد غداً — ${settings.hallName}`,
        body: `${booking.customerName} (${getPeriodLabel(
          booking.period
        )})${timeText}${serviceText} · ${balanceText}`,
        schedule: { at: new Date(scheduleTime), allowWhileIdle: true },
      });
    }

    if (toSchedule.length > 0) {
      await LocalNotifications.schedule({ notifications: toSchedule });
    }
  } catch {
    // Ignore native plugin errors gracefully
  }
}

/**
 * Registers the Android hardware back button listener.
 * Returns a cleanup function.
 */
export function registerNativeBackButton(
  onBack: () => boolean
): () => void {
  if (!isNativeAndroid()) {
    return () => {};
  }

  let removed = false;
  let listenerHandle: { remove: () => Promise<void> } | null = null;

  CapacitorApp.addListener('backButton', () => {
    const handled = onBack();
    if (!handled) {
      CapacitorApp.exitApp().catch(() => {});
    }
  })
    .then((handle) => {
      if (removed) {
        handle.remove().catch(() => {});
      } else {
        listenerHandle = handle;
      }
    })
    .catch(() => {});

  return () => {
    removed = true;
    if (listenerHandle) {
      listenerHandle.remove().catch(() => {});
    }
  };
}
