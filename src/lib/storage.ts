import { Chat, Message, MessageReplyPreview, Spark, SparkPreview } from "@/types/index";
import { SEED_SPARKS } from "./constants";
import { emitRealtimeEvent } from "./realtime";
import { doc, setDoc } from "firebase/firestore";
import { db } from "./firebase";

const SPARKS_KEY = "sparks_posts_v1";
const SAVES_KEY = "sparks_saved_ids_v1";
const CHATS_KEY = "sparks_chats_v1";
const MESSAGES_KEY = "sparks_messages_v1";
const OFFLINE_QUEUE_KEY = "sparks_offline_queue_v1";
const DRAFT_PREFIX = "sparks_template_draft_";

const MAX_MESSAGE_LENGTH = 2000;
const RATE_LIMIT_PER_MIN = 30;
const rateLimitBuckets = new Map<string, number[]>();

export function buildOneToOneChatId(entryA: string, entryB: string): string {
  const a = entryA.trim().toUpperCase();
  const b = entryB.trim().toUpperCase();
  if (!a || !b) {
    throw new Error("Both participants must have valid Entry Numbers.");
  }
  if (a === b) {
    throw new Error("Cannot open a direct chat with yourself.");
  }
  return [a, b].sort().join("_");
}

export function enforceOneToOneChat(participants: string[]): string[] {
  const unique = Array.from(
    new Set(participants.map((p) => p.trim().toUpperCase()).filter(Boolean))
  );
  if (unique.length !== 2) {
    throw new Error("Only 1:1 direct messages are supported (group chats are disabled).");
  }
  return unique;
}

export function sanitizeMessageContent(raw: string): string {
  // Strip HTML tags and clamp to 2000 characters
  const stripped = raw.replace(/<[^>]*>/g, "").trim();
  return stripped.slice(0, MAX_MESSAGE_LENGTH);
}

export function checkChatRateLimit(chatId: string): boolean {
  const now = Date.now();
  const windowStart = now - 60_000;
  const prev = (rateLimitBuckets.get(chatId) || []).filter((ts) => ts > windowStart);
  if (prev.length >= RATE_LIMIT_PER_MIN) {
    rateLimitBuckets.set(chatId, prev);
    return false;
  }
  prev.push(now);
  rateLimitBuckets.set(chatId, prev);
  return true;
}

function notifyChatsUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("sparks:chats-updated"));
  }
}

export function loadSparks(): Spark[] {
  if (typeof window === "undefined") return SEED_SPARKS;
  try {
    const raw = localStorage.getItem(SPARKS_KEY);
    if (!raw) {
      localStorage.setItem(SPARKS_KEY, JSON.stringify(SEED_SPARKS));
      return SEED_SPARKS;
    }
    return JSON.parse(raw) as Spark[];
  } catch {
    return SEED_SPARKS;
  }
}

export function saveSparks(sparks: Spark[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(SPARKS_KEY, JSON.stringify(sparks));
}

export function addSpark(
  sparkInput: Omit<
    Spark,
    "id" | "likes" | "commentsCount" | "sharesCount" | "savesCount" | "createdAt" | "updatedAt"
  >
): Spark {
  const now = new Date().toISOString();
  const newSpark: Spark = {
    ...sparkInput,
    id: `spark-${Date.now()}`,
    likes: [],
    commentsCount: 0,
    sharesCount: 0,
    savesCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  const current = loadSparks();
  const updated = [newSpark, ...current];
  saveSparks(updated);
  return newSpark;
}

export function toggleSparkLike(sparkId: string, entryNumber: string): Spark[] {
  const sparks = loadSparks();
  const updated = sparks.map((spark) => {
    if (spark.id !== sparkId) return spark;
    const alreadyLiked = spark.likes.includes(entryNumber);
    const likes = alreadyLiked
      ? spark.likes.filter((id) => id !== entryNumber)
      : [...spark.likes, entryNumber];
    return { ...spark, likes, updatedAt: new Date().toISOString() };
  });
  saveSparks(updated);
  return updated;
}

export function loadSavedSparkIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(SAVES_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function toggleSavedSpark(sparkId: string): string[] {
  const saved = loadSavedSparkIds();
  const next = saved.includes(sparkId)
    ? saved.filter((id) => id !== sparkId)
    : [...saved, sparkId];
  if (typeof window !== "undefined") {
    localStorage.setItem(SAVES_KEY, JSON.stringify(next));
  }
  return next;
}

export function saveTemplateDraft(
  templateId: string,
  draft: { category: string; title: string; answers: Record<string, string> }
): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(`${DRAFT_PREFIX}${templateId}`, JSON.stringify(draft));
}

export function loadTemplateDraft(templateId: string): {
  category: string;
  title: string;
  answers: Record<string, string>;
} | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(`${DRAFT_PREFIX}${templateId}`);
    return raw
      ? (JSON.parse(raw) as {
          category: string;
          title: string;
          answers: Record<string, string>;
        })
      : null;
  } catch {
    return null;
  }
}

