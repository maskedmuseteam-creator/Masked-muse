import React, { useState, useEffect } from 'react';
import {
  Shield,
  Users,
  MessageSquare,
  Lock,
  UserX,
  CheckCircle,
  Clock,
  Pin,
  Trash2,
  Search,
  ExternalLink,
  Mail,
  Send,
  LogOut,
  RefreshCw,
  Sliders,
  AlertTriangle,
  CalendarClock,
  Flag,
  ShieldAlert,
  CheckCircle2,
  Image as ImageIcon,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Copy,
  Check,
  HardDrive,
  UploadCloud,
  DownloadCloud,
  UserCog,
  Edit3,
  BadgeCheck,
  Activity,
  MapPin,
  Globe,
  X,
} from 'lucide-react';
import { User, Post, BanDurationUnit, EmailJsSettings, ScheduledPost, GoogleSheetsBackupConfig } from '../types';
import {
  getAllUsers,
  getAllPosts,
  getAllMessages,
  getAllConversations,
  getAllComments,
  getUserActivationLogs,
  adminBanUser,
  adminUnbanUser,
  adminUpdateUserInfo,
  adminMarkUserToChange,
  adminDeletePost,
  adminTogglePinPost,
  createPost,
  inspectBanStatus,
  ADMIN_CREDENTIALS,
  setAdminSession,
  isAdminAuthenticated,
  getAllScheduledPosts,
  deleteScheduledPost,
  publishScheduledPostNow,
  getReportedPosts,
  adminSetReportStatus,
  getOrCreateMaskedMuseTeamUser,
  MASKED_MUSE_TEAM_USER,
} from '../services/storage';
import { getEmailJsConfig, saveEmailJsConfig, sendTestEmail, LOCKED_EMAILJS_CONFIG } from '../services/emailService';
import {
  getSheetsConfig,
  saveSheetsConfig,
  syncAllToGoogleSheets,
  fetchBackupFromGoogleSheets,
  pingGoogleSheetsBackup,
  GOOGLE_APPS_SCRIPT_CODE,
} from '../services/googleSheetsBackup';

