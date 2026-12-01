import { Post, User, ScheduledPost, DirectMessage, Conversation, GoogleSheetsBackupConfig } from '../types';

const STORAGE_KEYS = {
  SHEETS_CONFIG: 'maskedmuse_sheets_backup_config',
  SECONDARY_CACHE_POSTS: 'maskedmuse_secondary_backup_posts',
  SECONDARY_CACHE_USERS: 'maskedmuse_secondary_backup_users',
  SECONDARY_CACHE_SCHEDULED: 'maskedmuse_secondary_backup_scheduled',
  SECONDARY_CACHE_MESSAGES: 'maskedmuse_secondary_backup_messages',
  SECONDARY_CACHE_CONVERSATIONS: 'maskedmuse_secondary_backup_conversations',
};

const PREVIOUS_DEFAULT_URLS = [
  'https://script.google.com/macros/s/AKfycbxaYvRYcRTriGl7CF5oaLKev-bFoKwWU9fJ35dFSEx3Q2mfBc1ncJwWGW4EWjc8l6pvpA/exec',
];

export const DEFAULT_SHEETS_CONFIG: GoogleSheetsBackupConfig = {
  webAppUrl: 'https://script.google.com/macros/s/AKfycby0XBT93uZara7rxI6v3dtEMqazWZSp4c4qJiU6SvZS-D6j0R8YhNzTdprEU3IQSnVytA/exec',
  autoSyncEnabled: true,
  failoverEnabled: true,
  lastBackupTime: undefined,
  lastRestoreTime: undefined,
  syncedPostsCount: 0,
  syncedUsersCount: 0,
};

export function getSheetsConfig(): GoogleSheetsBackupConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SHEETS_CONFIG);
    if (raw) {
      const parsed = JSON.parse(raw);
      const savedUrl = parsed.webAppUrl?.trim();
      const shouldUpgradeUrl = !savedUrl || PREVIOUS_DEFAULT_URLS.includes(savedUrl);
      return {
        ...DEFAULT_SHEETS_CONFIG,
        ...parsed,
        webAppUrl: shouldUpgradeUrl ? DEFAULT_SHEETS_CONFIG.webAppUrl : savedUrl,
      };
    }
  } catch (e) {
    console.warn('Failed to load Google Sheets backup config:', e);
  }
  return DEFAULT_SHEETS_CONFIG;
}

export function saveSheetsConfig(updates: Partial<GoogleSheetsBackupConfig>): GoogleSheetsBackupConfig {
  const current = getSheetsConfig();
  const next: GoogleSheetsBackupConfig = { ...current, ...updates };
  localStorage.setItem(STORAGE_KEYS.SHEETS_CONFIG, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent('maskedmuse-sheets-config-updated', { detail: next }));
  return next;
}

// ----------------- LOCAL SECONDARY BACKUP STORAGE -----------------

export function getCachedSecondaryPosts(): Post[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SECONDARY_CACHE_POSTS);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Failed to load secondary cached posts:', e);
  }
  return [];
}

export function saveCachedSecondaryPosts(posts: Post[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.SECONDARY_CACHE_POSTS, JSON.stringify(posts));
  } catch (e) {
    console.warn('Failed to save secondary cached posts:', e);
  }
}

export function getCachedSecondaryUsers(): User[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SECONDARY_CACHE_USERS);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Failed to load secondary cached users:', e);
  }
  return [];
}

export function saveCachedSecondaryUsers(users: User[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.SECONDARY_CACHE_USERS, JSON.stringify(users));
  } catch (e) {
    console.warn('Failed to save secondary cached users:', e);
  }
}

export function getCachedSecondaryMessages(): DirectMessage[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SECONDARY_CACHE_MESSAGES);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Failed to load secondary cached messages:', e);
  }
  return [];
}

export function saveCachedSecondaryMessages(messages: DirectMessage[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.SECONDARY_CACHE_MESSAGES, JSON.stringify(messages));
  } catch (e) {
    console.warn('Failed to save secondary cached messages:', e);
  }
}

export function getCachedSecondaryConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SECONDARY_CACHE_CONVERSATIONS);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Failed to load secondary cached conversations:', e);
  }
  return [];
}