export function loadChats(): Chat[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CHATS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Chat[]) : [];
    return parsed.sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  } catch {
    return [];
  }
}

function saveChatsList(chats: Chat[]): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(CHATS_KEY, JSON.stringify(chats));
  notifyChatsUpdated();
}

export function loadMessages(chatId: string): Message[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(MESSAGES_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, Message[]>) : {};
    return all[chatId] || [];
  } catch {
    return [];
  }
}

function saveChatMessages(chatId: string, messages: Message[]): void {
  if (typeof window === "undefined") return;
  const raw = localStorage.getItem(MESSAGES_KEY);
  const all = raw ? (JSON.parse(raw) as Record<string, Message[]>) : {};
  all[chatId] = messages;
  localStorage.setItem(MESSAGES_KEY, JSON.stringify(all));
}

function syncChatToFirestore(chat: Chat, message?: Message): void {
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  try {
    void setDoc(doc(db, "chats", chat.id), chat, { merge: true }).catch(() => {});
    if (message) {
      const cleanMsg = { ...message };
      delete cleanMsg.pending;
      void setDoc(doc(db, "messages", message.id), cleanMsg, { merge: true }).catch(
        () => {}
      );
    }
  } catch {
    // Ignore when offline or rules restrict
  }
}

export function openOrCreateDirectChat(params: {
  currentUserEntry: string;
  currentUserName: string;
  targetEntry: string;
  targetName: string;
  spark?: Spark | SparkPreview;
  initialMessage?: string;
}): Chat {
  const {
    currentUserEntry,
    currentUserName,
    targetEntry,
    targetName,
    spark,
    initialMessage,
  } = params;

  const participants = enforceOneToOneChat([currentUserEntry, targetEntry]);
  const chatId = buildOneToOneChatId(participants[0], participants[1]);
  const chats = loadChats();
  const now = new Date().toISOString();

  const existing = chats.find((c) => c.id === chatId);
  const sparkPreview: SparkPreview | undefined = spark
    ? {
        id: spark.id,
        title: spark.title,
        category: spark.category,
        authorName: spark.authorName,
      }
    : undefined;

  if (existing) {
    if (sparkPreview && initialMessage) {
      appendChatMessage({
        chatId: existing.id,
        senderEntryNumber: currentUserEntry,
        senderName: currentUserName,
        content: initialMessage,
        sharedSpark: sparkPreview,
      });
    } else if (sparkPreview && (!existing.referencedSpark || existing.referencedSpark.id !== sparkPreview.id)) {
      const updatedChats = chats.map((c) =>
        c.id === chatId ? { ...c, referencedSpark: sparkPreview, updatedAt: now } : c
      );
      saveChatsList(updatedChats);
      return { ...existing, referencedSpark: sparkPreview, updatedAt: now };
    }
    return loadChats().find((c) => c.id === chatId) || existing;
  }

  // If no initial message was provided, open the direct chat cleanly without sending any automatic sample message
  if (!initialMessage) {
    const newChat: Chat = {
      id: chatId,
      participants,
      participantNames: {
        [currentUserEntry]: currentUserName,
        [targetEntry]: targetName,
      },
      participantAvatars: {},
      lastMessage: {
        content: sparkPreview ? `Conversation about "${sparkPreview.title}"` : "No messages yet",
        senderEntryNumber: "",
        timestamp: now,
        readBy: [currentUserEntry],
      },
      unreadCount: {
        [currentUserEntry]: 0,
        [targetEntry]: 0,
      },
      referencedSpark: sparkPreview,
      updatedAt: now,
    };

    saveChatsList([newChat, ...chats]);
    saveChatMessages(chatId, []);
    syncChatToFirestore(newChat);
    return newChat;
  }

  const firstMsg: Message = {
    id: `msg-${Date.now()}`,
    chatId,
    senderEntryNumber: currentUserEntry,
    senderName: currentUserName,
    content: sanitizeMessageContent(initialMessage),
    sharedSpark: sparkPreview,
    readBy: [currentUserEntry],
    createdAt: now,
  };

  const newChat: Chat = {
    id: chatId,
    participants,
    participantNames: {
      [currentUserEntry]: currentUserName,
      [targetEntry]: targetName,
    },
    participantAvatars: {},
    lastMessage: {
      content: firstMsg.content,
      senderEntryNumber: currentUserEntry,
      timestamp: now,
      readBy: [currentUserEntry],
    },
    unreadCount: {
      [currentUserEntry]: 0,
      [targetEntry]: 1,
    },
    referencedSpark: sparkPreview,
    updatedAt: now,
  };

  saveChatsList([newChat, ...chats]);
  saveChatMessages(chatId, [firstMsg]);
  syncChatToFirestore(newChat, firstMsg);
  emitRealtimeEvent({ type: "message:new", chatId, message: firstMsg });
  return newChat;
}