interface AdminPanelProps {
  onExitAdmin: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ onExitAdmin }) => {
  // Authentication state
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => isAdminAuthenticated());
  const [adminIdInput, setAdminIdInput] = useState('');
  const [adminPassInput, setAdminPassInput] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  // Admin tabs
  const [activeTab, setActiveTab] = useState<'users' | 'posts' | 'reported' | 'scheduled' | 'emailjs' | 'broadcast' | 'sheets_backup'>('users');

  // Data states
  const [users, setUsers] = useState<User[]>(() => getAllUsers());
  const [posts, setPosts] = useState<Post[]>(() => getAllPosts());
  const [scheduledPosts, setScheduledPosts] = useState<ScheduledPost[]>(() => getAllScheduledPosts());
  const [reportedPosts, setReportedPosts] = useState<Post[]>(() => getReportedPosts());
  const [moderationToast, setModerationToast] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [postSearch, setPostSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'banned'>('all');

  // Ban Modal state
  const [targetUser, setTargetUser] = useState<User | null>(null);
  const [banType, setBanType] = useState<'temporary' | 'permanent'>('temporary');
  const [banUnit, setBanUnit] = useState<BanDurationUnit>('days');
  const [selectedDays, setSelectedDays] = useState<number>(7);
  const [selectedMonths, setSelectedMonths] = useState<number>(2);
  const [selectedYears, setSelectedYears] = useState<number>(1);
  const [banReason, setBanReason] = useState<string>('');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // User Inspector / Editor / Mark-to-Change Admin Warning Modal state
  const [inspectedUser, setInspectedUser] = useState<User | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'overview' | 'edit' | 'mark'>('overview');
  const [showUserPassword, setShowUserPassword] = useState(false);
  const [editUserForm, setEditUserForm] = useState({
    fullName: '',
    nickName: '',
    email: '',
    password: '',
    role: 'user' as 'user' | 'moderator' | 'admin',
    isVerified: false,
    followersCount: 0,
    location: '',
    website: '',
    bio: '',
    avatarUrl: '',
    bannerUrl: '',
  });
  const [attachAdminWarningOnEdit, setAttachAdminWarningOnEdit] = useState(false);
  const [editWarningNote, setEditWarningNote] = useState('');
  const [markFields, setMarkFields] = useState<string[]>(['Username (@handle)', 'Display Name']);
  const [markWarningMsg, setMarkWarningMsg] = useState('');
  const [markIssueStrike, setMarkIssueStrike] = useState(true);
  const [inspectorFeedback, setInspectorFeedback] = useState<{ success: boolean; message: string } | null>(null);

  // EmailJS Settings state (Locked & protected)
  const [emailConfig] = useState<EmailJsSettings>(() => getEmailJsConfig());
  const [testEmailAddress, setTestEmailAddress] = useState('maskedmuseteam@gmail.com');
  const [testEmailSending, setTestEmailSending] = useState(false);
  const [testEmailFeedback, setTestEmailFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [showPrivateKey, setShowPrivateKey] = useState(false);

  const [broadcastText, setBroadcastText] = useState('');
  const [broadcastMediaUrl, setBroadcastMediaUrl] = useState('');
  const [broadcastSuccess, setBroadcastSuccess] = useState<string | null>(null);

  // Google Sheets Secondary Backup State
  const [sheetsConfig, setSheetsConfig] = useState<GoogleSheetsBackupConfig>(() => getSheetsConfig());
  const [webAppUrlInput, setWebAppUrlInput] = useState<string>(() => getSheetsConfig().webAppUrl);
  const [pingLoading, setPingLoading] = useState(false);
  const [pingFeedback, setPingFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [restoreLoading, setRestoreLoading] = useState(false);
  const [restoreFeedback, setRestoreFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);

  const handleSaveWebAppUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = saveSheetsConfig({ webAppUrl: webAppUrlInput.trim() });
    setSheetsConfig(updated);
    setPingFeedback({
      success: true,
      message: 'Google Sheets Web App URL saved successfully.',
    });
    setTimeout(() => setPingFeedback(null), 3000);
  };

  const handleToggleAutoSync = () => {
    const updated = saveSheetsConfig({ autoSyncEnabled: !sheetsConfig.autoSyncEnabled });
    setSheetsConfig(updated);
  };

  const handleToggleFailover = () => {
    const updated = saveSheetsConfig({ failoverEnabled: !sheetsConfig.failoverEnabled });
    setSheetsConfig(updated);
  };

  const handlePingSheets = async () => {
    setPingLoading(true);
    setPingFeedback(null);
    try {
      const res = await pingGoogleSheetsBackup();
      setPingFeedback({
        success: res.online,
        message: res.message,
      });
    } catch (err: any) {
      setPingFeedback({
        success: false,
        message: err?.message || 'Error pinging Google Sheets.',
      });
    } finally {
      setPingLoading(false);
    }
  };

  const handleManualSyncToSheets = async () => {
    setSyncLoading(true);
    setSyncFeedback(null);
    try {
      const res = await syncAllToGoogleSheets(
        posts,
        users,
        scheduledPosts,
        getAllMessages(),
        getAllConversations()
      );
      setSyncFeedback(res);
      setSheetsConfig(getSheetsConfig());
    } catch (err: any) {
      setSyncFeedback({
        success: false,
        message: err?.message || 'Failed to sync to Google Sheets.',
      });
    } finally {
      setSyncLoading(false);
    }
  };

  const handleManualRestoreFromSheets = async () => {
    setRestoreLoading(true);
    setRestoreFeedback(null);
    try {
      const res = await fetchBackupFromGoogleSheets();
      if (
        res.success &&
        (res.posts.length > 0 || res.messages.length > 0 || res.conversations.length > 0)
      ) {
        // Merge fetched posts into existing localStorage
        const currentPosts = getAllPosts();
        const currentPostIds = new Set(currentPosts.map((p) => p.id));
        let restoredPosts = 0;
        res.posts.forEach((p) => {
          if (!currentPostIds.has(p.id)) {
            currentPosts.push({ ...p, isRestoredFromSecondary: true });
            restoredPosts++;
          }
        });
        if (restoredPosts > 0) {
          localStorage.setItem('pulsex_posts_v2_firebase', JSON.stringify(currentPosts));
        }

        // Merge fetched conversations into existing localStorage
        const currentConvs = getAllConversations();
        const currentConvIds = new Set(currentConvs.map((c) => c.id));
        let restoredConvs = 0;
        res.conversations.forEach((c) => {
          if (!currentConvIds.has(c.id)) {
            currentConvs.push(c);
            restoredConvs++;
          }
        });
        if (restoredConvs > 0) {
          localStorage.setItem('pulsex_conversations_v2_firebase', JSON.stringify(currentConvs));
        }

        // Merge fetched messages into existing localStorage
        const currentMsgs = getAllMessages();
        const currentMsgIds = new Set(currentMsgs.map((m) => m.id));
        let restoredMsgs = 0;
        res.messages.forEach((m) => {
          if (!currentMsgIds.has(m.id)) {
            currentMsgs.push(m);
            restoredMsgs++;
          }
        });
        if (restoredMsgs > 0) {
          localStorage.setItem('pulsex_messages_v2_firebase', JSON.stringify(currentMsgs));
        }

        if (restoredPosts > 0 || restoredConvs > 0 || restoredMsgs > 0) {
          refreshData();
        }
        setRestoreFeedback({
          success: true,
          message: `Restore complete! Reinstated ${restoredPosts} post(s), ${restoredMsgs} message(s), and ${restoredConvs} chat(s). Backup total: ${res.posts.length} posts, ${res.messages.length} messages.`,
        });
      } else {
        setRestoreFeedback({
          success: false,
          message: res.message || 'No records returned from Google Sheets backup.',
        });
      }
      setSheetsConfig(getSheetsConfig());
    } catch (err: any) {
      setRestoreFeedback({
        success: false,
        message: err?.message || 'Failed to restore from Google Sheets.',
      });
    } finally {
      setRestoreLoading(false);
    }
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_CODE);
    setCodeCopied(true);
    setTimeout(() => setCodeCopied(false), 3000);
  };

  // User Inspector / Editor / Mark-to-Change Handlers
  const handleOpenUserInspector = (user: User, initialTab: 'overview' | 'edit' | 'mark' = 'overview') => {
    setInspectedUser(user);
    setInspectorTab(initialTab);
    setShowUserPassword(false);
    setInspectorFeedback(null);
    setEditUserForm({
      fullName: user.fullName || '',
      nickName: user.nickName || '',
      email: user.email || '',
      password: user.password || '',
      role: user.role || 'user',
      isVerified: Boolean(user.isVerified),
      followersCount: user.followersCount || 0,
      location: user.location || '',
      website: user.website || '',
      bio: user.bio || '',
      avatarUrl: user.avatarUrl || '',
      bannerUrl: user.bannerUrl || '',
    });
    setAttachAdminWarningOnEdit(false);
    setEditWarningNote('');
    setMarkFields(
      user.adminChangeMark?.fieldsToChange?.length
        ? user.adminChangeMark.fieldsToChange
        : ['Username (@handle)', 'Profile Photo (Avatar)']
    );
    setMarkWarningMsg(
      user.adminChangeMark?.warningMessage ||
        'An administrator has reviewed your account. Please update the marked profile details to comply with MaskedMuse community guidelines.'
    );
    setMarkIssueStrike(true);
  };

  const handleSaveUserChanges = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedUser) return;
    if (attachAdminWarningOnEdit && !editWarningNote.trim()) {
      setInspectorFeedback({
        success: false,
        message: 'Please provide an Admin Warning note/reason when warning checkbox is enabled.',
      });
      return;
    }

    const res = adminUpdateUserInfo(
      inspectedUser.id,
      editUserForm,
      attachAdminWarningOnEdit ? editWarningNote : undefined
    );
    setInspectorFeedback({ success: res.success, message: res.message });
    if (res.success && res.user) {
      setInspectedUser(res.user);
      refreshData();
    }
  };

  const handleToggleMarkField = (fieldLabel: string) => {
    setMarkFields((prev) =>
      prev.includes(fieldLabel) ? prev.filter((f) => f !== fieldLabel) : [...prev, fieldLabel]
    );
  };

  const handleSubmitMarkToChange = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedUser) return;
    if (markFields.length === 0) {
      setInspectorFeedback({
        success: false,
        message: 'Select at least one field/item to mark for change.',
      });
      return;
    }
    if (!markWarningMsg.trim()) {
      setInspectorFeedback({
        success: false,
        message: 'Please enter an Admin Warning message explaining what needs to be changed.',
      });
      return;
    }

    const res = adminMarkUserToChange(inspectedUser.id, {
      isMarked: true,
      fieldsToChange: markFields,
      warningMessage: markWarningMsg,
      issueOfficialWarning: markIssueStrike,
    });
    setInspectorFeedback({ success: res.success, message: res.message });
    if (res.success && res.user) {
      setInspectedUser(res.user);
      refreshData();
    }
  };

  const handleClearMarkToChange = () => {
    if (!inspectedUser) return;
    const res = adminMarkUserToChange(inspectedUser.id, {
      isMarked: false,
      fieldsToChange: [],
      warningMessage: '',
    });
    setInspectorFeedback({ success: res.success, message: res.message });
    if (res.success && res.user) {
      setInspectedUser(res.user);
      refreshData();
    }
  };

  // Keyboard shortcut Ctrl+Shift+M, Cmd+Shift+M, Ctrl+M, Alt+M to toggle/exit Admin Panel
  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent) => {
      const key = (e.key || '').toLowerCase();
      const code = e.code || '';
      const isM = key === 'm' || code === 'KeyM' || e.keyCode === 77;
      const isA = key === 'a' || code === 'KeyA' || e.keyCode === 65;
      const hasCtrl = e.ctrlKey || e.metaKey;
      const hasShift = e.shiftKey;
      const hasAlt = e.altKey;

      if (
        (hasCtrl && hasShift && isM) ||
        (hasCtrl && hasAlt && isM) ||
        (hasAlt && hasShift && isM) ||
        (hasCtrl && isM) ||
        (hasAlt && isM) ||
        (hasCtrl && hasShift && isA) ||
        (hasAlt && isA)
      ) {
        e.preventDefault();
        onExitAdmin();
      }
    };
    window.addEventListener('keydown', handleShortcut, true);
    document.addEventListener('keydown', handleShortcut, true);
    return () => {
      window.removeEventListener('keydown', handleShortcut, true);
      document.removeEventListener('keydown', handleShortcut, true);
    };
  }, [onExitAdmin]);

  const refreshData = () => {
    setUsers(getAllUsers());
    setPosts(getAllPosts());
    setScheduledPosts(getAllScheduledPosts());
    setReportedPosts(getReportedPosts());
  };

  const handleReportAction = (postId: string, action: 'all_clear' | 'pending' | 'delete_post') => {
    const res = adminSetReportStatus(postId, action);
    refreshData();
    setModerationToast(res.message);
    setTimeout(() => setModerationToast(null), 4000);
  };

  // Handle Admin Login
  const handleAdminLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);

    if (
      adminIdInput.trim() === ADMIN_CREDENTIALS.id &&
      adminPassInput === ADMIN_CREDENTIALS.pass
    ) {
      setAdminSession(true);
      setIsAuthenticated(true);
      refreshData();
    } else {
      setLoginError('Invalid Administrator ID or Password. Access denied.');
    }
  };

  const handleAdminLogout = () => {
    setAdminSession(false);
    setIsAuthenticated(false);
  };

  // Open Ban Modal for a user
  const handleOpenBanModal = (user: User) => {
    setTargetUser(user);
    setBanType('temporary');
    setBanUnit('days');
    setSelectedDays(7);
    setSelectedMonths(2);
    setSelectedYears(1);
    setBanReason('');
    setActionFeedback(null);
  };

  // Execute Ban
  const handleConfirmBan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUser) return;

    if (!banReason.trim()) {
      setActionFeedback('Please provide a mandatory reason for the ban.');
      return;
    }

    let durationConfig = undefined;
    if (banType === 'temporary') {
      let value = selectedDays;
      if (banUnit === 'months') value = selectedMonths;
      if (banUnit === 'years') value = selectedYears;
      durationConfig = { unit: banUnit, value };
    }

    const res = adminBanUser(targetUser.id, banType, banReason, durationConfig);
    refreshData();
    setActionFeedback(res.message);
    setTimeout(() => {
      setTargetUser(null);
      setActionFeedback(null);
    }, 1500);
  };

  // Execute Unban
  const handleUnbanUser = (userId: string) => {
    const res = adminUnbanUser(userId);
    refreshData();
    alert(res.message);
  };

  // Delete Post
  const handleDeletePost = (postId: string) => {
    if (window.confirm('Are you sure you want to delete this post from the platform?')) {
      adminDeletePost(postId);
      refreshData();
    }
  };

  // Pin Post
  const handleTogglePin = (postId: string) => {
    adminTogglePinPost(postId);
    refreshData();
  };

  // Dispatch Live Test Email via EmailJS
  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testEmailAddress.trim()) return;
    setTestEmailSending(true);
    setTestEmailFeedback(null);
    try {
      const res = await sendTestEmail(testEmailAddress.trim());
      setTestEmailFeedback(res);
    } catch (err: any) {
      setTestEmailFeedback({
        success: false,
        message: err?.message || 'Failed to dispatch test email.',
      });
    } finally {
      setTestEmailSending(false);
    }
  };

  // Publish Admin Broadcast as official Masked Muse developer Team
  const handlePublishBroadcast = (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastText.trim()) return;

    // Post under official Masked Muse developer Team profile
    const devTeamUser = getOrCreateMaskedMuseTeamUser();
    const res = createPost(
      devTeamUser,
      broadcastText.trim(),
      broadcastMediaUrl.trim() || undefined,
      ['Announcement', 'MaskedMuse', 'DevTeam']
    );

    if (res.success && res.post) {
      adminTogglePinPost(res.post.id);
      setBroadcastSuccess('Announcement published by Masked Muse developer Team and pinned to feed!');
      setBroadcastText('');
      setBroadcastMediaUrl('');
      refreshData();
      setTimeout(() => setBroadcastSuccess(null), 3500);
    }
  };

  // Filtered users
  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      u.fullName.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.nickName.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase());

    const isBanned = u.banStatus && u.banStatus.isBanned;
    if (statusFilter === 'active') return matchesSearch && !isBanned;
    if (statusFilter === 'banned') return matchesSearch && isBanned;
    return matchesSearch;
  });

  // Filtered posts
  const filteredPosts = posts.filter(
    (p) =>
      p.content.toLowerCase().includes(postSearch.toLowerCase()) ||
      p.authorName.toLowerCase().includes(postSearch.toLowerCase()) ||
      p.authorHandle.toLowerCase().includes(postSearch.toLowerCase())
  );

  const activeBansCount = users.filter((u) => u.banStatus && u.banStatus.isBanned).length;

  // ================= LOGIN SCREEN FOR ADMIN PORTAL =================
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl">
          <div className="flex items-center justify-center w-14 h-14 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-400 mx-auto mb-4">
            <Shield className="w-7 h-7" />
          </div>

          <div className="text-center mb-6">
            <h1 className="text-2xl font-bold text-white tracking-tight">Executive Admin Portal</h1>
            <p className="text-xs text-slate-400 mt-1">
              Restricted access control. Authenticate with designated root credentials.
            </p>
          </div>

          {loginError && (
            <div className="mb-5 p-3.5 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Admin ID
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  placeholder="e.g. Rahin"
                  value={adminIdInput}
                  onChange={(e) => setAdminIdInput(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-red-500 transition-colors font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Admin Password
              </label>
              <div className="relative">
                <input
                  type="password"
                  required
                  placeholder="••••••••••"
                  value={adminPassInput}
                  onChange={(e) => setAdminPassInput(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-red-500 transition-colors font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3.5 px-4 bg-red-600 hover:bg-red-500 text-white font-semibold rounded-xl shadow-lg shadow-red-600/30 transition-all text-sm flex items-center justify-center gap-2 mt-2"
            >
              <Lock className="w-4 h-4" />
              <span>Authenticate as Root Admin</span>
            </button>
          </form>

          <div className="mt-6 pt-6 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
            <span className="font-mono text-[11px] text-slate-400 flex items-center gap-1">
              Toggle: <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-[10px] text-slate-300">Ctrl+Shift+M</kbd>
            </span>
            <button
              onClick={onExitAdmin}
              className="text-blue-400 hover:text-blue-300 flex items-center gap-1 transition-colors"
            >
              <span>Back to Public App</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ================= AUTHENTICATED ADMIN DASHBOARD =================
  return (
    <div className="min-h-screen bg-[#070b14] text-slate-200">
      {/* Top Admin Navigation Header */}
      <header className="sticky top-0 z-40 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80 px-6 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-red-500/20 text-red-400 border border-red-500/30">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-white tracking-tight">MaskedMuse Admin Suite</span>
              <span className="text-[11px] font-mono uppercase bg-red-500/20 text-red-300 px-2 py-0.5 rounded-full border border-red-500/30">
                Root Active
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Logged in as <span className="text-slate-200 font-semibold">Rahin</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={refreshData}
            className="p-2 text-slate-400 hover:text-white bg-slate-900 border border-slate-800 rounded-lg hover:border-slate-700 transition-colors"
            title="Refresh database records"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            onClick={onExitAdmin}
            className="px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-lg transition-colors flex items-center gap-1.5"
            title="Return to public app (Ctrl+Shift+M)"
          >
            <ExternalLink className="w-3.5 h-3.5 text-blue-400" />
            <span>Public Feed</span>
            <kbd className="hidden md:inline text-[10px] text-slate-500 font-mono">Ctrl+Shift+M</kbd>
          </button>
          <button
            onClick={handleAdminLogout}
            className="px-3.5 py-1.5 text-xs font-medium text-red-300 hover:text-red-200 bg-red-950/40 hover:bg-red-900/40 border border-red-800/40 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {/* KPI Scorecard Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
          <div className="p-4 bg-slate-900/80 border border-slate-800/80 rounded-2xl">
            <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
              <span>Total Users</span>
              <Users className="w-4 h-4 text-blue-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-white tabular-nums">{users.length}</div>
            <span className="text-[11px] text-slate-500">Live community accounts</span>
          </div>

          <div className="p-4 bg-slate-900/80 border border-slate-800/80 rounded-2xl">
            <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
              <span>Feed Posts</span>
              <MessageSquare className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-white tabular-nums">{posts.length}</div>
            <span className="text-[11px] text-slate-500">Public discussions</span>
          </div>

          <div className="p-4 bg-slate-900/80 border border-slate-800/80 rounded-2xl">
            <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
              <span>Direct Messages</span>
              <Send className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-white tabular-nums">{getAllMessages().length}</div>
            <span className="text-[11px] text-slate-500">{getAllConversations().length} active threads</span>
          </div>

          <div className="p-4 bg-slate-900/80 border border-slate-800/80 rounded-2xl">
            <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
              <span>Active Bans</span>
              <UserX className="w-4 h-4 text-red-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-red-400 tabular-nums">{activeBansCount}</div>
            <span className="text-[11px] text-slate-500">Enforced by moderation</span>
          </div>

          <div className="p-4 bg-slate-900/80 border border-slate-800/80 rounded-2xl">
            <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-1">
              <span>OTP Email Service</span>
              <Mail className="w-4 h-4 text-purple-400" />
            </div>
            <div className="text-sm font-bold text-white mt-1">
              {emailConfig.enabled ? 'EmailJS Online' : 'Simulator Active'}
            </div>
            <span className="text-[11px] text-slate-500">100% testable reset</span>
          </div>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-2 p-1.5 bg-slate-950 border border-slate-800/80 rounded-xl mb-6 max-w-fit">
          <button
            onClick={() => setActiveTab('users')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center gap-2 ${
              activeTab === 'users'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>User Directory &amp; Bans</span>
          </button>
          <button
            onClick={() => setActiveTab('posts')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center gap-2 ${
              activeTab === 'posts'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>Post Moderation</span>
          </button>
          <button
            onClick={() => setActiveTab('reported')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center gap-2 ${
              activeTab === 'reported'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 shadow-sm font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            <span>Reported Posts</span>
            {reportedPosts.length > 0 && (
              <span className="px-1.5 py-0.2 bg-amber-500/30 text-amber-300 rounded-full text-[10px] font-mono font-bold">
                {reportedPosts.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('scheduled')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center gap-2 ${
              activeTab === 'scheduled'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <CalendarClock className="w-4 h-4 text-indigo-400" />
            <span>Scheduled Posts</span>
            {scheduledPosts.length > 0 && (
              <span className="px-1.5 py-0.2 bg-indigo-600/30 text-indigo-300 rounded-full text-[10px] font-mono font-bold">
                {scheduledPosts.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('broadcast')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center gap-2 ${
              activeTab === 'broadcast'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Send className="w-4 h-4" />
            <span>Admin Feed Broadcast</span>
          </button>
          <button
            onClick={() => setActiveTab('emailjs')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center gap-2 ${
              activeTab === 'emailjs'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>EmailJS Integration</span>
          </button>
          <button
            onClick={() => setActiveTab('sheets_backup')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center gap-2 ${
              activeTab === 'sheets_backup'
                ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 shadow-sm font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            <span>Google Sheets Backup</span>
          </button>
        </div>

        {/* ================= TAB 1: USERS & BAN SYSTEM ================= */}
        {activeTab === 'users' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  placeholder="Search by full name, @nickname, or email..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">Filter status:</span>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
                >
                  <option value="all">All Accounts ({users.length})</option>
                  <option value="active">Active Only ({users.length - activeBansCount})</option>
                  <option value="banned">Suspended / Banned ({activeBansCount})</option>
                </select>
              </div>
            </div>

            {/* Users Table */}
            <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl overflow-hidden shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/60 text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-800/80">
                    <tr>
                      <th className="px-5 py-3.5">User Identity</th>
                      <th className="px-4 py-3.5">Nickname / Handle</th>
                      <th className="px-4 py-3.5">Email Address</th>
                      <th className="px-4 py-3.5">Joined Date</th>
                      <th className="px-4 py-3.5">Status &amp; Ban Details</th>
                      <th className="px-5 py-3.5 text-right">Moderation Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-normal">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                          No users matched your search criteria.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => {
                        const ban = inspectBanStatus(u);
                        const isProtectedAdmin = u.id === 'usr_rahin_admin';

                        return (
                          <tr key={u.id} className="hover:bg-slate-800/30 transition-colors">
                            {/* User Identity */}
                            <td className="px-5 py-3.5">
                              <div className="flex items-center gap-3">
                                <img
                                  src={u.avatarUrl || '/src/assets/images/avatar_tech_dev_1793017960598.jpg'}
                                  alt={u.fullName}
                                  referrerPolicy="no-referrer"
                                  className="w-8 h-8 rounded-full object-cover border border-slate-700"
                                />
                                <div>
                                  <div className="font-semibold text-white flex items-center gap-1.5">
                                    <span>{u.fullName}</span>
                                    {u.role === 'admin' && (
                                      <span className="text-[10px] bg-red-500/20 text-red-300 px-1.5 py-0.2 rounded font-mono">
                                        ADMIN
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[11px] text-slate-500">ID: {u.id}</span>
                                </div>
                              </div>
                            </td>

                            {/* Nickname */}
                            <td className="px-4 py-3.5">
                              <span className="font-mono text-blue-400 font-medium">{u.nickName}</span>
                            </td>

                            {/* Email */}
                            <td className="px-4 py-3.5 text-slate-300 font-mono text-[11px]">{u.email}</td>

                            {/* Joined */}
                            <td className="px-4 py-3.5 text-slate-400">
                              {new Date(u.joinedAt).toLocaleDateString(undefined, {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                              })}
                            </td>

                            {/* Status */}
                            <td className="px-4 py-3.5">
                              <div className="space-y-1">
                                {ban.isBanned ? (
                                  <div className="space-y-1">
                                    <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-500/20 text-red-300 border border-red-500/30">
                                      <UserX className="w-3 h-3" />
                                      <span>
                                        {ban.type === 'permanent' ? 'Permanent Ban' : 'Temporary Ban'}
                                      </span>
                                    </div>
                                    {ban.remainingText && (
                                      <div className="text-[11px] text-amber-400 flex items-center gap-1">
                                        <Clock className="w-3 h-3" />
                                        <span>Expires: {ban.remainingText}</span>
                                      </div>
                                    )}
                                    <p className="text-[11px] text-slate-400 truncate max-w-xs" title={ban.reason}>
                                      "{ban.reason}"
                                    </p>
                                  </div>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                    <CheckCircle className="w-3 h-3" />
                                    <span>Active &amp; Good Standing</span>
                                  </span>
                                )}
                                {u.adminChangeMark?.isMarked && !u.adminChangeMark.resolved && (
                                  <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30 ml-1">
                                    <AlertTriangle className="w-3 h-3" />
                                    <span>Marked to Change</span>
                                  </div>
                                )}
                                {(u.guidelineWarnings?.length || 0) > 0 && (
                                  <div className="text-[10px] text-amber-400 font-mono">
                                    {u.guidelineWarnings!.length} warning(s) on record
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* Actions */}
                            <td className="px-5 py-3.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-2">
                                <button
                                  onClick={() => handleOpenUserInspector(u, 'overview')}
                                  className="px-3 py-1.5 bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
                                  title="Check all user info, edit details, or mark to change with Admin Warning"
                                >
                                  <UserCog className="w-3.5 h-3.5" />
                                  <span>Check / Edit</span>
                                </button>

                                {isProtectedAdmin ? (
                                  <span className="text-[11px] text-slate-500 italic px-2">Root Account</span>
                                ) : ban.isBanned ? (
                                  <button
                                    onClick={() => handleUnbanUser(u.id)}
                                    className="px-3 py-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 rounded-lg text-xs font-semibold transition-colors"
                                  >
                                    Lift Ban
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => handleOpenBanModal(u)}
                                    className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-semibold shadow-md shadow-red-600/20 transition-colors inline-flex items-center gap-1.5"
                                  >
                                    <UserX className="w-3.5 h-3.5" />
                                    <span>Ban</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 2: POSTS MONITORING ================= */}
        {activeTab === 'posts' && (
          <div className="space-y-4">
            <div className="relative max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                placeholder="Search posts by text, author name, or @handle..."
                value={postSearch}
                onChange={(e) => setPostSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="space-y-3">
              {filteredPosts.length === 0 ? (
                <div className="p-8 text-center bg-slate-900/60 border border-slate-800 rounded-2xl text-slate-500 text-xs">
                  No posts found matching query.
                </div>
              ) : (
                filteredPosts.map((post) => (
                  <div
                    key={post.id}
                    className="p-4 bg-slate-900/80 border border-slate-800/80 rounded-2xl flex flex-col md:flex-row md:items-start justify-between gap-4"
                  >
                    <div className="flex-1 space-y-2">
                      <div className="flex items-center gap-2">
                        <img
                          src={post.authorAvatar || '/src/assets/images/avatar_tech_dev_1793017960598.jpg'}
                          alt={post.authorName}
                          referrerPolicy="no-referrer"
                          className="w-7 h-7 rounded-full object-cover"
                        />
                        <span className="font-semibold text-white text-xs">{post.authorName}</span>
                        <span className="text-blue-400 font-mono text-xs">{post.authorHandle}</span>
                        <span className="text-slate-500 text-xs">·</span>
                        <span className="text-slate-400 text-xs">
                          {new Date(post.createdAt).toLocaleDateString()} {new Date(post.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        {post.isPinned && (
                          <span className="inline-flex items-center gap-1 text-[10px] bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded-full border border-blue-500/30">
                            <Pin className="w-2.5 h-2.5" />
                            <span>Pinned Announcement</span>
                          </span>
                        )}
                      </div>

                      <p className="text-sm text-slate-200 leading-relaxed font-normal">{post.content}</p>

                      {post.mediaUrl && (
                        <div className="max-w-md rounded-xl overflow-hidden border border-slate-800">
                          <img
                            src={post.mediaUrl}
                            alt="Post attachment"
                            referrerPolicy="no-referrer"
                            className="w-full h-44 object-cover"
                          />
                        </div>
                      )}

                      <div className="flex items-center gap-4 text-xs text-slate-400 pt-1">
                        <span>❤️ {post.likes.length} Likes</span>
                        <span>🔄 {post.reposts.length} Reposts</span>
                        <span>💬 {post.commentsCount} Comments</span>
                      </div>
                    </div>

                    <div className="flex items-center md:flex-col gap-2 shrink-0">
                      <button
                        onClick={() => handleTogglePin(post.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors flex items-center gap-1.5 ${
                          post.isPinned
                            ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                            : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                        <span>{post.isPinned ? 'Unpin' : 'Pin to Top'}</span>
                      </button>
                      <button
                        onClick={() => handleDeletePost(post.id)}
                        className="px-3 py-1.5 bg-red-600/20 hover:bg-red-600/30 text-red-300 border border-red-500/30 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Post</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ================= TAB: REPORTED POSTS MODERATION ================= */}
        {activeTab === 'reported' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-900/60 p-4 border border-slate-800 rounded-2xl">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-amber-400" />
                  <span>Reported Posts Moderation Queue</span>
                  <span className="px-2.5 py-0.5 text-xs font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-full">
                    {reportedPosts.length} Pending
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Review user-submitted reports. Take moderation actions: mark All Clear, keep Pending under review, or Delete post with a community guideline warning.
                </p>
              </div>

              <button
                onClick={() => {
                  refreshData();
                  setReportedPosts(getReportedPosts());
                }}
                className="px-3.5 py-2 bg-slate-950 border border-slate-800 hover:border-slate-700 text-xs text-slate-300 rounded-xl flex items-center gap-1.5 transition-colors shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5 text-blue-400" />
                <span>Refresh Queue</span>
              </button>
            </div>

            {moderationToast && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-300 rounded-xl text-xs flex items-center gap-2 shadow-lg">
                <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{moderationToast}</span>
              </div>
            )}

            <div className="space-y-4">
              {reportedPosts.length === 0 ? (
                <div className="p-12 text-center bg-slate-900/40 border border-slate-800 rounded-2xl">
                  <CheckCircle className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
                  <p className="text-base font-bold text-white">No pending reported posts!</p>
                  <p className="text-xs text-slate-400 mt-1">
                    All user flags have been reviewed and resolved by platform safety.
                  </p>
                </div>
              ) : (
                reportedPosts.map((post) => (
                  <div
                    key={post.id}
                    className="p-5 bg-slate-900/90 border border-slate-800 rounded-2xl shadow-xl flex flex-col gap-4"
                  >
                    {/* Report Info Header */}
                    <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Flag className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="font-bold text-amber-300">Report Details:</span>
                        <span className="text-slate-200 font-medium">{post.flagReason || 'Reported for review'}</span>
                      </div>
                      {post.reportedBy && (
                        <span className="text-[11px] text-slate-400 font-mono">
                          Reporter ID: {post.reportedBy}
                        </span>
                      )}
                    </div>

                    {/* Reported Post Preview */}
                    <div className="p-4 bg-slate-950 border border-slate-800/80 rounded-2xl">
                      <div className="flex items-center gap-2 mb-2">
                        <img
                          src={post.authorAvatar || '/src/assets/images/avatar_tech_dev_1793017960598.jpg'}
                          alt={post.authorName}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover border border-slate-700"
                        />
                        <div>
                          <div className="font-bold text-xs text-white flex items-center gap-1.5">
                            <span>{post.authorName}</span>
                            <span className="text-blue-400 font-mono text-[11px]">{post.authorHandle}</span>
                          </div>
                          <time className="text-[10px] text-slate-500">
                            Posted on {new Date(post.createdAt).toLocaleString()}
                          </time>
                        </div>
                      </div>

                      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-wrap font-normal my-2">
                        {post.content}
                      </p>

                      {post.mediaUrl && (
                        <div className="mt-2.5 rounded-xl overflow-hidden border border-slate-800 max-w-md max-h-56 bg-slate-900">
                          <img
                            src={post.mediaUrl}
                            alt="Reported post attachment"
                            referrerPolicy="no-referrer"
                            className="w-full h-56 object-cover"
                          />
                        </div>
                      )}
                    </div>

                    {/* Admin Moderation Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
                      <div className="text-[11px] text-slate-400">
                        Status: <span className="text-amber-400 font-semibold font-mono uppercase">Under Moderation Review</span>
                      </div>

                      <div className="flex items-center gap-2">
                        {/* 1. ALL CLEAR */}
                        <button
                          type="button"
                          onClick={() => handleReportAction(post.id, 'all_clear')}
                          className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-emerald-600/20 transition-all flex items-center gap-1.5"
                          title="Clear report and keep post visible to public"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>All Clear</span>
                        </button>

                        {/* 2. PENDING */}
                        <button
                          type="button"
                          onClick={() => handleReportAction(post.id, 'pending')}
                          className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5"
                          title="Keep under review for further safety investigation"
                        >
                          <Clock className="w-4 h-4 text-amber-400" />
                          <span>Pending</span>
                        </button>

                        {/* 3. DELETE POST */}
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Delete post and issue a guideline warning notice to ${post.authorName}?`)) {
                              handleReportAction(post.id, 'delete_post');
                            }
                          }}
                          className="px-3.5 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-red-600/20 transition-all flex items-center gap-1.5"
                          title="Delete post and issue guideline warning to author profile"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Delete Post</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ================= TAB: SCHEDULED POSTS QUEUE ================= */}
        {activeTab === 'scheduled' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <span>Scheduled Publication Queue</span>
                  <span className="px-2 py-0.5 text-xs font-semibold bg-indigo-600/20 text-indigo-300 border border-indigo-500/30 rounded-full">
                    {scheduledPosts.length} Pending
                  </span>
                </h3>
                <p className="text-xs text-slate-400">
                  Posts drafted across all users scheduled for publication in the Firestore 'scheduled' collection
                </p>
              </div>
              <button
                onClick={refreshData}
                className="px-3 py-1.5 bg-slate-900 border border-slate-800 hover:border-slate-700 text-xs text-slate-300 rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Queue</span>
              </button>
            </div>

            <div className="space-y-3">
              {scheduledPosts.length === 0 ? (
                <div className="p-12 text-center bg-slate-900/40 border border-slate-800 rounded-2xl">
                  <CalendarClock className="w-8 h-8 text-slate-500 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-300">No scheduled posts in queue</p>
                  <p className="text-xs text-slate-500 mt-1">Users have not drafted any future scheduled posts at this time.</p>
                </div>
              ) : (
                scheduledPosts.map((sch) => {
                  const targetDate = new Date(sch.scheduledFor);
                  const isOverdue = targetDate.getTime() <= Date.now();
                  return (
                    <div
                      key={sch.id}
                      className="p-4 bg-slate-900/60 border border-slate-800 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                          <span className="font-semibold text-white text-xs">{sch.authorName}</span>
                          <span className="text-[11px] text-blue-400 font-mono">{sch.authorHandle}</span>
                          <span className="text-[11px] text-slate-600">•</span>
                          <span
                            className={`text-[11px] px-2 py-0.5 rounded-md font-mono ${
                              isOverdue
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                            }`}
                          >
                            {isOverdue ? 'Due Now' : `Scheduled: ${targetDate.toLocaleString()}`}
                          </span>
                        </div>
                        <p className="text-xs text-slate-200 line-clamp-2">{sch.content}</p>
                        {sch.mediaUrl && (
                          <span className="inline-block mt-1 text-[10px] text-cyan-400 bg-cyan-950/60 px-1.5 py-0.5 rounded border border-cyan-800/40">
                            Has Media Attachment
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => {
                            publishScheduledPostNow(sch.id);
                            refreshData();
                          }}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Publish Now</span>
                        </button>
                        <button
                          onClick={() => {
                            deleteScheduledPost(sch.id);
                            refreshData();
                          }}
                          className="px-3 py-1.5 bg-red-600/20 hover:bg-red-600/30 text-red-300 border border-red-500/30 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Cancel Post</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 3: ADMIN BROADCAST ================= */}
        {activeTab === 'broadcast' && (
          <div className="max-w-2xl bg-slate-900/80 border border-slate-800/80 rounded-2xl p-6 shadow-xl space-y-5">
            <div>
              <h3 className="text-base font-bold text-white mb-1">Publish Official Community Broadcast</h3>
              <p className="text-xs text-slate-400">
                Broadcasts an official platform announcement directly into the main community timeline and pins it to the top.
              </p>
            </div>

            {/* Official Broadcasting Identity Card */}
            <div className="p-4 bg-gradient-to-r from-blue-950/40 via-indigo-950/30 to-slate-900/60 border border-blue-500/30 rounded-2xl flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <img
                  src={MASKED_MUSE_TEAM_USER.avatarUrl}
                  alt={MASKED_MUSE_TEAM_USER.fullName}
                  className="w-12 h-12 rounded-2xl object-cover border-2 border-blue-500 shadow-lg shadow-blue-500/20 shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white text-sm truncate">{MASKED_MUSE_TEAM_USER.fullName}</span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded-md bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm shrink-0">
                      <CheckCircle2 className="w-3 h-3 text-blue-200" />
                      <span>Dev Team</span>
                    </span>
                  </div>
                  <div className="text-xs text-blue-400 font-mono">{MASKED_MUSE_TEAM_USER.nickName}</div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                    Broadcast Author: Official Platform Architecture &amp; Core Dev Team
                  </div>
                </div>
              </div>
            </div>

            {broadcastSuccess && (
              <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex items-center gap-2 animate-in fade-in">
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{broadcastSuccess}</span>
              </div>
            )}

            <form onSubmit={handlePublishBroadcast} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Announcement Content
                </label>
                <textarea
                  rows={4}
                  required
                  placeholder="Type your official platform announcement here... (e.g. Core architecture update completed. Security hardening & verified badges activated.)"
                  value={broadcastText}
                  onChange={(e) => setBroadcastText(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
                  <span>Optional Media Banner Attachment (Image URL)</span>
                </label>
                <input
                  type="url"
                  placeholder="https://images.unsplash.com/... (optional announcement poster/banner)"
                  value={broadcastMediaUrl}
                  onChange={(e) => setBroadcastMediaUrl(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                />
              </div>

              <button
                type="submit"
                className="py-2.5 px-5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-semibold rounded-xl shadow-lg shadow-blue-500/20 text-xs flex items-center gap-2 transition-all cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Broadcast as Masked Muse developer Team</span>
              </button>
            </form>
          </div>
        )}

        {/* ================= TAB 4: EMAILJS CONFIGURATION ================= */}
        {activeTab === 'emailjs' && (
          <div className="max-w-2xl bg-slate-900/80 border border-slate-800/80 rounded-2xl p-6 shadow-xl space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-purple-500/20 text-purple-400 rounded-xl">
                  <Mail className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <span>EmailJS Configuration</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                      <Lock className="w-3 h-3 text-emerald-400" />
                      <span>Permanently Locked</span>
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Official EmailJS infrastructure for dispatching live OTP password reset codes.
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 text-xs font-semibold bg-purple-600/20 text-purple-300 border border-purple-500/30 rounded-lg">
                Operational
              </span>
            </div>

            {/* Locked Credentials Overview */}
            <div className="p-4 bg-slate-950/90 border border-slate-800 rounded-2xl space-y-3.5">
              <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-800/60">
                <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  <span>Credential Protection Status</span>
                </span>
                <span className="text-[11px] text-emerald-400 font-mono">Immutable (Read-Only)</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-900/80 border border-slate-800/80 rounded-xl">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold mb-1">Service ID</div>
                  <div className="font-mono text-purple-300 font-semibold">{LOCKED_EMAILJS_CONFIG.serviceId}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Primary Default Email Service</div>
                </div>

                <div className="p-3 bg-slate-900/80 border border-slate-800/80 rounded-xl">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold mb-1">Template ID</div>
                  <div className="font-mono text-purple-300 font-semibold">{LOCKED_EMAILJS_CONFIG.templateId}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">MaskedMuse OTP Reset Template</div>
                </div>

                <div className="p-3 bg-slate-900/80 border border-slate-800/80 rounded-xl">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold mb-1">Public Key (User ID)</div>
                  <div className="font-mono text-purple-300 font-semibold truncate">{LOCKED_EMAILJS_CONFIG.publicKey}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Client Browser Public Key</div>
                </div>

                <div className="p-3 bg-slate-900/80 border border-slate-800/80 rounded-xl">
                  <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400 font-bold mb-1">
                    <span>Private Key (API Token)</span>
                    <button
                      type="button"
                      onClick={() => setShowPrivateKey(!showPrivateKey)}
                      className="text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer lowercase"
                    >
                      {showPrivateKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      <span>{showPrivateKey ? 'hide' : 'view'}</span>
                    </button>
                  </div>
                  <div className="font-mono text-purple-300 font-semibold truncate">
                    {showPrivateKey ? LOCKED_EMAILJS_CONFIG.privateKey : 'iDI268••••••••••••TMpC'}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Secure REST Authentication Token</div>
                </div>
              </div>

              <div className="text-[11px] text-slate-400 bg-slate-900/50 p-2.5 rounded-xl border border-slate-800/50 flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  These credentials are hardcoded and locked in core system architecture. Browser modifications are permanently disabled.
                </span>
              </div>
            </div>

            {/* Test Email Dispatcher */}
            <div className="p-4 bg-gradient-to-br from-purple-950/30 to-slate-950 border border-purple-500/30 rounded-2xl space-y-3">
              <div>
                <h4 className="text-xs font-bold text-white flex items-center gap-2">
                  <Send className="w-3.5 h-3.5 text-purple-400" />
                  <span>Send Real Test Email via EmailJS</span>
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Verify the live transmission pipeline by dispatching an authentic verification code to any email address.
                </p>
              </div>

              {testEmailFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs flex items-center gap-2 animate-in fade-in ${
                    testEmailFeedback.success
                      ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
                      : 'bg-red-500/15 border border-red-500/30 text-red-300'
                  }`}
                >
                  {testEmailFeedback.success ? (
                    <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                  )}
                  <span>{testEmailFeedback.message}</span>
                </div>
              )}

              <form onSubmit={handleSendTestEmail} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  required
                  placeholder="Enter email to receive test (e.g. maskedmuseteam@gmail.com)"
                  value={testEmailAddress}
                  onChange={(e) => setTestEmailAddress(e.target.value)}
                  className="flex-1 px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500 font-mono"
                />
                <button
                  type="submit"
                  disabled={testEmailSending}
                  className="py-2 px-4 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-semibold rounded-xl text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md shadow-purple-600/20 shrink-0"
                >
                  {testEmailSending ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Sending...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Dispatch Test</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* ================= TAB 7: GOOGLE SHEETS SECONDARY BACKUP ================= */}
        {activeTab === 'sheets_backup' && (
          <div className="space-y-6">
            {/* Header Banner */}
            <div className="p-5 bg-gradient-to-r from-emerald-950/40 via-slate-900 to-slate-900 border border-emerald-500/30 rounded-2xl">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="p-3 bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-xl">
                    <FileSpreadsheet className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-white tracking-tight">
                        Google Sheets Secondary Backup &amp; Disaster Recovery
                      </h3>
                      <span className="text-[10px] font-mono uppercase bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/30">
                        Zero Data Loss
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1 max-w-2xl">
                      Automated cloud spreadsheet mirroring. If any data is ever cleared or lost in the primary backend,
                      the system seamlessly recovers and serves it directly from the secondary Google Sheets backup.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-3 py-1.5 rounded-xl">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Auto-Failover Active</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Quick Status Cards Strip */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span>Primary Backend</span>
                  <HardDrive className="w-4 h-4 text-blue-400" />
                </div>
                <div className="text-sm font-bold text-white flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse"></span>
                  <span>Firebase &amp; Local Storage</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  {posts.length} posts &bull; {users.length} users in active memory
                </p>
              </div>

              <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span>Secondary Cloud Backup</span>
                  <UploadCloud className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-sm font-bold text-white flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      sheetsConfig.webAppUrl ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  ></span>
                  <span>{sheetsConfig.webAppUrl ? 'Google Sheets Web App' : 'Local Secondary Cache'}</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  {sheetsConfig.lastBackupTime
                    ? `Last sync: ${new Date(sheetsConfig.lastBackupTime).toLocaleTimeString()}`
                    : 'Awaiting initial cloud dispatch'}
                </p>
              </div>

              <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span>Failover Engine</span>
                  <CheckCircle className="w-4 h-4 text-cyan-400" />
                </div>
                <div className="text-sm font-bold text-white flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      sheetsConfig.failoverEnabled ? 'bg-cyan-400' : 'bg-red-400'
                    }`}
                  ></span>
                  <span>{sheetsConfig.failoverEnabled ? 'Auto-Recovery Enabled' : 'Failover Disabled'}</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Lost primary records automatically appear in feed
                </p>
              </div>
            </div>

            {/* URL Configuration & Control Actions Card */}
            <div className="p-5 bg-slate-900/90 border border-slate-800 rounded-2xl space-y-4">
              <div>
                <h4 className="text-sm font-bold text-white">Google Apps Script Web App Deployment URL</h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Deploy the provided Apps Script as a Web App (Access: Anyone) and paste the public execution URL below.
                </p>
              </div>

              {pingFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs flex items-center gap-2 animate-in fade-in ${
                    pingFeedback.success
                      ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
                      : 'bg-red-500/15 border border-red-500/30 text-red-300'
                  }`}
                >
                  {pingFeedback.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                  )}
                  <span>{pingFeedback.message}</span>
                </div>
              )}

              {syncFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs flex items-center gap-2 animate-in fade-in ${
                    syncFeedback.success
                      ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
                      : 'bg-red-500/15 border border-red-500/30 text-red-300'
                  }`}
                >
                  {syncFeedback.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                  )}
                  <span>{syncFeedback.message}</span>
                </div>
              )}

              {restoreFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs flex items-center gap-2 animate-in fade-in ${
                    restoreFeedback.success
                      ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
                      : 'bg-red-500/15 border border-red-500/30 text-red-300'
                  }`}
                >
                  {restoreFeedback.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                  )}
                  <span>{restoreFeedback.message}</span>
                </div>
              )}

              <form onSubmit={handleSaveWebAppUrl} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  placeholder="https://script.google.com/macros/s/AKfycbx.../exec"
                  value={webAppUrlInput}
                  onChange={(e) => setWebAppUrlInput(e.target.value)}
                  className="flex-1 px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 font-mono"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-xs transition-colors shrink-0 flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Save URL</span>
                </button>
                <button
                  type="button"
                  disabled={pingLoading}
                  onClick={handlePingSheets}
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 font-medium rounded-xl text-xs transition-colors shrink-0 flex items-center justify-center gap-1.5"
                >
                  {pingLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Test / Ping</span>
                </button>
              </form>

              {/* Toggles & Manual Actions Strip */}
              <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={sheetsConfig.failoverEnabled}
                      onChange={handleToggleFailover}
                      className="rounded bg-slate-950 border-slate-800 text-emerald-600 focus:ring-0"
                    />
                    <span>Failover Auto-Recovery</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={sheetsConfig.autoSyncEnabled}
                      onChange={handleToggleAutoSync}
                      className="rounded bg-slate-950 border-slate-800 text-emerald-600 focus:ring-0"
                    />
                    <span>Auto-Sync on Post/User Creation</span>
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={syncLoading}
                    onClick={handleManualSyncToSheets}
                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors border border-slate-700"
                  >
                    {syncLoading ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UploadCloud className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>Backup All to Sheets</span>
                  </button>

                  <button
                    type="button"
                    disabled={restoreLoading}
                    onClick={handleManualRestoreFromSheets}
                    className="px-3.5 py-2 bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 disabled:opacity-50 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    {restoreLoading ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <DownloadCloud className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>Restore Missing Data Now</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 4-Step Setup Guide */}
            <div className="p-5 bg-slate-900/90 border border-slate-800 rounded-2xl space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Setup Instructions (Under 2 Minutes)
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-xl space-y-1">
                  <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] flex items-center justify-center font-bold">1</span>
                    <span>Create Spreadsheet</span>
                  </div>
                  <p className="text-slate-400 text-[11px] leading-relaxed">
                    Open <a href="https://sheets.new" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">sheets.new</a> in your browser to create a new blank Google Sheet.
                  </p>
                </div>

                <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-xl space-y-1">
                  <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] flex items-center justify-center font-bold">2</span>
                    <span>Open Apps Script</span>
                  </div>
                  <p className="text-slate-400 text-[11px] leading-relaxed">
                    Click <strong className="text-slate-200">Extensions &gt; Apps Script</strong>. Replace the default placeholder with the script below.
                  </p>
                </div>

                <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-xl space-y-1">
                  <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] flex items-center justify-center font-bold">3</span>
                    <span>Deploy as Web App</span>
                  </div>
                  <p className="text-slate-400 text-[11px] leading-relaxed">
                    Click <strong className="text-slate-200">Deploy &gt; New deployment</strong>. Select type <strong className="text-slate-200">Web app</strong>, Execute as: <strong className="text-slate-200">Me</strong>, Who has access: <strong className="text-emerald-300">Anyone</strong>.
                  </p>
                </div>

                <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-xl space-y-1">
                  <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] flex items-center justify-center font-bold">4</span>
                    <span>Paste Web App URL</span>
                  </div>
                  <p className="text-slate-400 text-[11px] leading-relaxed">
                    Copy the Web App URL returned by Google and paste it into the field above, then click <strong className="text-slate-200">Save URL</strong>!
                  </p>
                </div>
              </div>
            </div>

            {/* Google Apps Script Code Viewer with 1-Click Copy */}
            <div className="p-5 bg-slate-900/90 border border-slate-800 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>Google Apps Script Implementation (Code.gs)</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      Standalone
                    </span>
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Handles automatic sheet creation (Posts, Users, ScheduledPosts, AuditLogs), JSON upserting, and failover retrieval.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors border border-slate-700 shrink-0"
                >
                  {codeCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400 font-bold">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Code.gs</span>
                    </>
                  )}
                </button>
              </div>

              <div className="relative">
                <pre className="p-4 bg-slate-950 border border-slate-800 rounded-xl text-[11px] text-slate-300 font-mono overflow-x-auto max-h-96 leading-relaxed select-all">
                  <code>{GOOGLE_APPS_SCRIPT_CODE}</code>
                </pre>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ================= MODAL: BAN USER CONFIGURATION ================= */}
      {targetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="relative w-full max-w-lg bg-slate-900 border border-red-500/40 rounded-2xl p-6 shadow-2xl text-slate-100">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-red-500/20 text-red-400 rounded-xl">
                <UserX className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Execute User Ban / Suspension</h3>
                <p className="text-xs text-slate-400">
                  Target user: <span className="text-white font-semibold">{targetUser.fullName}</span> ({targetUser.nickName})
                </p>
              </div>
            </div>

            {actionFeedback && (
              <div className="mb-4 p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-amber-300">
                {actionFeedback}
              </div>
            )}

            <form onSubmit={handleConfirmBan} className="space-y-4">
              {/* Ban Type selector */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Select Ban Severity
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label
                    className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center gap-2.5 ${
                      banType === 'temporary'
                        ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="banType"
                      checked={banType === 'temporary'}
                      onChange={() => setBanType('temporary')}
                      className="text-amber-500"
                    />
                    <div className="text-left">
                      <div className="text-xs font-bold text-white">Temporary Ban</div>
                      <div className="text-[11px] text-slate-400">Days, Months, or Years</div>
                    </div>
                  </label>

                  <label
                    className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center gap-2.5 ${
                      banType === 'permanent'
                        ? 'bg-red-500/10 border-red-500/40 text-red-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="banType"
                      checked={banType === 'permanent'}
                      onChange={() => setBanType('permanent')}
                      className="text-red-500"
                    />
                    <div className="text-left">
                      <div className="text-xs font-bold text-white">Permanent Ban</div>
                      <div className="text-[11px] text-slate-400">Indefinite expulsion</div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Temporary Ban duration form with exact requested options */}
              {banType === 'temporary' && (
                <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3.5">
                  <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-400" />
                    <span>Temporary Ban Duration Selection</span>
                  </div>

                  {/* Unit Switcher */}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setBanUnit('days')}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-lg border transition-all ${
                        banUnit === 'days'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-slate-900 text-slate-400 border-slate-800'
                      }`}
                    >
                      Days (1 to 30)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBanUnit('months')}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-lg border transition-all ${
                        banUnit === 'months'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-slate-900 text-slate-400 border-slate-800'
                      }`}
                    >
                      Months (2, 4, 6)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBanUnit('years')}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-lg border transition-all ${
                        banUnit === 'years'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-slate-900 text-slate-400 border-slate-800'
                      }`}
                    >
                      Years (1 to 5)
                    </button>
                  </div>

                  {/* Days Selector (1 to 30) */}
                  {banUnit === 'days' && (
                    <div>
                      <div className="flex justify-between text-xs text-slate-400 mb-1">
                        <span>Number of days:</span>
                        <span className="font-mono font-bold text-amber-400">{selectedDays} Day(s)</span>
                      </div>
                      <select
                        value={selectedDays}
                        onChange={(e) => setSelectedDays(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white focus:outline-none"
                      >
                        {Array.from({ length: 30 }, (_, i) => i + 1).map((day) => (
                          <option key={day} value={day}>
                            {day} Day{day > 1 ? 's' : ''} {day === 7 ? '(1 Week)' : day === 14 ? '(2 Weeks)' : day === 30 ? '(1 Month)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Months Selector (2, 4, 6) */}
                  {banUnit === 'months' && (
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Choose Months:</label>
                      <div className="grid grid-cols-3 gap-2">
                        {[2, 4, 6].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setSelectedMonths(m)}
                            className={`py-2 text-xs font-semibold rounded-lg border transition-all ${
                              selectedMonths === m
                                ? 'bg-amber-500/30 text-amber-200 border-amber-500'
                                : 'bg-slate-900 text-slate-400 border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            {m} Months
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Years Selector (1, 2, 3, 4, 5) */}
                  {banUnit === 'years' && (
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Choose Years:</label>
                      <div className="grid grid-cols-5 gap-2">
                        {[1, 2, 3, 4, 5].map((y) => (
                          <button
                            key={y}
                            type="button"
                            onClick={() => setSelectedYears(y)}
                            className={`py-2 text-xs font-semibold rounded-lg border transition-all ${
                              selectedYears === y
                                ? 'bg-amber-500/30 text-amber-200 border-amber-500'
                                : 'bg-slate-900 text-slate-400 border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            {y} Yr{y > 1 ? 's' : ''}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Mandatory Reason Textarea */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Reason for Ban (Mandatory) <span className="text-red-400">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="e.g. Inappropriate language, harassment, spamming links..."
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-red-500 transition-colors"
                />
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setTargetUser(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-xl shadow-lg shadow-red-600/30 transition-all flex items-center gap-1.5"
                >
                  <UserX className="w-3.5 h-3.5" />
                  <span>Confirm Ban</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: USER INSPECTOR, DIRECT EDITOR & ADMIN MARK-TO-CHANGE ================= */}
      {inspectedUser && (() => {
        const userPosts = posts.filter((p) => p.authorId === inspectedUser.id);
        const userComments = getAllComments().filter((c) => c.authorId === inspectedUser.id);
        const userMessagesCount = getAllMessages().filter(
          (m) => m.senderId === inspectedUser.id || m.receiverId === inspectedUser.id
        ).length;
        const userActivationLogs = getUserActivationLogs(inspectedUser.id);
        const userBan = inspectBanStatus(inspectedUser);
        const markFieldOptions = [
          'Display Name',
          'Username (@handle)',
          'Profile Photo (Avatar)',
          'Banner Image',
          'Bio / Description',
          'Website / Link',
          'Location',
          'Account Conduct / Content',
        ];

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm animate-fadeIn">
            <div className="relative w-full max-w-4xl max-h-[92vh] bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl text-slate-100 flex flex-col overflow-hidden">
              {/* Modal Header */}
              <div className="p-5 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={inspectedUser.avatarUrl || '/src/assets/images/avatar_tech_dev_1793017960598.jpg'}
                    alt={inspectedUser.fullName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover border-2 border-blue-500/40 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-white truncate">{inspectedUser.fullName}</h3>
                      {inspectedUser.isVerified && <BadgeCheck className="w-4 h-4 text-blue-400 shrink-0" />}
                      <span className="text-xs font-mono text-blue-400">{inspectedUser.nickName}</span>
                      <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                        {inspectedUser.role}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 font-mono truncate mt-0.5">
                      ID: {inspectedUser.id} &bull; {inspectedUser.email}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setInspectedUser(null)}
                  className="p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Inspector Sub-Tabs */}
              <div className="px-5 pt-3 bg-slate-950/40 border-b border-slate-800 flex items-center gap-2 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => {
                    setInspectorTab('overview');
                    setInspectorFeedback(null);
                  }}
                  className={`px-4 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                    inspectorTab === 'overview'
                      ? 'border-blue-500 text-blue-400'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>All User Info</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInspectorTab('edit');
                    setInspectorFeedback(null);
                  }}
                  className={`px-4 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                    inspectorTab === 'edit'
                      ? 'border-indigo-500 text-indigo-400'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Change / Edit Info</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInspectorTab('mark');
                    setInspectorFeedback(null);
                  }}
                  className={`px-4 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                    inspectorTab === 'mark'
                      ? 'border-amber-500 text-amber-400'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Mark to Change (Admin Warning)</span>
                  {inspectedUser.adminChangeMark?.isMarked && !inspectedUser.adminChangeMark.resolved && (
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
                  )}
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-5 overflow-y-auto space-y-5 flex-1">
                {inspectorFeedback && (
                  <div
                    className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                      inspectorFeedback.success
                        ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
                        : 'bg-red-500/15 border border-red-500/30 text-red-300'
                    }`}
                  >
                    {inspectorFeedback.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                    )}
                    <span>{inspectorFeedback.message}</span>
                  </div>
                )}

                {/* -------- TAB A: ALL USER INFO OVERVIEW -------- */}
                {inspectorTab === 'overview' && (
                  <div className="space-y-5">
                    {/* Banner Preview */}
                    {inspectedUser.bannerUrl && (
                      <div className="h-28 rounded-xl overflow-hidden border border-slate-800 relative">
                        <img
                          src={inspectedUser.bannerUrl}
                          alt="Profile banner"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-2 right-2 text-[10px] font-mono bg-slate-950/80 text-slate-300 px-2 py-0.5 rounded">
                          Profile Banner
                        </span>
                      </div>
                    )}

                    {/* Active Admin Mark Banner inside Inspector */}
                    {inspectedUser.adminChangeMark?.isMarked && !inspectedUser.adminChangeMark.resolved && (
                      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start justify-between gap-3">
                        <div className="text-xs">
                          <div className="font-bold text-amber-300 flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4" />
                            <span>Active Admin Mark-to-Change Warning</span>
                          </div>
                          <p className="text-amber-200/90 mt-1">
                            <strong>Marked Fields:</strong> {inspectedUser.adminChangeMark.fieldsToChange.join(', ')}
                          </p>
                          <p className="text-slate-300 mt-0.5">{inspectedUser.adminChangeMark.warningMessage}</p>
                        </div>
                        <button
                          type="button"
                          onClick={handleClearMarkToChange}
                          className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 rounded-lg shrink-0"
                        >
                          Clear Mark
                        </button>
                      </div>
                    )}

                    {/* Quick Stats */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl">
                        <div className="text-[11px] text-slate-400">Posts Authored</div>
                        <div className="text-lg font-bold font-mono text-white">{userPosts.length}</div>
                      </div>
                      <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl">
                        <div className="text-[11px] text-slate-400">Comments &amp; DMs</div>
                        <div className="text-lg font-bold font-mono text-white">
                          {userComments.length} / {userMessagesCount}
                        </div>
                      </div>
                      <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl">
                        <div className="text-[11px] text-slate-400">Followers / Following</div>
                        <div className="text-lg font-bold font-mono text-white">
                          {inspectedUser.followersCount} / {inspectedUser.following?.length || 0}
                        </div>
                      </div>
                      <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl">
                        <div className="text-[11px] text-slate-400">Guideline Warnings</div>
                        <div className="text-lg font-bold font-mono text-amber-400">
                          {inspectedUser.guidelineWarnings?.length || 0}
                        </div>
                      </div>
                    </div>

                    {/* Complete Identity & Credential Details */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2.5 text-xs">
                        <h4 className="font-bold text-slate-300 uppercase tracking-wider text-[11px]">
                          Account &amp; Security Details
                        </h4>
                        <div className="flex justify-between gap-2 py-1 border-b border-slate-800/60">
                          <span className="text-slate-400">User ID:</span>
                          <span className="font-mono text-slate-200 select-all">{inspectedUser.id}</span>
                        </div>
                        <div className="flex justify-between gap-2 py-1 border-b border-slate-800/60">
                          <span className="text-slate-400">Email:</span>
                          <span className="font-mono text-slate-200 select-all">{inspectedUser.email}</span>
                        </div>
                        <div className="flex justify-between items-center gap-2 py-1 border-b border-slate-800/60">
                          <span className="text-slate-400">Password:</span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-amber-300">
                              {showUserPassword ? inspectedUser.password : '••••••••••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowUserPassword(!showUserPassword)}
                              className="text-slate-400 hover:text-white"
                              title="Toggle password visibility"
                            >
                              {showUserPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                        <div className="flex justify-between gap-2 py-1 border-b border-slate-800/60">
                          <span className="text-slate-400">Joined At:</span>
                          <span className="text-slate-200">{new Date(inspectedUser.joinedAt).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between gap-2 py-1">
                          <span className="text-slate-400">Ban Status:</span>
                          <span className={userBan.isBanned ? 'text-red-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                            {userBan.isBanned ? `${userBan.type} (${userBan.reason})` : 'Good Standing'}
                          </span>
                        </div>
                      </div>

                      <div className="p-4 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2.5 text-xs">
                        <h4 className="font-bold text-slate-300 uppercase tracking-wider text-[11px]">
                          Profile &amp; Bio Metadata
                        </h4>
                        <div>
                          <span className="text-slate-400 block mb-0.5">Bio:</span>
                          <p className="text-slate-200 bg-slate-900/80 p-2 rounded-lg border border-slate-800/80">
                            {inspectedUser.bio || <span className="text-slate-500 italic">No bio set</span>}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-800/60">
                          <span className="text-slate-400 flex items-center gap-1">
                            <MapPin className="w-3 h-3" /> Location:
                          </span>
                          <span className="text-slate-200">{inspectedUser.location || '—'}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 py-1">
                          <span className="text-slate-400 flex items-center gap-1">
                            <Globe className="w-3 h-3" /> Website:
                          </span>
                          <span className="text-blue-400 truncate max-w-[220px]">{inspectedUser.website || '—'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Warnings History */}
                    {inspectedUser.guidelineWarnings && inspectedUser.guidelineWarnings.length > 0 && (
                      <div className="p-4 bg-slate-950/70 border border-red-500/20 rounded-xl space-y-2">
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-red-400 flex items-center gap-1.5">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Warning History ({inspectedUser.guidelineWarnings.length})</span>
                        </h4>
                        <div className="space-y-2 max-h-36 overflow-y-auto">
                          {inspectedUser.guidelineWarnings.map((w) => (
                            <div key={w.id} className="p-2.5 bg-slate-900 rounded-lg border border-slate-800 text-xs">
                              <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                                <span>Issued by: {w.issuedBy || 'Admin'}</span>
                                <span>{new Date(w.timestamp).toLocaleString()}</span>
                              </div>
                              <p className="text-slate-200">{w.reason}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Recent Activation Logs */}
                    <div className="p-4 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2">
                      <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                        <Activity className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Recent Activity &amp; Session Logs</span>
                      </h4>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {userActivationLogs.slice(0, 8).map((log) => (
                          <div key={log.id} className="flex items-center justify-between gap-2 text-[11px] py-1 border-b border-slate-800/60 last:border-0">
                            <span className="text-slate-200 truncate">{log.action}</span>
                            <span className="text-slate-500 font-mono shrink-0">
                              {new Date(log.timestamp).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* -------- TAB B: DIRECT EDIT / CHANGE INFO -------- */}
                {inspectorTab === 'edit' && (
                  <form onSubmit={handleSaveUserChanges} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                      <div>
                        <label className="block text-slate-400 mb-1 font-medium">Full Name</label>
                        <input
                          type="text"
                          required
                          value={editUserForm.fullName}
                          onChange={(e) => setEditUserForm({ ...editUserForm, fullName: e.target.value })}
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1 font-medium">Handle (@nickname)</label>
                        <input
                          type="text"
                          required
                          value={editUserForm.nickName}
                          onChange={(e) => setEditUserForm({ ...editUserForm, nickName: e.target.value })}
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1 font-medium">Email Address</label>
                        <input
                          type="email"
                          required
                          value={editUserForm.email}
                          onChange={(e) => setEditUserForm({ ...editUserForm, email: e.target.value })}
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1 font-medium">Password</label>
                        <input
                          type="text"
                          required
                          value={editUserForm.password}
                          onChange={(e) => setEditUserForm({ ...editUserForm, password: e.target.value })}
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-amber-300 font-mono focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1 font-medium">Account Role</label>
                        <select
                          value={editUserForm.role}
                          onChange={(e) =>
                            setEditUserForm({ ...editUserForm, role: e.target.value as 'user' | 'moderator' | 'admin' })
                          }
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-blue-500"
                        >
                          <option value="user">User</option>
                          <option value="moderator">Moderator</option>
                          <option value="admin">Admin</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1 font-medium">Followers Count</label>
                        <input
                          type="number"
                          min={0}
                          value={editUserForm.followersCount}
                          onChange={(e) =>
                            setEditUserForm({ ...editUserForm, followersCount: Number(e.target.value) })
                          }
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1 font-medium">Location</label>
                        <input
                          type="text"
                          value={editUserForm.location}
                          onChange={(e) => setEditUserForm({ ...editUserForm, location: e.target.value })}
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1 font-medium">Website URL</label>
                        <input
                          type="text"
                          value={editUserForm.website}
                          onChange={(e) => setEditUserForm({ ...editUserForm, website: e.target.value })}
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-slate-400 mb-1 font-medium">Avatar URL</label>
                        <input
                          type="text"
                          value={editUserForm.avatarUrl}
                          onChange={(e) => setEditUserForm({ ...editUserForm, avatarUrl: e.target.value })}
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-slate-400 mb-1 font-medium">Banner URL</label>
                        <input
                          type="text"
                          value={editUserForm.bannerUrl}
                          onChange={(e) => setEditUserForm({ ...editUserForm, bannerUrl: e.target.value })}
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-slate-400 mb-1 font-medium">Bio</label>
                        <textarea
                          rows={2}
                          value={editUserForm.bio}
                          onChange={(e) => setEditUserForm({ ...editUserForm, bio: e.target.value })}
                          className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editUserForm.isVerified}
                        onChange={(e) => setEditUserForm({ ...editUserForm, isVerified: e.target.checked })}
                        className="rounded bg-slate-950 border-slate-800 text-blue-500"
                      />
                      <span>Verified Account Badge</span>
                    </label>

                    {/* Option to attach Admin Warning notice for this change */}
                    <div className="p-3.5 bg-amber-950/20 border border-amber-500/30 rounded-xl space-y-2.5">
                      <label className="flex items-center gap-2 text-xs font-semibold text-amber-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={attachAdminWarningOnEdit}
                          onChange={(e) => setAttachAdminWarningOnEdit(e.target.checked)}
                          className="rounded bg-slate-950 border-amber-500/40 text-amber-500"
                        />
                        <span>Attach Admin Warning &amp; Notify User About This Change</span>
                      </label>
                      {attachAdminWarningOnEdit && (
                        <input
                          type="text"
                          placeholder="Reason for admin warning (e.g. Handle violated policy, changed by Admin)..."
                          value={editWarningNote}
                          onChange={(e) => setEditWarningNote(e.target.value)}
                          className="w-full px-3 py-2 bg-slate-950 border border-amber-500/40 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none"
                        />
                      )}
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={() => setInspectedUser(null)}
                        className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white bg-slate-800 rounded-xl"
                      >
                        Close
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-xl shadow-lg shadow-blue-600/20 flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Save All User Changes</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* -------- TAB C: MARK TO CHANGE (ADMIN WARNING) -------- */}
                {inspectorTab === 'mark' && (
                  <form onSubmit={handleSubmitMarkToChange} className="space-y-4">
                    <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-200 leading-relaxed">
                      Mark specific account fields that the user must change. When marked, the user immediately receives an
                      urgent <strong>Admin Warning</strong> notification and sees a persistent action-required banner until they update their details.
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-2">
                        Select Fields Marked to Change:
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {markFieldOptions.map((field) => {
                          const checked = markFields.includes(field);
                          return (
                            <button
                              key={field}
                              type="button"
                              onClick={() => handleToggleMarkField(field)}
                              className={`px-3 py-2 rounded-xl border text-left text-xs font-medium transition-all flex items-center gap-2 ${
                                checked
                                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                              }`}
                            >
                              <span
                                className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                                  checked ? 'bg-amber-500 border-amber-500 text-slate-950' : 'border-slate-600'
                                }`}
                              >
                                {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </span>
                              <span className="truncate">{field}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Admin Warning Message <span className="text-red-400">*</span>
                      </label>
                      <textarea
                        rows={3}
                        required
                        value={markWarningMsg}
                        onChange={(e) => setMarkWarningMsg(e.target.value)}
                        placeholder="Explain clearly what the user must change and why..."
                        className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={markIssueStrike}
                        onChange={(e) => setMarkIssueStrike(e.target.checked)}
                        className="rounded bg-slate-950 border-slate-800 text-amber-500"
                      />
                      <span>Also record as an Official Guideline Warning (+1 Warning Strike on profile)</span>
                    </label>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800">
                      {inspectedUser.adminChangeMark?.isMarked && !inspectedUser.adminChangeMark.resolved ? (
                        <button
                          type="button"
                          onClick={handleClearMarkToChange}
                          className="px-4 py-2 text-xs font-semibold text-emerald-300 bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 rounded-xl transition-colors"
                        >
                          Clear / Resolve Current Mark
                        </button>
                      ) : (
                        <div />
                      )}

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setInspectedUser(null)}
                          className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white bg-slate-800 rounded-xl"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-xl shadow-lg shadow-amber-500/20 flex items-center gap-1.5"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Issue Admin Mark-to-Change Warning</span>
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
