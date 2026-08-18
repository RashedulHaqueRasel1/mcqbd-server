import { ENV } from '../config/env.config.js';
import { logger } from './logger.js';

export interface SendEmailPayload {
  to: string;
  name?: string;
  subject: string;
  htmlContent: string;
  textContent?: string;
}

/**
 * Core Brevo Transactional Email Dispatcher (Using Native Fetch)
 */
export const sendBrevoEmail = async (payload: SendEmailPayload): Promise<boolean> => {
  const { to, name, subject, htmlContent, textContent } = payload;

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': ENV.BREVO_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: ENV.BREVO_SENDER_NAME,
          email: ENV.BREVO_SENDER_EMAIL,
        },
        to: [
          {
            email: to,
            name: name || to.split('@')[0],
          },
        ],
        subject,
        htmlContent,
        textContent: textContent || htmlContent.replace(/<[^>]*>?/gm, ''),
      }),
    });

    const data: any = await response.json();

    if (response.ok) {
      logger.info(
        `📧 [BREVO EMAIL SENT] To: ${to} | Subject: "${subject}" | MessageID: ${data?.messageId}`
      );
      return true;
    } else {
      logger.error(
        `❌ [BREVO EMAIL FAILURE] To: ${to} | Error: ${data?.message || response.statusText}`
      );
      return false;
    }
  } catch (error: any) {
    logger.error(
      `❌ [BREVO EMAIL EXCEPTION] To: ${to} | Error: ${error?.message}`
    );
    return false;
  }
};

/**
 * Send Single-Use OTP Verification Email via Brevo
 */
export const sendOtpVerificationEmail = async (
  email: string,
  name: string,
  otp: string
): Promise<boolean> => {
  const htmlContent = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background-color: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0;">
      <div style="text-align: center; padding-bottom: 20px; border-bottom: 1px solid #f1f5f9;">
        <h2 style="color: #067a46; margin: 0; font-size: 24px; font-weight: 800;">${ENV.BREVO_SENDER_NAME}</h2>
        <p style="color: #64748b; font-size: 12px; margin-top: 4px; text-transform: uppercase; letter-spacing: 1px;">Single-Use OTP Verification</p>
      </div>

      <div style="padding: 24px 0; text-align: center;">
        <p style="color: #1e293b; font-size: 15px; font-weight: 600; margin-bottom: 16px;">Hello ${name},</p>
        <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-bottom: 24px;">Your single-use OTP verification code for MCQ BD login/registration is:</p>
        
        <div style="background-color: #f0fdf4; border: 2px dashed #067a46; border-radius: 12px; padding: 16px; display: inline-block; min-width: 180px;">
          <span style="font-size: 32px; font-weight: 900; letter-spacing: 8px; color: #067a46;">${otp}</span>
        </div>

        <p style="color: #94a3b8; font-size: 12px; margin-top: 20px;">This code is valid for <strong>${ENV.OTP_EXPIRES_IN_MINUTES} minutes</strong>. Maximum attempts per window: ${ENV.OTP_MAX_ATTEMPTS_PER_WINDOW}. Please do not share this code with anyone.</p>
      </div>

      <div style="border-top: 1px solid #f1f5f9; padding-top: 16px; text-align: center; color: #94a3b8; font-size: 11px;">
        <p style="margin: 0;">&copy; 2026 MCQ BD. High-Deliverability Security System.</p>
      </div>
    </div>
  `;

  return sendBrevoEmail({
    to: email,
    name,
    subject: `${otp} is your ${ENV.BREVO_SENDER_NAME} OTP Verification Code`,
    htmlContent,
  });
};

/**
 * Send Welcome Confirmation Email via Brevo
 */
export const sendWelcomeEmail = async (email: string, name: string): Promise<boolean> => {
  const htmlContent = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background-color: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0;">
      <div style="text-align: center; padding-bottom: 20px; border-bottom: 1px solid #f1f5f9;">
        <h2 style="color: #067a46; margin: 0; font-size: 24px; font-weight: 800;">Welcome to ${ENV.BREVO_SENDER_NAME}! 🎉</h2>
      </div>

      <div style="padding: 24px 0;">
        <p style="color: #1e293b; font-size: 15px; font-weight: 600;">Dear ${name},</p>
        <p style="color: #475569; font-size: 14px; line-height: 1.6;">Thank you for registering on MCQ BD Platform! Your account has been successfully created and verified.</p>
        <p style="color: #475569; font-size: 14px; line-height: 1.6;">You can now participate in MCQ exams, practice questions, and contribute to the community feed.</p>
      </div>

      <div style="border-top: 1px solid #f1f5f9; padding-top: 16px; text-align: center; color: #94a3b8; font-size: 11px;">
        <p style="margin: 0;">&copy; 2026 MCQ BD Platform.</p>
      </div>
    </div>
  `;

  return sendBrevoEmail({
    to: email,
    name,
    subject: `Welcome to ${ENV.BREVO_SENDER_NAME}! 🎉`,
    htmlContent,
  });
};

/**
 * Send Post Suspended Email Notification via Brevo
 */
export const sendPostSuspendedEmail = async (
  userEmail: string,
  userName: string,
  questionTitle: string,
  reason: string
): Promise<boolean> => {
  const htmlContent = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background-color: #ffffff; border-radius: 16px; border: 1px solid #fee2e2;">
      <div style="text-align: center; padding-bottom: 20px; border-bottom: 1px solid #fef2f2;">
        <h2 style="color: #dc2626; margin: 0; font-size: 20px; font-weight: 800;">Notice: MCQ Post Suspended</h2>
      </div>

      <div style="padding: 20px 0;">
        <p style="color: #1e293b; font-size: 14px; font-weight: 600;">Dear ${userName},</p>
        <p style="color: #475569; font-size: 13px; line-height: 1.6;">Your community MCQ post titled <strong>"${questionTitle}"</strong> has been suspended by our moderation team.</p>
        
        <div style="background-color: #fff7ed; border-left: 4px solid #f97316; padding: 12px 16px; margin: 16px 0; border-radius: 4px;">
          <p style="margin: 0; color: #c2410c; font-size: 13px; font-weight: 700;">Reason for Suspension:</p>
          <p style="margin: 4px 0 0 0; color: #9a3412; font-size: 13px;">"${reason}"</p>
        </div>

        <p style="color: #64748b; font-size: 12px;">If you have any questions, please contact support at support@mcqbd.com.</p>
      </div>

      <div style="border-top: 1px solid #f1f5f9; padding-top: 16px; text-align: center; color: #94a3b8; font-size: 11px;">
        <p style="margin: 0;">&copy; 2026 MCQ BD Moderation Team.</p>
      </div>
    </div>
  `;

  return sendBrevoEmail({
    to: userEmail,
    name: userName,
    subject: `Notice: Your MCQ Post has been Suspended`,
    htmlContent,
  });
};
