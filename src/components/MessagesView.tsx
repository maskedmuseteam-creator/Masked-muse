import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  Search,
  Image as ImageIcon,
  X,
  ArrowLeft,
  Check,
  CheckCheck,
  Trash2,
  AlertCircle,
  Loader2,
  MessageSquarePlus,
  MessageSquare,
  Smile,
  Info,
  CloudCheck,
} from 'lucide-react';
import { User, Conversation, DirectMessage } from '../types';
import {
  getAllUsers,
  getAllConversations,
  saveAllConversations,
  getAllMessages,
  saveAllMessages,
  getConversationsForUser,
  getOrCreateConversation,
  getCanonicalConversationId,
  consolidateConversations,
  getMessagesBetweenUsers,
  getMessages,
  sendMessage,
  markMessagesAsRead,
  deleteConversation,
  inspectBanStatus,
} from '../services/storage';
import {
  subscribeToAllMessagesForUser,
  subscribeToConversations,
  subscribeToUsers,
} from '../services/firebaseService';
import { compressImageFile } from '../utils/imageUtils';

interface MessagesViewProps {
  currentUser: User | null;
  initialTargetUserId?: string | null;
  onClearTargetUser?: () => void;
  onClose?: () => void;
  onRequestAuth: () => void;
  onBannedAttempt: (user: User) => void;
  onOpenProfile?: (handle: string) => void;
}

const EMOJI_PALETTE = [
  '👍', '❤️', '😂', '🔥', '👏', '⚡', '🎉', '🙏',
  '😊', '😍', '🤔', '😎', '🙌', '💯', '✨', '🚀',
];

const AVATAR_PALETTES = [
  'bg-blue-600 text-white',
  'bg-emerald-600 text-white',
  'bg-indigo-600 text-white',
  'bg-amber-600 text-white',
  'bg-cyan-600 text-white',
  'bg-rose-600 text-white',
];

function getAvatarTone(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
}