export function saveCachedSecondaryConversations(conversations: Conversation[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.SECONDARY_CACHE_CONVERSATIONS, JSON.stringify(conversations));
  } catch (e) {
    console.warn('Failed to save secondary cached conversations:', e);
  }
}

// ----------------- REMOTE GOOGLE SHEETS DISPATCH -----------------

/**
 * Dispatch data to Google Apps Script Web App
 */
async function sendToGoogleAppsScript(payload: any): Promise<{ success: boolean; data?: any; error?: string }> {
  const config = getSheetsConfig();
  if (!config.webAppUrl || !config.webAppUrl.trim().startsWith('http')) {
    return { success: false, error: 'Google Sheets Web App URL is not configured yet.' };
  }

  const cleanUrl = config.webAppUrl.trim();

  try {
    // Send via text/plain payload to avoid browser CORS preflight blocking in Google Apps Script redirects
    const response = await fetch(cleanUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      mode: 'cors',
    });

    const text = await response.text();
    let parsed: any;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { success: response.ok, rawText: text };
    }

    if (response.ok || parsed.success) {
      return { success: true, data: parsed };
    } else {
      return { success: false, error: parsed.error || `HTTP ${response.status}: Failed to reach Google Sheets.` };
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error reaching Google Apps Script.' };
  }
}

/**
 * Test ping connection to Google Sheets Web App
 */
export async function pingGoogleSheetsBackup(): Promise<{ online: boolean; message: string; details?: any }> {
  const config = getSheetsConfig();
  if (!config.webAppUrl || !config.webAppUrl.trim()) {
    return { online: false, message: 'No Google Sheets Web App URL configured. Please deploy Code.gs and enter the URL.' };
  }

  const cleanUrl = config.webAppUrl.trim();
  const pingUrl = cleanUrl + (cleanUrl.includes('?') ? '&' : '?') + 'action=ping&t=' + Date.now();

  try {
    const res = await fetch(pingUrl, { mode: 'cors' });
    const text = await res.text();
    let data: any = {};
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }

    if (res.ok || data.success) {
      return {
        online: true,
        message: 'Google Sheets Secondary Backup is connected and responding normally.',
        details: data,
      };
    } else {
      return {
        online: false,
        message: data.error || `Google Sheets responded with error code: ${res.status}`,
      };
    }
  } catch (err: any) {
    // If GET was blocked by redirect/CORS, try a POST ping
    const postRes = await sendToGoogleAppsScript({ action: 'ping' });
    if (postRes.success) {
      return { online: true, message: 'Google Sheets Secondary Backup connected via POST handshake.' };
    }
    return { online: false, message: `Could not reach Google Sheets: ${err?.message || 'Check Web App permissions (Who has access: Anyone)'}` };
  }
}

/**
 * Sync entire dataset (Posts, Users, Scheduled) to Google Sheets
 */
export async function syncAllToGoogleSheets(
  posts: Post[],
  users: User[],
  scheduledPosts: ScheduledPost[] = [],
  messages: DirectMessage[] = [],
  conversations: Conversation[] = []
): Promise<{ success: boolean; message: string; count?: number }> {
  // Always update local secondary cache immediately
  saveCachedSecondaryPosts(posts);
  saveCachedSecondaryUsers(users);
  if (messages.length > 0) saveCachedSecondaryMessages(messages);
  if (conversations.length > 0) saveCachedSecondaryConversations(conversations);

  const config = getSheetsConfig();
  if (!config.webAppUrl) {
    saveSheetsConfig({
      lastBackupTime: new Date().toISOString(),
      syncedPostsCount: posts.length,
      syncedUsersCount: users.length,
    });
    return {
      success: true,
      message: 'Local secondary backup stored. Set Google Sheets Web App URL to sync into cloud spreadsheets.',
      count: posts.length,
    };
  }

  const res = await sendToGoogleAppsScript({
    action: 'backup_all',
    posts,
    users,
    scheduledPosts,
    messages,
    conversations,
    timestamp: new Date().toISOString(),
  });

  if (res.success) {
    saveSheetsConfig({
      lastBackupTime: new Date().toISOString(),
      syncedPostsCount: posts.length,
      syncedUsersCount: users.length,
    });
    return {
      success: true,
      message: `Synchronized ${posts.length} posts, ${users.length} users, ${messages.length} messages, and ${conversations.length} chats to Google Sheets.`,
      count: posts.length,
    };
  } else {
    return {
      success: false,
      message: res.error || 'Failed to sync to Google Sheets.',
    };
  }
}