export function deleteChat(chatId: string): void {
  if (typeof window === "undefined") return;
  const chats = loadChats().filter((c) => c.id !== chatId);
  saveChatsList(chats);

  const raw = localStorage.getItem(MESSAGES_KEY);
  if (raw) {
    try {
      const all = JSON.parse(raw) as Record<string, Message[]>;
      delete all[chatId];
      localStorage.setItem(MESSAGES_KEY, JSON.stringify(all));
    } catch {
      // Ignore parse errors
    }
  }
  notifyChatsUpdated();
}

export function deleteMessage(chatId: string, messageId: string): Message[] {
  const msgs = loadMessages(chatId).filter((m) => m.id !== messageId);
  saveChatMessages(chatId, msgs);

  // Update last message in chat list
  const chats = loadChats();
  const target = chats.find((c) => c.id === chatId);
  if (target) {
    const last = msgs[msgs.length - 1];
    const updatedChats = chats.map((c) =>
      c.id === chatId
        ? {
            ...c,
            lastMessage: {
              content: last ? last.content || "Media / Spark" : "No messages left",
              senderEntryNumber: last ? last.senderEntryNumber : "",
              timestamp: last ? last.createdAt : c.updatedAt,
              readBy: last ? last.readBy : [],
            },
          }
        : c
    );
    saveChatsList(updatedChats);
  }

  return msgs;
}

export function startOrOpenSparkChat(params: {
  currentUserEntry: string;
  currentUserName: string;
  spark: Spark;
}): Chat {
  return openOrCreateDirectChat({
    currentUserEntry: params.currentUserEntry,
    currentUserName: params.currentUserName,
    targetEntry: params.spark.authorEntryNumber,
    targetName: params.spark.authorName,
    spark: params.spark,
  });
}

