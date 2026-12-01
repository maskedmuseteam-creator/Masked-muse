/**
 * =========================================================================================
 * MASKEDMUSE SECONDARY BACKEND & DISASTER RECOVERY GOOGLE APPS SCRIPT
 * =========================================================================================
 *
 * Instructions:
 * 1. Open Google Sheets (https://sheets.new) or your existing MaskedMuse backup sheet.
 * 2. In the top menu, go to Extensions > Apps Script.
 * 3. Delete any code in the editor, paste this entire Code.gs file, and click Save (disk icon).
 * 4. Click "Deploy" > "New deployment" (or "Manage deployments" > Edit > New version).
 * 5. Set:
 *    - Select type: "Web app"
 *    - Description: "MaskedMuse Secondary Backup v2 (with Messages)"
 *    - Execute as: "Me" (your Google account)
 *    - Who has access: "Anyone" (crucial so the app can sync and restore records)
 * 6. Click "Deploy", authorize permissions if prompted, and copy the "Web app URL".
 * 7. Paste the Web app URL into the MaskedMuse Admin Panel > Google Sheets Backup tab.
 * =========================================================================================
 */

var POSTS_SHEET = 'Posts';
var USERS_SHEET = 'Users';
var SCHEDULED_SHEET = 'ScheduledPosts';
var MESSAGES_SHEET = 'Messages';
var CONVERSATIONS_SHEET = 'Conversations';
var AUDIT_SHEET = 'AuditLogs';

/**
 * Handle incoming GET requests (Health check and Backup retrieval)
 */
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
          scheduledPosts: data.scheduledPosts.length,
          messages: data.messages.length,
          conversations: data.conversations.length
        }
      });
    }

    return jsonResponse({
      success: false,
      error: 'Unrecognized GET action: ' + action
    });
  } catch (err) {
    return jsonResponse({
      success: false,
      error: err.toString()
    });
  }
}

/**
 * Handle incoming POST requests (Data Sync and Backup writes)
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ success: false, error: 'Empty POST payload received' });
    }

    var payload = JSON.parse(e.postData.contents);
    var action = payload.action || 'backup_all';

    if (action === 'ping') {
      return jsonResponse({
        success: true,
        status: 'online',
        timestamp: new Date().toISOString()
      });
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

      logAudit(
        'Full Backup Sync',
        posts.length + ' posts, ' + users.length + ' users, ' + messages.length + ' messages, ' + conversations.length + ' conversations'
      );

      return jsonResponse({
        success: true,
        message: 'Secondary backup synchronized successfully',
        timestamp: new Date().toISOString(),
        synced: {
          postsCount: posts.length,
          usersCount: users.length,
          scheduledCount: scheduled.length,
          messagesCount: messages.length,
          conversationsCount: conversations.length
        }
      });
    }

    if (action === 'backup_post') {
      if (!payload.post) return jsonResponse({ success: false, error: 'No post payload provided' });
      upsertPosts([payload.post]);
      logAudit('Single Post Backup', 'Post ID: ' + payload.post.id);
      return jsonResponse({ success: true, message: 'Post backed up to Google Sheets' });
    }

    if (action === 'backup_user') {
      if (!payload.user) return jsonResponse({ success: false, error: 'No user payload provided' });
      upsertUsers([payload.user]);
      logAudit('Single User Backup', 'User ID: ' + payload.user.id);
      return jsonResponse({ success: true, message: 'User backed up to Google Sheets' });
    }

    if (action === 'backup_message') {
      if (!payload.message) return jsonResponse({ success: false, error: 'No message payload provided' });
      upsertMessages([payload.message]);
      if (payload.conversation) {
        upsertConversations([payload.conversation]);
      }
      logAudit('Single Message Backup', 'Msg ID: ' + payload.message.id);
      return jsonResponse({ success: true, message: 'Message backed up to Google Sheets' });
    }

    if (action === 'backup_conversation') {
      if (!payload.conversation) return jsonResponse({ success: false, error: 'No conversation payload provided' });
      upsertConversations([payload.conversation]);
      return jsonResponse({ success: true, message: 'Conversation backed up to Google Sheets' });
    }

    if (action === 'get_backup') {
      var backup = getAllBackupData();
      return jsonResponse({
        success: true,
        posts: backup.posts,
        users: backup.users,
        scheduledPosts: backup.scheduledPosts,
        messages: backup.messages,
        conversations: backup.conversations,
        timestamp: new Date().toISOString()
      });
    }

    return jsonResponse({ success: false, error: 'Unsupported action: ' + action });
  } catch (err) {
    logAudit('Error', err.toString());
    return jsonResponse({ success: false, error: err.toString() });
  }
}

/**
 * Helper to ensure a sheet exists with styled header columns
 */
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

/**
 * Upsert Posts into the Posts sheet
 */