/**
 * Sync an individual new post to Google Sheets secondary backup
 */
export async function syncSinglePostToSecondaryBackup(post: Post): Promise<void> {
  // Update local secondary cache
  const cached = getCachedSecondaryPosts();
  const existingIdx = cached.findIndex((p) => p.id === post.id);
  if (existingIdx !== -1) {
    cached[existingIdx] = post;
  } else {
    cached.unshift(post);
  }
  saveCachedSecondaryPosts(cached);

  const config = getSheetsConfig();
  if (!config.autoSyncEnabled || !config.webAppUrl) return;

  // Asynchronously dispatch to Google Sheets in background
  sendToGoogleAppsScript({
    action: 'backup_post',
    post,
  }).catch((err) => console.warn('Google Sheets post sync warning:', err));
}

/**
 * Sync an individual user update to Google Sheets secondary backup
 */
export async function syncSingleUserToSecondaryBackup(user: User): Promise<void> {
  const cached = getCachedSecondaryUsers();
  const existingIdx = cached.findIndex((u) => u.id === user.id);
  if (existingIdx !== -1) {
    cached[existingIdx] = user;
  } else {
    cached.unshift(user);
  }
  saveCachedSecondaryUsers(cached);

  const config = getSheetsConfig();
  if (!config.autoSyncEnabled || !config.webAppUrl) return;

  sendToGoogleAppsScript({
    action: 'backup_user',
    user,
  }).catch((err) => console.warn('Google Sheets user sync warning:', err));
}

/**
 * Sync an individual direct message & conversation to Google Sheets secondary backup
 */
export async function syncSingleMessageToSecondaryBackup(
  message: DirectMessage,
  conversation?: Conversation
): Promise<void> {
  const cachedMsgs = getCachedSecondaryMessages();
  const existingMsgIdx = cachedMsgs.findIndex((m) => m.id === message.id);
  if (existingMsgIdx !== -1) {
    cachedMsgs[existingMsgIdx] = message;
  } else {
    cachedMsgs.push(message);
  }
  saveCachedSecondaryMessages(cachedMsgs);

  if (conversation) {
    const cachedConvs = getCachedSecondaryConversations();
    const existingConvIdx = cachedConvs.findIndex((c) => c.id === conversation.id);
    if (existingConvIdx !== -1) {
      cachedConvs[existingConvIdx] = conversation;
    } else {
      cachedConvs.unshift(conversation);
    }
    saveCachedSecondaryConversations(cachedConvs);
  }

  const config = getSheetsConfig();
  if (!config.autoSyncEnabled || !config.webAppUrl) return;

  sendToGoogleAppsScript({
    action: 'backup_message',
    message,
    conversation,
  }).catch((err) => console.warn('Google Sheets message sync warning:', err));
}

export async function syncSingleConversationToSecondaryBackup(conversation: Conversation): Promise<void> {
  const cachedConvs = getCachedSecondaryConversations();
  const existingIdx = cachedConvs.findIndex((c) => c.id === conversation.id);
  if (existingIdx !== -1) {
    cachedConvs[existingIdx] = conversation;
  } else {
    cachedConvs.unshift(conversation);
  }
  saveCachedSecondaryConversations(cachedConvs);

  const config = getSheetsConfig();
  if (!config.autoSyncEnabled || !config.webAppUrl) return;

  sendToGoogleAppsScript({
    action: 'backup_conversation',
    conversation,
  }).catch((err) => console.warn('Google Sheets conversation sync warning:', err));
}

/**
 * Fetch all backed-up records from Google Sheets Web App
 */
