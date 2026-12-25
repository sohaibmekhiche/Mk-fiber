/**
 * Mobile Phone & Web Push Notifications Utility for MKFIBER
 * Supports Android, iOS Safari 16.4+ (PWA), and Desktop browsers.
 */

export interface NotificationStatus {
  isSupported: boolean;
  permission: NotificationPermission;
}

export function getNotificationStatus(): NotificationStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { isSupported: false, permission: 'denied' };
  }
  return {
    isSupported: true,
    permission: Notification.permission,
  };
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  try {
    const result = await Notification.requestPermission();
    return result === 'granted';
  } catch (error) {
    console.warn('Error requesting notification permission:', error);
    return false;
  }
}

export interface SendNotificationOptions {
  body: string;
  tag?: string;
  icon?: string;
  badge?: string;
  data?: Record<string, any>;
  requireInteraction?: boolean;
}

/**
 * Sends a phone / browser push notification with vibration and direct action support
 */
export async function sendPhoneNotification(
  title: string, 
  options: SendNotificationOptions
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  if (Notification.permission !== 'granted') {
    return false;
  }

  const notificationOptions: NotificationOptions & { vibrate?: number[] } = {
    body: options.body,
    icon: options.icon || '/icon-192.png',
    badge: options.badge || '/icon-192.png',
    tag: options.tag || 'mkfiber-alert',
    data: options.data,
    requireInteraction: options.requireInteraction ?? false,
    vibrate: [250, 100, 250],
    dir: 'rtl',
    lang: 'ar',
  } as any;

  try {
    // 1. Try via Service Worker Registration if active (best for Mobile PWA)
    if ('serviceWorker' in navigator) {
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (registration && registration.showNotification) {
          await registration.showNotification(title, notificationOptions);
          return true;
        }
      } catch (swErr) {
        console.warn('Service worker notification fallback:', swErr);
      }
    }

    // 2. Direct Window Notification fallback
    const notification = new Notification(title, notificationOptions);
    notification.onclick = () => {
      window.focus();
      notification.close();
    };

    return true;
  } catch (err) {
    console.warn('Failed to display native phone notification:', err);
    return false;
  }
}

/**
 * Checks if a notification with a specific unique key has already been dispatched today
 * to avoid bothering the user repeatedly on the same day.
 */
export function hasNotificationBeenSentToday(key: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const today = new Date().toISOString().split('T')[0];
    const sentDate = localStorage.getItem(`mkfiber_notif_${key}`);
    return sentDate === today;
  } catch {
    return false;
  }
}

/**
 * Marks a notification as sent today
 */
export function markNotificationSentToday(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    const today = new Date().toISOString().split('T')[0];
    localStorage.setItem(`mkfiber_notif_${key}`, today);
  } catch {
    // ignore
  }
}
