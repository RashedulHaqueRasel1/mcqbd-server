import { logger } from './logger.js';

export interface PushMessagePayload {
  to: string;
  title: string;
  body: string;
  data?: Record<string, any>;
  sound?: 'default' | null;
  priority?: 'default' | 'normal' | 'high';
  /** Android channel of the app; it decides the sound and vibration */
  channelId?: string;
}

/**
 * Send Push Notification to mobile device via Expo Push Notification Gateway (FCM/APNs)
 */
export const sendPushNotification = async (payload: PushMessagePayload): Promise<boolean> => {
  try {
    const { to, title, body, data, sound = 'default', priority = 'high', channelId = 'default' } = payload;

    if (!to || !to.trim()) {
      return false;
    }

    // Expo Push Tokens start with ExponentPushToken[...] or ExpoPushToken[...]
    if (!to.startsWith('ExponentPushToken') && !to.startsWith('ExpoPushToken')) {
      logger.warn(`[PushNotification] Invalid push token format: ${to}`);
      return false;
    }

    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip, deflate',
      },
      body: JSON.stringify({
        to,
        title,
        body,
        sound,
        priority,
        // One of the channels the app creates; "default" pops up with sound and vibration
        channelId,
        data: data || {},
      }),
    });

    const result: any = await response.json();

    if (result.data?.status === 'ok') {
      logger.info(`📲 [PushNotification] Successfully sent push to token: ${to.substring(0, 25)}...`);
      return true;
    } else {
      logger.warn(`⚠️ [PushNotification] Expo API returned error: ${JSON.stringify(result.errors || result.data)}`);
      return false;
    }
  } catch (error: any) {
    logger.error(`❌ [PushNotification] Failed to send push notification: ${error.message}`);
    return false;
  }
};