export async function fetchBackupFromGoogleSheets(): Promise<{
  success: boolean;
  posts: Post[];
  users: User[];
  scheduledPosts: ScheduledPost[];
  messages: DirectMessage[];
  conversations: Conversation[];
  message: string;
}> {
  const config = getSheetsConfig();
  if (!config.webAppUrl || !config.webAppUrl.trim()) {
    // Return from local secondary cache
    const cachedPosts = getCachedSecondaryPosts();
    const cachedUsers = getCachedSecondaryUsers();
    const cachedMsgs = getCachedSecondaryMessages();
    const cachedConvs = getCachedSecondaryConversations();
    return {
      success: cachedPosts.length > 0 || cachedUsers.length > 0 || cachedMsgs.length > 0,
      posts: cachedPosts,
      users: cachedUsers,
      scheduledPosts: [],
      messages: cachedMsgs,
      conversations: cachedConvs,
      message: `Retrieved ${cachedPosts.length} posts and ${cachedMsgs.length} messages from local secondary cache.`,
    };
  }

  const cleanUrl = config.webAppUrl.trim();
  const fetchUrl = cleanUrl + (cleanUrl.includes('?') ? '&' : '?') + 'action=get_backup&t=' + Date.now();

  try {
    const res = await fetch(fetchUrl, { mode: 'cors' });
    const json = await res.json();
    if (json.success && (json.posts || json.users || json.messages)) {
      const posts = json.posts || [];
      const users = json.users || [];
      const scheduledPosts = json.scheduledPosts || [];
      const messages = json.messages || [];
      const conversations = json.conversations || [];

      // Update local secondary cache
      if (posts.length > 0) saveCachedSecondaryPosts(posts);
      if (users.length > 0) saveCachedSecondaryUsers(users);
      if (messages.length > 0) saveCachedSecondaryMessages(messages);
      if (conversations.length > 0) saveCachedSecondaryConversations(conversations);

      saveSheetsConfig({
        lastRestoreTime: new Date().toISOString(),
        syncedPostsCount: posts.length,
        syncedUsersCount: users.length,
      });

      return {
        success: true,
        posts,
        users,
        scheduledPosts,
        messages,
        conversations,
        message: `Retrieved ${posts.length} posts, ${users.length} users, and ${messages.length} messages from Google Sheets.`,
      };
    }
  } catch (err) {
    console.warn('GET backup fetch note, trying POST fallback:', err);
  }

  // Fallback via POST
  const postRes = await sendToGoogleAppsScript({ action: 'get_backup' });
  if (postRes.success && postRes.data && (postRes.data.posts || postRes.data.messages)) {
    const posts = postRes.data.posts || [];
    const users = postRes.data.users || [];
    const scheduled = postRes.data.scheduledPosts || [];
    const messages = postRes.data.messages || [];
    const conversations = postRes.data.conversations || [];
    if (posts.length > 0) saveCachedSecondaryPosts(posts);
    if (users.length > 0) saveCachedSecondaryUsers(users);
    if (messages.length > 0) saveCachedSecondaryMessages(messages);
    if (conversations.length > 0) saveCachedSecondaryConversations(conversations);

    return {
      success: true,
      posts,
      users,
      scheduledPosts: scheduled,
      messages,
      conversations,
      message: `Retrieved ${posts.length} posts and ${messages.length} messages from Google Sheets via POST.`,
    };
  }

  // If remote is unreachable, fallback to local secondary backup cache
  const cachedPosts = getCachedSecondaryPosts();
  const cachedUsers = getCachedSecondaryUsers();
  const cachedMsgs = getCachedSecondaryMessages();
  const cachedConvs = getCachedSecondaryConversations();
  return {
    success: cachedPosts.length > 0 || cachedMsgs.length > 0,
    posts: cachedPosts,
    users: cachedUsers,
    scheduledPosts: [],
    messages: cachedMsgs,
    conversations: cachedConvs,
    message:
      cachedPosts.length > 0 || cachedMsgs.length > 0
        ? `Retrieved ${cachedPosts.length} posts and ${cachedMsgs.length} messages from local secondary backup.`
        : 'No secondary backup records found.',
  };
}

// ----------------- AUTOMATIC DATA RECOVERY & MERGING -----------------