function getDateLabel(isoString: string): string {
  const date = new Date(isoString);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86400000;
  const msgDayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

  if (msgDayStart === todayStart) return 'Today';
  if (msgDayStart === yesterdayStart) return 'Yesterday';
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatListTimestamp(isoString?: string): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const msgDayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

  if (msgDayStart === todayStart) {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  if (todayStart - msgDayStart < 7 * 86400000) {
    return date.toLocaleDateString(undefined, { weekday: 'short' });
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const MessagesView: React.FC<MessagesViewProps> = ({
  currentUser,
  initialTargetUserId,
  onClearTargetUser,
  onClose,
  onRequestAuth,
  onBannedAttempt,
}) => {
  const [allUsers, setAllUsers] = useState<User[]>(() => getAllUsers());
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activePartnerId, setActivePartnerId] = useState<string | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);

  const activeConversationId =
    currentUser && activePartnerId
      ? getCanonicalConversationId(currentUser.id, activePartnerId)
      : null;

  // Composer state
  const [messageInput, setMessageInput] = useState('');
  const [selectedMedia, setSelectedMedia] = useState<string | null>(null);
  const [mediaUploading, setMediaUploading] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  // Google Messages-style single-page controls
  const [conversationSearchQuery, setConversationSearchQuery] = useState('');
  const [isNewChatOpen, setIsNewChatOpen] = useState(false);
  const [newChatSearchQuery, setNewChatSearchQuery] = useState('');
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [inChatSearchQuery, setInChatSearchQuery] = useState('');
  const [showDetailsDrawer, setShowDetailsDrawer] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const prevMessageCountRef = useRef<number>(0);

  const dedupeById = <T extends { id: string }>(items: T[]): T[] => {
    const seen = new Set<string>();
    return items.filter((item) => {
      if (!item || !item.id || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  };

  // Subscribe to users so new signups & profile changes appear immediately
  useEffect(() => {
    setAllUsers(getAllUsers());
    const unsubUsers = subscribeToUsers((cloudUsers) => {
      if (cloudUsers && cloudUsers.length > 0) {
        const localUsers = getAllUsers();
        const map = new Map<string, User>();
        localUsers.forEach((u) => map.set(u.id, u));
        cloudUsers.forEach((u) => map.set(u.id, u));
        const combined = Array.from(map.values());
        const hasRealTeamUser = combined.some(
          (u) =>
            u.id !== 'usr_masked_muse_dev_team' &&
            (u.nickName?.toLowerCase() === '@maskedmuseteam' ||
              u.email?.toLowerCase() === 'maskedmuseteam@gmail.com')
        );
        const filtered = hasRealTeamUser
          ? combined.filter(
              (u) => u.id !== 'usr_masked_muse_dev_team' || u.id === currentUser?.id
            )
          : combined;
        setAllUsers(dedupeById(filtered));
      }
    });
    return () => unsubUsers();
  }, [currentUser?.id]);

  // Reset transient per-chat panels when switching partner threads
  useEffect(() => {
    setConfirmDelete(false);
    setSendError(null);
    setShowEmojiPicker(false);
    setShowInChatSearch(false);
    setInChatSearchQuery('');
    prevMessageCountRef.current = 0;
  }, [activePartnerId]);

  // Initial conversation hydration + one-time handling of initialTargetUserId
  useEffect(() => {
    if (!currentUser) return;
    const userConvs = dedupeById(getConversationsForUser(currentUser.id));

    if (initialTargetUserId && initialTargetUserId !== currentUser.id) {
      getOrCreateConversation(currentUser.id, initialTargetUserId);
      const refreshed = dedupeById(getConversationsForUser(currentUser.id));
      setConversations(refreshed);
      setActivePartnerId(initialTargetUserId);
      setIsNewChatOpen(false);
      onClearTargetUser?.();
    } else {
      setConversations(userConvs);
      if (userConvs.length > 0 && !activePartnerId) {
        const firstPartner = userConvs[0].participants.find((id) => id !== currentUser.id);
        if (firstPartner) {
          setActivePartnerId(firstPartner);
        }
      }
    }
  }, [currentUser?.id, initialTargetUserId]);

  // Load all messages for active partner pair and mark incoming messages read
  useEffect(() => {
    if (activePartnerId && currentUser) {
      const convId = getCanonicalConversationId(currentUser.id, activePartnerId);
      const msgs = dedupeById(getMessagesBetweenUsers(currentUser.id, activePartnerId));
      setMessages(msgs);
      prevMessageCountRef.current = msgs.length;
      const hasUnread = msgs.some((m) => m.receiverId === currentUser.id && !m.read);
      if (hasUnread) {
        markMessagesAsRead(convId, currentUser.id, activePartnerId);
      }
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 40);
    } else {
      setMessages([]);
      prevMessageCountRef.current = 0;
    }
  }, [activePartnerId, currentUser?.id]);

  // Firestore live subscription for conversations (consolidates by participant pair)
  useEffect(() => {
    if (!currentUser) return;
    const unsub = subscribeToConversations(currentUser.id, (cloudConvs) => {
      if (!cloudConvs) return;
      const existingAll = getAllConversations();
      const consolidated = consolidateConversations(
        [...existingAll, ...cloudConvs],
        getAllMessages()
      );
      saveAllConversations(consolidated);

      const userConvs = consolidated
        .filter((c) => c.participants && c.participants.includes(currentUser.id))
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

      setConversations(dedupeById(userConvs));
    });
    return () => unsub();
  }, [currentUser?.id]);

  // Firestore live subscription for ALL messages involving currentUser (keeps same chat box synced live)
  useEffect(() => {
    if (!currentUser) return;
    const unsub = subscribeToAllMessagesForUser(currentUser.id, (cloudMsgs) => {
      if (!cloudMsgs) return;
      const allLocal = getAllMessages();
      const msgMap = new Map<string, DirectMessage>();
      allLocal.forEach((m) => msgMap.set(m.id, m));

      cloudMsgs.forEach((cloudM) => {
        const localM = msgMap.get(cloudM.id);
        if (!localM) {
          msgMap.set(cloudM.id, cloudM);
        } else {
          msgMap.set(cloudM.id, {
            ...cloudM,
            read: Boolean(localM.read || cloudM.read),
            readAt: cloudM.readAt || localM.readAt,
          });
        }
      });

      const mergedAll = Array.from(msgMap.values());
      saveAllMessages(mergedAll);

      // Consolidate conversations so sidebar preview stays fresh and single-row per friend
      const consolidatedConvs = consolidateConversations(getAllConversations(), mergedAll);
      saveAllConversations(consolidatedConvs);
      setConversations(
        dedupeById(
          consolidatedConvs.filter((c) => c.participants && c.participants.includes(currentUser.id))
        )
      );

      if (activePartnerId) {
        const convId = getCanonicalConversationId(currentUser.id, activePartnerId);
        const pairMsgs = dedupeById(
          mergedAll
            .filter(
              (m) =>
                (m.senderId === currentUser.id && m.receiverId === activePartnerId) ||
                (m.senderId === activePartnerId && m.receiverId === currentUser.id) ||
                m.conversationId === convId
            )
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
        );

        setMessages(pairMsgs);

        const hasUnread = pairMsgs.some((m) => m.receiverId === currentUser.id && !m.read);
        if (hasUnread) {
          markMessagesAsRead(convId, currentUser.id, activePartnerId);
        }

        if (pairMsgs.length > prevMessageCountRef.current) {
          prevMessageCountRef.current = pairMsgs.length;
          setTimeout(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
          }, 40);
        }
      }
    });
    return () => unsub();
  }, [activePartnerId, currentUser?.id]);

  // Listen to message updates from App.tsx global listeners, Google Sheets restore, or local sends
  useEffect(() => {
    const handler = () => {
      if (!currentUser) return;
      setConversations(dedupeById(getConversationsForUser(currentUser.id)));
      if (activePartnerId) {
        const convId = getCanonicalConversationId(currentUser.id, activePartnerId);
        const threadMsgs = dedupeById(getMessagesBetweenUsers(currentUser.id, activePartnerId));
        setMessages(threadMsgs);
        const hasUnread = threadMsgs.some((m) => m.receiverId === currentUser.id && !m.read);
        if (hasUnread) {
          markMessagesAsRead(convId, currentUser.id, activePartnerId);
        }
        if (threadMsgs.length > prevMessageCountRef.current) {
          prevMessageCountRef.current = threadMsgs.length;
          setTimeout(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
          }, 40);
        }
      }
    };

    window.addEventListener('pulsex-message-updated', handler);
    return () => window.removeEventListener('pulsex-message-updated', handler);
  }, [activePartnerId, currentUser?.id]);

  if (!currentUser) {
    return (
      <div className="bg-[#121824] border border-slate-800/80 rounded-3xl p-10 text-center max-w-md mx-auto my-12">
        <div className="w-14 h-14 bg-[#1a73e8]/15 text-[#8ab4f8] rounded-2xl flex items-center justify-center mx-auto mb-4">
          <MessageSquare className="w-7 h-7" />
        </div>
        <h3 className="text-lg font-semibold text-white mb-1.5">MaskedMuse Messages</h3>
        <p className="text-xs text-slate-400 mb-5 leading-relaxed">
          Sign in to send and receive real-time messages across all your devices with automatic cloud and Google Sheets backup.
        </p>
        <button
          type="button"
          onClick={onRequestAuth}
          className="px-6 py-2.5 bg-[#1a73e8] hover:bg-[#1b66c9] text-white text-xs font-semibold rounded-full transition-colors"
        >
          Sign in to Messages
        </button>
      </div>
    );
  }

  // Resolve active partner strictly inside this page
  const partnerId = activePartnerId || undefined;

  const matchedPartner = allUsers.find((u) => u.id === partnerId);
  const partnerUser: User | undefined =
    matchedPartner ||
    (partnerId
      ? {
          id: partnerId,
          fullName: 'MaskedMuse Member',
          nickName: `@${partnerId.slice(0, 8)}`,
          email: '',
          password: '',
          joinedAt: new Date().toISOString(),
          role: 'user',
          following: [],
          followersCount: 0,
          banStatus: { isBanned: false, type: 'none' },
        }
      : undefined);

  // Filter conversations by search
  const filteredConversations = conversations.filter((conv) => {
    if (!conversationSearchQuery.trim()) return true;
    const q = conversationSearchQuery.toLowerCase().trim();
    const otherId = conv.participants.find((id) => id !== currentUser.id);
    const other = allUsers.find((u) => u.id === otherId);

    const matchName = other?.fullName.toLowerCase().includes(q);
    const matchHandle = other?.nickName.toLowerCase().includes(q);
    const matchLast = conv.lastMessage?.content.toLowerCase().includes(q);
    const matchThread = getMessages(conv.id).some((m) => m.content.toLowerCase().includes(q));
    return Boolean(matchName || matchHandle || matchLast || matchThread);
  });

  // Eligible contacts for inline "Start chat" picker
  const eligibleContacts = allUsers.filter(
    (u) =>
      u.id !== currentUser.id &&
      (u.fullName.toLowerCase().includes(newChatSearchQuery.toLowerCase()) ||
        u.nickName.toLowerCase().includes(newChatSearchQuery.toLowerCase()))
  );

  // Filter messages if in-thread search is active
  const visibleMessages = inChatSearchQuery.trim()
    ? messages.filter((m) =>
        m.content.toLowerCase().includes(inChatSearchQuery.toLowerCase().trim())
      )
    : messages;

  // Device image attachment
  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSendError(null);
    setMediaUploading(true);
    try {
      const compressed = await compressImageFile(file, 900, 900, 0.8);
      setSelectedMedia(compressed);
    } catch (err: any) {
      setSendError(err?.message || 'Failed to load selected image.');
    } finally {
      setMediaUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Send message & remain on the exact same texting screen
  const submitMessage = () => {
    setSendError(null);
    if (!partnerId) {
      setSendError('Select a conversation first.');
      return;
    }

    const ban = inspectBanStatus(currentUser);
    if (ban.isBanned) {
      onBannedAttempt(currentUser);
      return;
    }

    if (!messageInput.trim() && !selectedMedia) return;

    const res = sendMessage(currentUser, partnerId, messageInput, selectedMedia || undefined);
    if (res.success && res.message) {
      setMessageInput('');
      setSelectedMedia(null);
      setShowEmojiPicker(false);
      if (composerRef.current) {
        composerRef.current.style.height = 'auto';
      }
      setMessages((prev) => dedupeById([...prev, res.message!]));
      setConversations(dedupeById(getConversationsForUser(currentUser.id)));
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 30);
    } else if (res.error) {
      setSendError(res.error);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitMessage();
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  };

  const handleSelectContact = (user: User) => {
    if (user.id === currentUser.id) return;
    getOrCreateConversation(currentUser.id, user.id);
    setConversations(dedupeById(getConversationsForUser(currentUser.id)));
    setActivePartnerId(user.id);
    setIsNewChatOpen(false);
    setNewChatSearchQuery('');
    setTimeout(() => composerRef.current?.focus(), 60);
  };

  const handleDeleteActiveConv = () => {
    if (!activeConversationId) return;
    deleteConversation(activeConversationId, currentUser.id, activePartnerId || undefined);
    setConfirmDelete(false);
    setShowDetailsDrawer(false);
    setActivePartnerId(null);
    setConversations(dedupeById(getConversationsForUser(currentUser.id)));
  };

  const sharedMediaMessages = messages.filter((m) => Boolean(m.mediaUrl));

  return (
    <div className="bg-[#0e131f] border border-slate-800/80 rounded-3xl overflow-hidden flex h-[calc(100vh-5.75rem)] md:h-[calc(100vh-2rem)]">
      {/* ================= LEFT SIDEBAR: CONVERSATIONS OR START CHAT ================= */}
      <aside
        className={`w-full md:w-[340px] shrink-0 border-r border-slate-800/70 flex flex-col bg-[#111726] ${
          activeConversationId ? 'hidden md:flex' : 'flex'
        }`}
      >
        {isNewChatOpen ? (
          /* Inline Google Messages "New conversation" Picker (Stays on single page!) */
          <div className="flex flex-col h-full">
            <div className="px-4 py-3.5 border-b border-slate-800/70 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setIsNewChatOpen(false);
                  setNewChatSearchQuery('');
                }}
                className="p-2 text-slate-300 hover:text-white hover:bg-slate-800/70 rounded-full transition-colors"
                aria-label="Back to conversations"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h2 className="text-base font-semibold text-white">New conversation</h2>
            </div>

            <div className="p-3 border-b border-slate-800/60">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Type a name or @handle"
                  value={newChatSearchQuery}
                  onChange={(e) => setNewChatSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-8 py-2.5 bg-[#1b2336] rounded-full text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8ab4f8]/50"
                  autoFocus
                />
                {newChatSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setNewChatSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="px-4 pt-3 pb-1 text-[11px] font-medium text-slate-400">
              All contacts ({eligibleContacts.length})
            </div>

            <div className="flex-1 overflow-y-auto px-2 py-1 space-y-0.5">
              {eligibleContacts.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No contacts matched "{newChatSearchQuery}"
                </div>
              ) : (
                eligibleContacts.map((user) => (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => handleSelectContact(user)}
                    className="w-full px-3 py-2.5 flex items-center gap-3 rounded-2xl hover:bg-[#1c2538] transition-colors text-left"
                  >
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.fullName}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 ${getAvatarTone(
                          user.id
                        )}`}
                      >
                        {user.fullName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-white truncate">{user.fullName}</div>
                      <div className="text-xs text-slate-400 truncate">{user.nickName}</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        ) : (
          /* Normal Conversations List Sidebar */
          <>
            {/* Google Messages Style Top Header */}
            <div className="px-4 pt-4 pb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-[#1a73e8] flex items-center justify-center text-white shrink-0">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <h2 className="text-lg font-semibold text-white tracking-tight">Messages</h2>
              </div>

              <button
                type="button"
                onClick={() => setIsNewChatOpen(true)}
                className="px-3.5 py-2 bg-[#004a77] hover:bg-[#005a91] text-[#c2e7ff] text-xs font-semibold rounded-2xl flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                title="Start a new chat"
              >
                <MessageSquarePlus className="w-4 h-4" />
                <span>Start chat</span>
              </button>
            </div>

            {/* Search Conversations Pill */}
            <div className="px-3 pb-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search conversations"
                  value={conversationSearchQuery}
                  onChange={(e) => setConversationSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-8 py-2.5 bg-[#1b2336] rounded-full text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8ab4f8]/50 transition-all"
                />
                {conversationSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setConversationSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Conversations List */}
            <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
              {filteredConversations.length === 0 ? (
                <div className="px-4 py-12 text-center">
                  <p className="text-xs text-slate-400 mb-3">
                    {conversationSearchQuery.trim()
                      ? `No conversations matching "${conversationSearchQuery}"`
                      : 'No conversations yet.'}
                  </p>
                  {conversationSearchQuery.trim() ? (
                    <button
                      type="button"
                      onClick={() => setConversationSearchQuery('')}
                      className="text-xs font-medium text-[#8ab4f8] hover:underline"
                    >
                      Clear search
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsNewChatOpen(true)}
                      className="px-4 py-2 bg-[#1a73e8] hover:bg-[#1b66c9] text-white text-xs font-semibold rounded-full transition-colors"
                    >
                      Start chat
                    </button>
                  )}
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const otherUserId = conv.participants.find((id) => id !== currentUser.id);
                  const otherUser =
                    allUsers.find((u) => u.id === otherUserId) ||
                    (otherUserId
                      ? {
                          id: otherUserId,
                          fullName: 'MaskedMuse Member',
                          nickName: `@${otherUserId.slice(0, 8)}`,
                          avatarUrl: '',
                        }
                      : null);
                  if (!otherUser) return null;

                  const isSelected = otherUserId === activePartnerId;
                  const threadMsgs = otherUserId
                    ? getMessagesBetweenUsers(currentUser.id, otherUserId)
                    : getMessages(conv.id);
                  const unreadInThread = threadMsgs.filter(
                    (m) => m.receiverId === currentUser.id && !m.read
                  ).length;
                  const isUnread =
                    unreadInThread > 0 ||
                    Boolean(
                      conv.lastMessage &&
                        !conv.lastMessage.read &&
                        conv.lastMessage.receiverId === currentUser.id
                    );

                  const previewText = conv.lastMessage
                    ? `${conv.lastMessage.senderId === currentUser.id ? 'You: ' : ''}${
                        conv.lastMessage.content ||
                        (conv.lastMessage.mediaUrl ? 'Sent a photo' : 'Message')
                      }`
                    : 'No messages yet';

                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => {
                        if (otherUserId) setActivePartnerId(otherUserId);
                      }}
                      className={`w-full px-3 py-3 flex items-center gap-3 rounded-2xl text-left transition-colors ${
                        isSelected
                          ? 'bg-[#004a77]/45 text-white'
                          : 'hover:bg-[#1a2233] text-slate-200'
                      }`}
                    >
                      {otherUser.avatarUrl ? (
                        <img
                          src={otherUser.avatarUrl}
                          alt={otherUser.fullName}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <div
                          className={`w-11 h-11 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 ${getAvatarTone(
                            otherUser.id
                          )}`}
                        >
                          {otherUser.fullName.charAt(0).toUpperCase()}
                        </div>
                      )}

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <span
                            className={`text-sm truncate ${
                              isUnread ? 'font-bold text-white' : 'font-medium text-slate-100'
                            }`}
                          >
                            {otherUser.fullName}
                          </span>
                          <span
                            className={`text-[11px] tabular-nums whitespace-nowrap shrink-0 ${
                              isUnread ? 'text-[#8ab4f8] font-semibold' : 'text-slate-400'
                            }`}
                          >
                            {formatListTimestamp(conv.updatedAt)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs truncate ${
                              isUnread ? 'text-slate-100 font-medium' : 'text-slate-400'
                            }`}
                          >
                            {previewText}
                          </span>
                          {isUnread && (
                            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#8ab4f8] text-[#062e6f] text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                              {unreadInThread > 0 ? unreadInThread : 1}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </>
        )}
      </aside>

      {/* ================= CENTER STAGE: ACTIVE GOOGLE MESSAGES CONVERSATION ================= */}
      <section
        className={`flex-1 flex flex-col min-w-0 bg-[#0b101b] ${
          !activeConversationId ? 'hidden md:flex' : 'flex'
        }`}
      >
        {partnerUser && activeConversationId ? (
          <>
            {/* Top Bar — stays on the same page, toggling in-page Details instead of leaving */}
            <header className="px-3 sm:px-5 py-3 border-b border-slate-800/70 flex items-center justify-between gap-3 bg-[#111726]">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setActivePartnerId(null)}
                  className="md:hidden p-2 text-slate-300 hover:text-white hover:bg-slate-800/70 rounded-full transition-colors shrink-0"
                  aria-label="Back to messages list"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowDetailsDrawer((prev) => !prev)}
                  className="flex items-center gap-3 min-w-0 text-left hover:bg-slate-800/50 px-2 py-1 -ml-1 rounded-2xl transition-colors"
                  title="View conversation details"
                >
                  {partnerUser.avatarUrl ? (
                    <img
                      src={partnerUser.avatarUrl}
                      alt={partnerUser.fullName}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 ${getAvatarTone(
                        partnerUser.id
                      )}`}
                    >
                      {partnerUser.fullName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {partnerUser.fullName}
                    </div>
                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5 truncate">
                      <span>{partnerUser.nickName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-[#8ab4f8]">
                        <CloudCheck className="w-3 h-3 shrink-0" />
                        <span>Synced</span>
                      </span>
                    </div>
                  </div>
                </button>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowInChatSearch((prev) => !prev);
                    setInChatSearchQuery('');
                  }}
                  className={`p-2 rounded-full transition-colors ${
                    showInChatSearch
                      ? 'bg-[#004a77] text-[#c2e7ff]'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                  title="Search in conversation"
                >
                  <Search className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowDetailsDrawer((prev) => !prev)}
                  className={`p-2 rounded-full transition-colors ${
                    showDetailsDrawer
                      ? 'bg-[#004a77] text-[#c2e7ff]'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                  title="Conversation details"
                >
                  <Info className="w-4 h-4" />
                </button>

                {confirmDelete ? (
                  <div className="flex items-center gap-1 bg-red-950/70 border border-red-500/40 rounded-full px-2.5 py-1 ml-1">
                    <span className="text-[11px] text-red-200">Delete?</span>
                    <button
                      type="button"
                      onClick={handleDeleteActiveConv}
                      className="px-2 py-0.5 bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold rounded-full"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] rounded-full"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="p-2 text-slate-300 hover:text-red-400 hover:bg-red-500/10 rounded-full transition-colors"
                    title="Delete conversation"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                {onClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="p-2 text-slate-400 hover:text-white rounded-full transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </header>

            {/* Optional In-Thread Search Bar */}
            {showInChatSearch && (
              <div className="px-4 py-2 bg-[#141c2d] border-b border-slate-800/70 flex items-center gap-2">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  placeholder="Search messages in this chat..."
                  value={inChatSearchQuery}
                  onChange={(e) => setInChatSearchQuery(e.target.value)}
                  className="flex-1 bg-transparent text-xs text-white placeholder-slate-400 focus:outline-none"
                  autoFocus
                />
                {inChatSearchQuery && (
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {visibleMessages.length} found
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowInChatSearch(false);
                    setInChatSearchQuery('');
                  }}
                  className="p-1 text-slate-400 hover:text-white rounded-full"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Message Thread Stream */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-1">
              {visibleMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-10">
                  <div className="w-12 h-12 rounded-full bg-[#1a2234] flex items-center justify-center text-[#8ab4f8] mb-3">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium text-slate-200 mb-1">
                    {inChatSearchQuery.trim()
                      ? `No messages match "${inChatSearchQuery}"`
                      : `Text ${partnerUser.fullName}`}
                  </p>
                  <p className="text-xs text-slate-400 max-w-xs">
                    {inChatSearchQuery.trim()
                      ? 'Try a different word or clear search.'
                      : 'Messages sent here stay on this page and sync with Firebase & Google Sheets.'}
                  </p>
                </div>
              ) : (
                visibleMessages.map((msg, idx) => {
                  const isMe = msg.senderId === currentUser.id;
                  const prevMsg = idx > 0 ? visibleMessages[idx - 1] : null;
                  const nextMsg = idx < visibleMessages.length - 1 ? visibleMessages[idx + 1] : null;

                  const currentDay = getDateLabel(msg.createdAt);
                  const prevDay = prevMsg ? getDateLabel(prevMsg.createdAt) : null;
                  const showDateHeader = idx === 0 || currentDay !== prevDay;

                  const isSameSenderAsPrev =
                    !showDateHeader &&
                    prevMsg?.senderId === msg.senderId &&
                    new Date(msg.createdAt).getTime() - new Date(prevMsg.createdAt).getTime() <
                      120000;

                  const isSameSenderAsNext =
                    nextMsg &&
                    getDateLabel(nextMsg.createdAt) === currentDay &&
                    nextMsg.senderId === msg.senderId &&
                    new Date(nextMsg.createdAt).getTime() - new Date(msg.createdAt).getTime() <
                      120000;

                  const showAvatar = !isMe && !isSameSenderAsNext;
                  const showMetaFooter = !isSameSenderAsNext;

                  // Google Messages signature bubble corners
                  const bubbleRadius = isMe
                    ? `${isSameSenderAsPrev ? 'rounded-tr-md' : 'rounded-tr-2xl'} ${
                        isSameSenderAsNext ? 'rounded-br-md' : 'rounded-br-md'
                      } rounded-l-2xl`
                    : `${isSameSenderAsPrev ? 'rounded-tl-md' : 'rounded-tl-2xl'} ${
                        isSameSenderAsNext ? 'rounded-bl-md' : 'rounded-bl-md'
                      } rounded-r-2xl`;

                  return (
                    <React.Fragment key={msg.id}>
                      {showDateHeader && (
                        <div className="py-3 flex justify-center">
                          <span className="text-[11px] font-medium text-slate-400 px-3 py-1 rounded-full bg-[#151c2c]">
                            {currentDay}
                          </span>
                        </div>
                      )}

                      <div
                        className={`flex items-end gap-2 ${
                          isMe ? 'justify-end' : 'justify-start'
                        } ${isSameSenderAsPrev ? 'mt-0.5' : 'mt-3'}`}
                      >
                        {!isMe && (
                          <div className="w-7 shrink-0 flex justify-center">
                            {showAvatar ? (
                              partnerUser.avatarUrl ? (
                                <img
                                  src={partnerUser.avatarUrl}
                                  alt={partnerUser.fullName}
                                  referrerPolicy="no-referrer"
                                  className="w-7 h-7 rounded-full object-cover"
                                />
                              ) : (
                                <div
                                  className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold ${getAvatarTone(
                                    partnerUser.id
                                  )}`}
                                >
                                  {partnerUser.fullName.charAt(0).toUpperCase()}
                                </div>
                              )
                            ) : null}
                          </div>
                        )}

                        <div className={`flex flex-col max-w-[78%] sm:max-w-md ${isMe ? 'items-end' : 'items-start'}`}>
                          <div
                            className={`px-4 py-2.5 text-[13px] leading-relaxed ${bubbleRadius} ${
                              isMe
                                ? 'bg-[#1a73e8] text-white'
                                : 'bg-[#1e2638] text-slate-100'
                            }`}
                          >
                            {msg.mediaUrl && (
                              <button
                                type="button"
                                onClick={() => setLightboxImage(msg.mediaUrl || null)}
                                className="block rounded-xl overflow-hidden mb-1.5 max-h-60 focus:outline-none"
                              >
                                <img
                                  src={msg.mediaUrl}
                                  alt="Message attachment"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover hover:opacity-95 transition-opacity"
                                />
                              </button>
                            )}
                            {msg.content && (
                              <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                            )}
                          </div>

                          {showMetaFooter && (
                            <div
                              className={`mt-1 px-1 text-[10px] text-slate-400 flex items-center gap-1.5 tabular-nums ${
                                isMe ? 'justify-end' : 'justify-start'
                              }`}
                            >
                              <span>
                                {new Date(msg.createdAt).toLocaleTimeString([], {
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}
                              </span>
                              {isMe && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  {msg.read ? (
                                    <span
                                      className="inline-flex items-center gap-0.5 text-[#8ab4f8] font-medium"
                                      title={
                                        msg.readAt
                                          ? `Read at ${new Date(msg.readAt).toLocaleTimeString([], {
                                              hour: 'numeric',
                                              minute: '2-digit',
                                            })}`
                                          : 'Read'
                                      }
                                    >
                                      <CheckCheck className="w-3.5 h-3.5" />
                                      <span>Read</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-0.5 text-slate-400">
                                      <Check className="w-3.5 h-3.5" />
                                      <span>Sent</span>
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Inline Error Notice */}
            {sendError && (
              <div className="mx-4 mb-2 px-3.5 py-2 bg-red-950/70 border border-red-500/40 rounded-2xl text-red-200 text-xs flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{sendError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSendError(null)}
                  className="text-red-300 hover:text-white p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Google Messages Bottom Composer Bar */}
            <form onSubmit={handleFormSubmit} className="px-3 sm:px-4 pb-3 pt-2 bg-[#0b101b] relative">
              {showEmojiPicker && (
                <div className="mb-2 p-2.5 bg-[#1a2234] border border-slate-700/80 rounded-2xl flex flex-wrap gap-1.5 max-w-xs shadow-xl">
                  {EMOJI_PALETTE.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        setMessageInput((prev) => prev + emoji);
                        composerRef.current?.focus();
                      }}
                      className="w-8 h-8 flex items-center justify-center text-base hover:bg-slate-700/70 rounded-lg transition-colors"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}

              {selectedMedia && (
                <div className="mb-2 inline-flex items-start gap-2 p-1.5 bg-[#1a2234] border border-slate-700/70 rounded-2xl">
                  <div className="relative rounded-xl overflow-hidden">
                    <img
                      src={selectedMedia}
                      alt="Attachment preview"
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedMedia(null)}
                      className="absolute top-1 right-1 p-1 bg-black/75 text-white rounded-full hover:bg-black"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )}

              <input
                type="file"
                ref={fileInputRef}
                accept="image/*"
                onChange={handleMediaUpload}
                className="hidden"
              />

              <div className="flex items-end gap-2">
                <div className="flex-1 flex items-end gap-1 bg-[#1b2336] rounded-3xl px-2 py-1.5 border border-slate-800/80 focus-within:border-[#8ab4f8]/60 transition-colors">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={mediaUploading}
                    className={`p-2 rounded-full transition-colors shrink-0 ${
                      selectedMedia
                        ? 'text-[#8ab4f8] bg-[#004a77]/60'
                        : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
                    }`}
                    title="Attach image"
                  >
                    {mediaUploading ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <ImageIcon className="w-5 h-5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker((prev) => !prev)}
                    className={`p-2 rounded-full transition-colors shrink-0 ${
                      showEmojiPicker
                        ? 'text-[#8ab4f8] bg-[#004a77]/60'
                        : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
                    }`}
                    title="Emoji"
                  >
                    <Smile className="w-5 h-5" />
                  </button>

                  <textarea
                    ref={composerRef}
                    rows={1}
                    placeholder={`Text message`}
                    value={messageInput}
                    onChange={(e) => {
                      setMessageInput(e.target.value);
                      e.target.style.height = 'auto';
                      e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                    }}
                    onKeyDown={handleComposerKeyDown}
                    className="flex-1 bg-transparent px-2 py-2 text-sm text-white placeholder-slate-400 focus:outline-none resize-none max-h-[120px] leading-snug"
                  />
                </div>

                <button
                  type="submit"
                  disabled={(!messageInput.trim() && !selectedMedia) || mediaUploading}
                  className="w-11 h-11 rounded-full bg-[#1a73e8] hover:bg-[#1b66c9] disabled:bg-[#1b2336] disabled:text-slate-500 text-white flex items-center justify-center transition-colors shrink-0"
                  title="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </form>
          </>
        ) : (
          /* Empty State when no conversation is selected */
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-16 h-16 rounded-full bg-[#151d2f] flex items-center justify-center text-[#8ab4f8] mb-4">
              <MessageSquare className="w-7 h-7" />
            </div>
            <h3 className="text-lg font-semibold text-white mb-1.5">Google-style Messages</h3>
            <p className="text-xs text-slate-400 max-w-xs mb-5 leading-relaxed">
              Select a conversation from the left or start a new chat. Everything stays right here on one page and saves to Firebase &amp; Google Sheets.
            </p>
            <button
              type="button"
              onClick={() => setIsNewChatOpen(true)}
              className="px-5 py-2.5 bg-[#1a73e8] hover:bg-[#1b66c9] text-white text-xs font-semibold rounded-full flex items-center gap-2 transition-colors"
            >
              <MessageSquarePlus className="w-4 h-4" />
              <span>Start chat</span>
            </button>
          </div>
        )}
      </section>

      {/* ================= RIGHT IN-PAGE DETAILS DRAWER (NO PROFILE NAVIGATION) ================= */}
      {showDetailsDrawer && partnerUser && activeConversationId && (
        <aside className="w-72 border-l border-slate-800/70 bg-[#111726] hidden lg:flex flex-col shrink-0">
          <div className="px-4 py-3.5 border-b border-slate-800/70 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Details</h3>
            <button
              type="button"
              onClick={() => setShowDetailsDrawer(false)}
              className="p-1.5 text-slate-400 hover:text-white rounded-full hover:bg-slate-800/70"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 overflow-y-auto space-y-5">
            <div className="text-center">
              {partnerUser.avatarUrl ? (
                <img
                  src={partnerUser.avatarUrl}
                  alt={partnerUser.fullName}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-full object-cover mx-auto mb-2.5"
                />
              ) : (
                <div
                  className={`w-16 h-16 rounded-full flex items-center justify-center text-xl font-semibold mx-auto mb-2.5 ${getAvatarTone(
                    partnerUser.id
                  )}`}
                >
                  {partnerUser.fullName.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="text-sm font-semibold text-white">{partnerUser.fullName}</div>
              <div className="text-xs text-[#8ab4f8] mt-0.5">{partnerUser.nickName}</div>
              {partnerUser.bio && (
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">{partnerUser.bio}</p>
              )}
            </div>

            <div className="pt-4 border-t border-slate-800/70 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-400">
                <span>Messages in thread</span>
                <span className="text-white font-medium tabular-nums">{messages.length}</span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>Cloud sync</span>
                <span className="text-emerald-400 font-medium">Firebase + Sheets</span>
              </div>
            </div>

            {sharedMediaMessages.length > 0 && (
              <div className="pt-4 border-t border-slate-800/70">
                <div className="text-xs font-semibold text-slate-200 mb-2.5">
                  Shared photos ({sharedMediaMessages.length})
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {sharedMediaMessages.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setLightboxImage(m.mediaUrl || null)}
                      className="aspect-square rounded-lg overflow-hidden bg-slate-900"
                    >
                      <img
                        src={m.mediaUrl}
                        alt="Shared attachment"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover hover:opacity-90"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>
      )}

      {/* ================= IN-PAGE IMAGE LIGHTBOX ================= */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute top-4 right-4 p-2.5 bg-slate-900/80 text-white rounded-full hover:bg-slate-800"
            aria-label="Close image preview"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Full size preview"
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[85vh] rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};