function upsertPosts(postsList) {
  var headers = [
    'id', 'authorId', 'authorName', 'authorHandle', 'authorAvatar',
    'content', 'mediaUrl', 'createdAt', 'likesCount', 'repostsCount',
    'bookmarksCount', 'commentsCount', 'tags', 'isPinned', 'rawJson'
  ];
  var sheet = getOrCreateSheet(POSTS_SHEET, headers);
  var data = sheet.getDataRange().getValues();
  var idCol = 0;

  var existingMap = {};
  for (var r = 1; r < data.length; r++) {
    var id = String(data[r][idCol]);
    if (id) existingMap[id] = r + 1;
  }

  postsList.forEach(function(post) {
    var rowData = [
      post.id || '',
      post.authorId || '',
      post.authorName || '',
      post.authorHandle || '',
      post.authorAvatar || '',
      post.content || '',
      post.mediaUrl || '',
      post.createdAt || new Date().toISOString(),
      post.likes ? post.likes.length : 0,
      post.reposts ? post.reposts.length : 0,
      post.bookmarks ? post.bookmarks.length : 0,
      post.commentsCount || 0,
      post.tags ? post.tags.join(',') : '',
      post.isPinned ? true : false,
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

/**
 * Upsert Users into the Users sheet
 */
function upsertUsers(usersList) {
  var headers = [
    'id', 'fullName', 'nickName', 'email', 'role',
    'isVerified', 'joinedAt', 'bio', 'avatarUrl', 'bannerUrl',
    'location', 'website', 'followersCount', 'isBanned', 'banReason', 'rawJson'
  ];
  var sheet = getOrCreateSheet(USERS_SHEET, headers);
  var data = sheet.getDataRange().getValues();
  var idCol = 0;

  var existingMap = {};
  for (var r = 1; r < data.length; r++) {
    var id = String(data[r][idCol]);
    if (id) existingMap[id] = r + 1;
  }

  usersList.forEach(function(u) {
    var isBanned = (u.banStatus && u.banStatus.isBanned) ? true : false;
    var banReason = (u.banStatus && u.banStatus.reason) ? u.banStatus.reason : '';

    var rowData = [
      u.id || '',
      u.fullName || '',
      u.nickName || '',
      u.email || '',
      u.role || 'user',
      u.isVerified ? true : false,
      u.joinedAt || new Date().toISOString(),
      u.bio || '',
      u.avatarUrl || '',
      u.bannerUrl || '',
      u.location || '',
      u.website || '',
      u.followersCount || 0,
      isBanned,
      banReason,
      JSON.stringify(u)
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

/**
 * Upsert Scheduled Posts
 */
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
      item.id || '',
      item.authorId || '',
      item.authorName || '',
      item.authorHandle || '',
      item.content || '',
      item.scheduledFor || '',
      item.status || 'pending',
      item.createdAt || new Date().toISOString(),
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

/**
 * Upsert Direct Messages into the Messages sheet
 */
function upsertMessages(messagesList) {
  var headers = [
    'id', 'conversationId', 'senderId', 'receiverId', 'content',
    'mediaUrl', 'createdAt', 'read', 'readAt', 'rawJson'
  ];
  var sheet = getOrCreateSheet(MESSAGES_SHEET, headers);
  var data = sheet.getDataRange().getValues();
  var existingMap = {};
  for (var r = 1; r < data.length; r++) {
    var id = String(data[r][0]);
    if (id) existingMap[id] = r + 1;
  }

  messagesList.forEach(function(msg) {
    var rowData = [
      msg.id || '',
      msg.conversationId || '',
      msg.senderId || '',
      msg.receiverId || '',
      msg.content || '',
      msg.mediaUrl || '',
      msg.createdAt || new Date().toISOString(),
      msg.read ? true : false,
      msg.readAt || '',
      JSON.stringify(msg)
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

/**
 * Upsert Conversations into the Conversations sheet
 */
function upsertConversations(conversationsList) {
  var headers = [
    'id', 'participants', 'updatedAt', 'lastMessageContent', 'lastMessageSenderId', 'rawJson'
  ];
  var sheet = getOrCreateSheet(CONVERSATIONS_SHEET, headers);
  var data = sheet.getDataRange().getValues();
  var existingMap = {};
  for (var r = 1; r < data.length; r++) {
    var id = String(data[r][0]);
    if (id) existingMap[id] = r + 1;
  }

  conversationsList.forEach(function(conv) {
    var rowData = [
      conv.id || '',
      conv.participants ? conv.participants.join(',') : '',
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

/**
 * Read all backed up records from Google Sheets
 */
function getAllBackupData() {
  var posts = readSheetJson(POSTS_SHEET, 14);
  var users = readSheetJson(USERS_SHEET, 15);
  var scheduledPosts = readSheetJson(SCHEDULED_SHEET, 8);
  var messages = readSheetJson(MESSAGES_SHEET, 9);
  var conversations = readSheetJson(CONVERSATIONS_SHEET, 5);

  return {
    posts: posts,
    users: users,
    scheduledPosts: scheduledPosts,
    messages: messages,
    conversations: conversations
  };
}

function readSheetJson(sheetName, rawJsonColIndex) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];

  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];

  var items = [];
  for (var r = 1; r < data.length; r++) {
    var row = data[r];
    var jsonStr = row[rawJsonColIndex];
    if (jsonStr) {
      try {
        items.push(JSON.parse(jsonStr));
      } catch (err) {
        items.push({ id: row[0], content: row[4] || row[5] || '' });
      }
    }
  }
  return items;
}

/**
 * Audit log helper
 */
function logAudit(action, details) {
  try {
    var sheet = getOrCreateSheet(AUDIT_SHEET, ['timestamp', 'action', 'details']);
    sheet.appendRow([new Date().toISOString(), action, details]);
  } catch (e) {}
}

/**
 * Clean JSON Output
 */
function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