/**
 * CORE USER REQUIREMENT:
 * "any data lost in first backend but stay in secondary backend then that data shows form secondary backup"
 *
 * Merges primary posts with secondary backup posts.
 * If any post exists in secondary backup but was lost/missing in primary backend,
 * it is seamlessly merged back into the timeline with restored status!
 */
export function mergePostsWithSecondaryBackup(primaryPosts: Post[]): {
  mergedPosts: Post[];
  restoredCount: number;
  restoredPostIds: string[];
} {
  const config = getSheetsConfig();
  if (!config.failoverEnabled) {
    return { mergedPosts: primaryPosts, restoredCount: 0, restoredPostIds: [] };
  }

  const secondaryPosts = getCachedSecondaryPosts();
  if (!secondaryPosts || secondaryPosts.length === 0) {
    return { mergedPosts: primaryPosts, restoredCount: 0, restoredPostIds: [] };
  }

  const primaryIds = new Set(primaryPosts.map((p) => p.id));
  const restoredPostIds: string[] = [];
  const missingFromPrimary: Post[] = [];

  secondaryPosts.forEach((secPost) => {
    if (!primaryIds.has(secPost.id)) {
      // Data lost in first backend! Recover and mark as restored from secondary backup
      const restoredPost: Post = {
        ...secPost,
        isRestoredFromSecondary: true,
      };
      missingFromPrimary.push(restoredPost);
      restoredPostIds.push(secPost.id);
    }
  });

  if (missingFromPrimary.length === 0) {
    return { mergedPosts: primaryPosts, restoredCount: 0, restoredPostIds: [] };
  }

  // Combine and sort by createdAt descending
  const combined = [...primaryPosts, ...missingFromPrimary].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return {
    mergedPosts: combined,
    restoredCount: missingFromPrimary.length,
    restoredPostIds,
  };
}

/**
 * Merges primary users with secondary backup users.
 * If any user account was lost in first backend, it is restored from secondary backup.
 */
export function mergeUsersWithSecondaryBackup(primaryUsers: User[]): {
  mergedUsers: User[];
  restoredCount: number;
} {
  const config = getSheetsConfig();
  if (!config.failoverEnabled) {
    return { mergedUsers: primaryUsers, restoredCount: 0 };
  }

  const secondaryUsers = getCachedSecondaryUsers();
  if (!secondaryUsers || secondaryUsers.length === 0) {
    return { mergedUsers: primaryUsers, restoredCount: 0 };
  }

  const primaryIds = new Set(primaryUsers.map((u) => u.id));
  const missingUsers: User[] = [];

  secondaryUsers.forEach((secUser) => {
    if (!primaryIds.has(secUser.id)) {
      missingUsers.push(secUser);
    }
  });

  return {
    mergedUsers: [...primaryUsers, ...missingUsers],
    restoredCount: missingUsers.length,
  };
}

export function mergeMessagesWithSecondaryBackup(primaryMessages: DirectMessage[]): {
  mergedMessages: DirectMessage[];
  restoredCount: number;
} {
  const config = getSheetsConfig();
  if (!config.failoverEnabled) {
    return { mergedMessages: primaryMessages, restoredCount: 0 };
  }

  const secondaryMessages = getCachedSecondaryMessages();
  if (!secondaryMessages || secondaryMessages.length === 0) {
    return { mergedMessages: primaryMessages, restoredCount: 0 };
  }

  const primaryIds = new Set(primaryMessages.map((m) => m.id));
  const missingMessages = secondaryMessages.filter((m) => !primaryIds.has(m.id));
  if (missingMessages.length === 0) {
    return { mergedMessages: primaryMessages, restoredCount: 0 };
  }

  const combined = [...primaryMessages, ...missingMessages].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  return {
    mergedMessages: combined,
    restoredCount: missingMessages.length,
  };
}

