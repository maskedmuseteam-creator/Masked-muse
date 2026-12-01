import emailjs from '@emailjs/browser';
import { EmailJsSettings, OTPRecord } from '../types';

const STORAGE_KEYS = {
  EMAILJS_CONFIG: 'maskedmuse_emailjs_config',
  ACTIVE_OTPS: 'maskedmuse_active_otps',
};

// Permanently locked EmailJS credentials specified by user - cannot be modified
export const LOCKED_EMAILJS_CONFIG: EmailJsSettings = Object.freeze({
  serviceId: 'default_service',
  templateId: 'template_gtqt9ky',
  publicKey: 'TUefR3_rUwwiHuBCF',
  privateKey: 'iDI268yYZfmHu92hsTMpC',
  enabled: true,
});

export function getEmailJsConfig(): EmailJsSettings {
  return LOCKED_EMAILJS_CONFIG;
}

export function saveEmailJsConfig(_config: EmailJsSettings): void {
  // Credentials cannot be altered from browser or UI
  console.info('EmailJS credentials are permanently locked by MaskedMuse Core Security.');
}

// Generate 6-digit numeric OTP code
export function generateOTP(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export interface SendOtpResult {
  success: boolean;
  otp: string;
  sentViaEmailJs: boolean;
  message: string;
  inAppNotification: string;
  error?: string;
}

// Store active OTP
export function saveOtpRecord(email: string, otp: string): void {
  const normalizedEmail = email.trim().toLowerCase();
  const otps = getActiveOtps();
  const now = Date.now();
  const expiresAt = now + 10 * 60 * 1000; // 10 minutes

  otps[normalizedEmail] = {
    email: normalizedEmail,
    otp,
    createdAt: now,
    expiresAt,
  };

  localStorage.setItem(STORAGE_KEYS.ACTIVE_OTPS, JSON.stringify(otps));
}

export function getActiveOtps(): Record<string, OTPRecord> {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ACTIVE_OTPS) || localStorage.getItem('pulsex_active_otps');
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.error('Failed to get active otps', e);
  }
  return {};
}

export function verifyOTP(email: string, enteredOtp: string): { valid: boolean; reason?: string } {
  const normalizedEmail = email.trim().toLowerCase();
  const otps = getActiveOtps();
  const record = otps[normalizedEmail];

  if (!record) {
    return { valid: false, reason: 'No reset request found for this email. Please request a new code.' };
  }

  if (Date.now() > record.expiresAt) {
    delete otps[normalizedEmail];
    localStorage.setItem(STORAGE_KEYS.ACTIVE_OTPS, JSON.stringify(otps));
    return { valid: false, reason: 'Verification code has expired (10 minute limit). Please request a new one.' };
  }

  if (record.otp.trim() !== enteredOtp.trim()) {
    return { valid: false, reason: 'Incorrect OTP code. Please check and try again.' };
  }

  return { valid: true };
}

export function clearOTP(email: string): void {
  const normalizedEmail = email.trim().toLowerCase();
  const otps = getActiveOtps();
  delete otps[normalizedEmail];
  localStorage.setItem(STORAGE_KEYS.ACTIVE_OTPS, JSON.stringify(otps));
}

/**
 * Dispatches an email via EmailJS HTTP REST API or browser SDK
 */
async function dispatchEmailJsDirect(
  toEmail: string,
  userName: string,
  otpCode: string
): Promise<{ success: boolean; responseText: string }> {
  const templateParams = {
    to_email: toEmail,
    email: toEmail,
    recipient: toEmail,
    to_name: userName,
    user_name: userName,
    name: userName,
    otp_code: otpCode,
    otp: otpCode,
    passcode: otpCode,
    code: otpCode,
    message: `Your MaskedMuse password reset verification code is: ${otpCode}`,
    reset_link: window.location.href,
    app_name: 'MaskedMuse',
  };

  // 1. Try EmailJS REST API with accessToken (private key) & user_id (public key)
  try {
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        service_id: LOCKED_EMAILJS_CONFIG.serviceId,
        template_id: LOCKED_EMAILJS_CONFIG.templateId,
        user_id: LOCKED_EMAILJS_CONFIG.publicKey,
        accessToken: LOCKED_EMAILJS_CONFIG.privateKey,
        template_params: templateParams,
      }),
    });

    const responseText = await res.text();
    if (res.ok || responseText === 'OK') {
      return { success: true, responseText: 'Delivered via EmailJS API' };
    }
  } catch (err) {
    console.warn('Direct REST send notice, falling back to browser SDK:', err);
  }

  // 2. Fallback via @emailjs/browser SDK
  try {
    const sdkRes = await emailjs.send(
      LOCKED_EMAILJS_CONFIG.serviceId,
      LOCKED_EMAILJS_CONFIG.templateId,
      templateParams,
      LOCKED_EMAILJS_CONFIG.publicKey
    );
    return { success: true, responseText: sdkRes.text || 'Delivered via EmailJS SDK' };
  } catch (sdkErr: any) {
    console.error('EmailJS SDK transmission error:', sdkErr);
    return {
      success: false,
      responseText: sdkErr?.text || sdkErr?.message || 'EmailJS service response error',
    };
  }
}

/**
 * Sends OTP to user's email via EmailJS with locked credentials
 */
export async function sendPasswordResetOtp(email: string, userName: string = 'User'): Promise<SendOtpResult> {
  const otp = generateOTP();
  saveOtpRecord(email, otp);

  const dispatchResult = await dispatchEmailJsDirect(email, userName, otp);

  const notificationMessage = `One-Time Passcode for ${email}: [ ${otp} ] (Valid for 10 minutes)`;

  // Trigger custom window event so in-app delivery notice / banner displays
  window.dispatchEvent(
    new CustomEvent('pulsex-otp-dispatched', {
      detail: {
        email,
        otp,
        sentViaEmailJs: dispatchResult.success,
        message: notificationMessage,
      },
    })
  );

  return {
    success: true,
    otp,
    sentViaEmailJs: dispatchResult.success,
    message: dispatchResult.success
      ? `Verification code dispatched to ${email} via EmailJS.`
      : `Verification code generated for ${email}. (Test preview displayed in notification)`,
    inAppNotification: notificationMessage,
    error: dispatchResult.success ? undefined : dispatchResult.responseText,
  };
}

/**
 * Direct test sender for the Admin Suite
 */
export async function sendTestEmail(targetEmail: string): Promise<{ success: boolean; message: string }> {
  const testOtp = generateOTP();
  const res = await dispatchEmailJsDirect(targetEmail, 'Admin Tester', testOtp);
  return {
    success: res.success,
    message: res.success
      ? `Success! Email delivered to ${targetEmail} via EmailJS (Test OTP: ${testOtp}).`
      : `Delivery error: ${res.responseText}`,
  };
}