export function markChatAsRead(chatId: string, entryNumber: string): void {
  const chats = loadChats();
  const target = chats.find((c) => c.id === chatId);
  if (!target) return;

  const updatedMsgs = loadMessages(chatId).map((m) =>
    m.readBy.includes(entryNumber)
      ? m
      : { ...m, readBy: [...m.readBy, entryNumber] }
  );
  saveChatMessages(chatId, updatedMsgs);

  const updatedChats = chats.map((c) => {
    if (c.id !== chatId) return c;
    const lastReadBy = c.lastMessage.readBy.includes(entryNumber)
      ? c.lastMessage.readBy
      : [...c.lastMessage.readBy, entryNumber];
    return {
      ...c,
      lastMessage: { ...c.lastMessage, readBy: lastReadBy },
      unreadCount: { ...c.unreadCount, [entryNumber]: 0 },
    };
  });
  saveChatsList(updatedChats);
  emitRealtimeEvent({ type: "message:read", chatId, readBy: entryNumber });
}

function queueOfflineMessage(message: Message): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    const queue = raw ? (JSON.parse(raw) as Message[]) : [];
    queue.push(message);
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore storage quota errors
  }
}

export function flushOfflineQueue(): number {
  if (typeof window === "undefined" || !navigator.onLine) return 0;
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    const queue = raw ? (JSON.parse(raw) as Message[]) : [];
    if (queue.length === 0) return 0;

    const chats = loadChats();
    for (const queued of queue) {
      const msgs = loadMessages(queued.chatId).map((m) =>
        m.id === queued.id ? { ...m, pending: false } : m
      );
      saveChatMessages(queued.chatId, msgs);
      const chat = chats.find((c) => c.id === queued.chatId);
      if (chat) {
        syncChatToFirestore(chat, { ...queued, pending: false });
      }
      emitRealtimeEvent({
        type: "message:new",
        chatId: queued.chatId,
        message: { ...queued, pending: false },
      });
    }
    localStorage.removeItem(OFFLINE_QUEUE_KEY);
    return queue.length;
  } catch {
    return 0;
  }
}

export function appendChatMessage(params: {
  chatId: string;
  senderEntryNumber: string;
  senderName: string;
  content: string;
  mediaUrl?: string;
  mediaType?: "image" | "video";
  sharedSpark?: SparkPreview;
  replyTo?: MessageReplyPreview;
}): Message[] {
  const {
    chatId,
    senderEntryNumber,
    senderName,
    content,
    mediaUrl,
    mediaType,
    sharedSpark,
    replyTo,
  } = params;

  if (!checkChatRateLimit(chatId)) {
    throw new Error("Rate limit reached (30 messages/minute). Please wait a moment.");
  }

  const cleanContent = sanitizeMessageContent(content);
  if (!cleanContent && !mediaUrl && !sharedSpark) {
    return loadMessages(chatId);
  }

  const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
  const now = new Date().toISOString();
  const newMsg: Message = {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    chatId,
    senderEntryNumber,
    senderName,
    content: cleanContent,
    mediaUrl,
    mediaType,
    sharedSpark,
    replyTo,
    pending: isOffline,
    readBy: [senderEntryNumber],
    createdAt: now,
  };

  const nextMsgs = [...loadMessages(chatId), newMsg];
  saveChatMessages(chatId, nextMsgs);

  const previewText =
    cleanContent ||
    (mediaType === "video"
      ? "Sent a video"
      : mediaType === "image"
      ? "Sent an image"
      : sharedSpark
      ? `Shared Spark: ${sharedSpark.title}`
      : "");

  let updatedChat: Chat | null = null;
  const chats = loadChats().map((c) => {
    if (c.id !== chatId) return c;
    const next: Chat = {
      ...c,
      lastMessage: {
        content: previewText,
        senderEntryNumber,
        timestamp: now,
        readBy: [senderEntryNumber],
      },
      updatedAt: now,
    };
    updatedChat = next;
    return next;
  });
  saveChatsList(chats);

  if (isOffline) {
    queueOfflineMessage(newMsg);
  } else {
    if (updatedChat) {
      syncChatToFirestore(updatedChat, newMsg);
    }
    emitRealtimeEvent({ type: "message:new", chatId, message: newMsg });
  }

  return nextMsgs;
}
