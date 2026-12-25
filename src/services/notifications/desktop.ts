export type DesktopPermissionState = NotificationPermission | 'unsupported';

export function getDesktopNotificationPermission(): DesktopPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
}

/**
 * Must only be called from an explicit user action (for example clicking
 * "Enable desktop notifications"). Never call this on application startup.
 */
export async function requestDesktopNotificationPermission(): Promise<DesktopPermissionState> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showDesktopNotification(
  title: string,
  body: string,
  tag?: string,
): boolean {
  if (getDesktopNotificationPermission() !== 'granted') return false;
  try {
    const notification = new Notification(title, {
      body,
      tag,
      icon: `${import.meta.env.BASE_URL}favicon.svg`,
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}