export function mergeConversationsWithSecondaryBackup(primaryConversations: Conversation[]): {
  mergedConversations: Conversation[];
  restoredCount: number;
} {
  const config = getSheetsConfig();
  if (!config.failoverEnabled) {
    return { mergedConversations: primaryConversations, restoredCount: 0 };
  }

  const secondaryConvs = getCachedSecondaryConversations();
  if (!secondaryConvs || secondaryConvs.length === 0) {
    return { mergedConversations: primaryConversations, restoredCount: 0 };
  }

  const primaryIds = new Set(primaryConversations.map((c) => c.id));
  const missingConvs = secondaryConvs.filter((c) => !primaryIds.has(c.id));
  if (missingConvs.length === 0) {
    return { mergedConversations: primaryConversations, restoredCount: 0 };
  }

  const combined = [...primaryConversations, ...missingConvs].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  return {
    mergedConversations: combined,
    restoredCount: missingConvs.length,
  };
}

/**
 * Raw Google Apps Script Code string for display and 1-click copy in Admin Panel
 */
export const GOOGLE_APPS_SCRIPT_CODE = `/**
 * MaskedMuse Google Sheets Secondary Backup & Disaster Recovery Web App
 * Follow instructions at https://sheets.new > Extensions > Apps Script
 */

var POSTS_SHEET = 'Posts';
var USERS_SHEET = 'Users';
var SCHEDULED_SHEET = 'ScheduledPosts';
var MESSAGES_SHEET = 'Messages';
var CONVERSATIONS_SHEET = 'Conversations';
var AUDIT_SHEET = 'AuditLogs';

function doGet(e) {
  try {
    var params = e ? e.parameter : {};
    var action = params && params.action ? params.action : 'ping';

    if (action === 'ping') {
      return jsonResponse({
        success: true,
        status: 'online',
        service: 'MaskedMuse Google Sheets Secondary Backup',
        timestamp: new Date().toISOString()
      });
    }

    if (action === 'get_backup' || action === 'restore') {
      var data = getAllBackupData();
      return jsonResponse({
        success: true,
        posts: data.posts,
        users: data.users,
        scheduledPosts: data.scheduledPosts,
        messages: data.messages,
        conversations: data.conversations,
        timestamp: new Date().toISOString(),
        counts: {
          posts: data.posts.length,
          users: data.users.length,
          messages: data.messages.length,
          conversations: data.conversations.length
        }
      });
    }

    return jsonResponse({ success: false, error: 'Unrecognized action: ' + action });
  } catch (err) {
    return jsonResponse({ success: false, error: err.toString() });
  }
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ success: false, error: 'Empty payload' });
    }

    var payload = JSON.parse(e.postData.contents);
    var action = payload.action || 'backup_all';

    if (action === 'ping') {
      return jsonResponse({ success: true, status: 'online' });
    }

    if (action === 'backup_all') {
      var posts = payload.posts || [];
      var users = payload.users || [];
      var scheduled = payload.scheduledPosts || [];
      var messages = payload.messages || [];
      var conversations = payload.conversations || [];

      if (posts.length > 0) upsertPosts(posts);
      if (users.length > 0) upsertUsers(users);
      if (scheduled.length > 0) upsertScheduled(scheduled);
      if (messages.length > 0) upsertMessages(messages);
      if (conversations.length > 0) upsertConversations(conversations);

      logAudit('Full Backup Sync', posts.length + ' posts, ' + users.length + ' users, ' + messages.length + ' messages');
      return jsonResponse({
        success: true,
        message: 'Synchronized ' + posts.length + ' posts, ' + users.length + ' users, and ' + messages.length + ' messages to Google Sheets',
        synced: { postsCount: posts.length, usersCount: users.length, messagesCount: messages.length }
      });
    }

    if (action === 'backup_post') {
      if (!payload.post) return jsonResponse({ success: false, error: 'No post' });
      upsertPosts([payload.post]);
      return jsonResponse({ success: true, message: 'Post backed up' });
    }

    if (action === 'backup_user') {
      if (!payload.user) return jsonResponse({ success: false, error: 'No user' });
      upsertUsers([payload.user]);
      return jsonResponse({ success: true, message: 'User backed up' });
    }

    if (action === 'backup_message') {
      if (!payload.message) return jsonResponse({ success: false, error: 'No message' });
      upsertMessages([payload.message]);
      if (payload.conversation) upsertConversations([payload.conversation]);
      return jsonResponse({ success: true, message: 'Message backed up' });
    }

    if (action === 'backup_conversation') {
      if (!payload.conversation) return jsonResponse({ success: false, error: 'No conversation' });
      upsertConversations([payload.conversation]);
      return jsonResponse({ success: true, message: 'Conversation backed up' });
    }

    if (action === 'get_backup') {
      var backup = getAllBackupData();
      return jsonResponse({
        success: true,
        posts: backup.posts,
        users: backup.users,
        scheduledPosts: backup.scheduledPosts,
        messages: backup.messages,
        conversations: backup.conversations
      });
    }

    return jsonResponse({ success: false, error: 'Unsupported action' });
  } catch (err) {
    return jsonResponse({ success: false, error: err.toString() });
  }
}

function getOrCreateSheet(sheetName, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#1e293b').setFontColor('#f8fafc');
  }
  return sheet;
}

function upsertPosts(postsList) {
  var headers = [
    'id', 'authorId', 'authorName', 'authorHandle', 'authorAvatar',
    'content', 'mediaUrl', 'createdAt', 'likesCount', 'repostsCount',
    'bookmarksCount', 'commentsCount', 'tags', 'isPinned', 'rawJson'
  ];
  var sheet = getOrCreateSheet(POSTS_SHEET, headers);
  var data = sheet.getDataRange().getValues();
  var existingMap = {};
  for (var r = 1; r < data.length; r++) {
    var id = String(data[r][0]);
    if (id) existingMap[id] = r + 1;
  }

  postsList.forEach(function(post) {
    var rowData = [
      post.id || '', post.authorId || '', post.authorName || '', post.authorHandle || '',
      post.authorAvatar || '', post.content || '', post.mediaUrl || '',
      post.createdAt || new Date().toISOString(), post.likes ? post.likes.length : 0,
      post.reposts ? post.reposts.length : 0, post.bookmarks ? post.bookmarks.length : 0,
      post.commentsCount || 0, post.tags ? post.tags.join(',') : '', post.isPinned ? true : false,
      JSON.stringify(post)
    ];

    var existingRow = existingMap[post.id];
    if (existingRow) {
      sheet.getRange(existingRow, 1, 1, rowData.length).setValues([rowData]);
    } else {
      sheet.appendRow(rowData);
      existingMap[post.id] = sheet.getLastRow();
    }
  });
}

function upsertUsers(usersList) {
  var headers = [
    'id', 'fullName', 'nickName', 'email', 'role',
    'isVerified', 'joinedAt', 'bio', 'avatarUrl', 'bannerUrl',
    'location', 'website', 'followersCount', 'isBanned', 'banReason', 'rawJson'
  ];
  var sheet = getOrCreateSheet(USERS_SHEET, headers);
  var data = sheet.getDataRange().getValues();
  var existingMap = {};
  for (var r = 1; r < data.length; r++) {
    var id = String(data[r][0]);
    if (id) existingMap[id] = r + 1;
  }

  usersList.forEach(function(u) {
    var isBanned = (u.banStatus && u.banStatus.isBanned) ? true : false;
    var banReason = (u.banStatus && u.banStatus.reason) ? u.banStatus.reason : '';

    var rowData = [
      u.id || '', u.fullName || '', u.nickName || '', u.email || '', u.role || 'user',
      u.isVerified ? true : false, u.joinedAt || new Date().toISOString(), u.bio || '',
      u.avatarUrl || '', u.bannerUrl || '', u.location || '', u.website || '',
      u.followersCount || 0, isBanned, banReason, JSON.stringify(u)
    ];

    var existingRow = existingMap[u.id];
    if (existingRow) {
      sheet.getRange(existingRow, 1, 1, rowData.length).setValues([rowData]);
    } else {
      sheet.appendRow(rowData);
      existingMap[u.id] = sheet.getLastRow();
    }
  });
}

function upsertScheduled(scheduledList) {
  var headers = ['id', 'authorId', 'authorName', 'authorHandle', 'content', 'scheduledFor', 'status', 'createdAt', 'rawJson'];
  var sheet = getOrCreateSheet(SCHEDULED_SHEET, headers);
  var data = sheet.getDataRange().getValues();
  var existingMap = {};
  for (var r = 1; r < data.length; r++) {
    var id = String(data[r][0]);
    if (id) existingMap[id] = r + 1;
  }

  scheduledList.forEach(function(item) {
    var rowData = [
      item.id || '', item.authorId || '', item.authorName || '', item.authorHandle || '',
      item.content || '', item.scheduledFor || '', item.status || 'pending', item.createdAt || new Date().toISOString(),
      JSON.stringify(item)
    ];

    var existingRow = existingMap[item.id];
    if (existingRow) {
      sheet.getRange(existingRow, 1, 1, rowData.length).setValues([rowData]);
    } else {
      sheet.appendRow(rowData);
      existingMap[item.id] = sheet.getLastRow();
    }
  });
}

function upsertMessages(messagesList) {
  var headers = ['id', 'conversationId', 'senderId', 'receiverId', 'content', 'mediaUrl', 'createdAt', 'read', 'readAt', 'rawJson'];
  var sheet = getOrCreateSheet(MESSAGES_SHEET, headers);
  var data = sheet.getDataRange().getValues();
  var existingMap = {};
  for (var r = 1; r < data.length; r++) {
    var id = String(data[r][0]);
    if (id) existingMap[id] = r + 1;
  }

  messagesList.forEach(function(msg) {
    var rowData = [
      msg.id || '', msg.conversationId || '', msg.senderId || '', msg.receiverId || '',
      msg.content || '', msg.mediaUrl || '', msg.createdAt || new Date().toISOString(),
      msg.read ? true : false, msg.readAt || '', JSON.stringify(msg)
    ];

    var existingRow = existingMap[msg.id];
    if (existingRow) {
      sheet.getRange(existingRow, 1, 1, rowData.length).setValues([rowData]);
    } else {
      sheet.appendRow(rowData);
      existingMap[msg.id] = sheet.getLastRow();
    }
  });
}

function upsertConversations(conversationsList) {
  var headers = ['id', 'participants', 'updatedAt', 'lastMessageContent', 'lastMessageSenderId', 'rawJson'];
  var sheet = getOrCreateSheet(CONVERSATIONS_SHEET, headers);
  var data = sheet.getDataRange().getValues();
  var existingMap = {};
  for (var r = 1; r < data.length; r++) {
    var id = String(data[r][0]);
    if (id) existingMap[id] = r + 1;
  }

  conversationsList.forEach(function(conv) {
    var rowData = [
      conv.id || '', conv.participants ? conv.participants.join(',') : '',
      conv.updatedAt || new Date().toISOString(),
      conv.lastMessage ? (conv.lastMessage.content || '') : '',
      conv.lastMessage ? (conv.lastMessage.senderId || '') : '',
      JSON.stringify(conv)
    ];

    var existingRow = existingMap[conv.id];
    if (existingRow) {
      sheet.getRange(existingRow, 1, 1, rowData.length).setValues([rowData]);
    } else {
      sheet.appendRow(rowData);
      existingMap[conv.id] = sheet.getLastRow();
    }
  });
}

function getAllBackupData() {
  var posts = readSheetJson(POSTS_SHEET, 14);
  var users = readSheetJson(USERS_SHEET, 15);
  var scheduled = readSheetJson(SCHEDULED_SHEET, 8);
  var messages = readSheetJson(MESSAGES_SHEET, 9);
  var conversations = readSheetJson(CONVERSATIONS_SHEET, 5);
  return { posts: posts, users: users, scheduledPosts: scheduled, messages: messages, conversations: conversations };
}

function readSheetJson(sheetName, rawJsonColIndex) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];
  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];

  var items = [];
  for (var r = 1; r < data.length; r++) {
    var jsonStr = data[r][rawJsonColIndex];
    if (jsonStr) {
      try {
        items.push(JSON.parse(jsonStr));
      } catch (e) {
        items.push({ id: data[r][0], content: data[r][4] || data[r][5] || '' });
      }
    }
  }
  return items;
}

function logAudit(action, details) {
  try {
    var sheet = getOrCreateSheet(AUDIT_SHEET, ['timestamp', 'action', 'details']);
    sheet.appendRow([new Date().toISOString(), action, details]);
  } catch (e) {}
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
`;
