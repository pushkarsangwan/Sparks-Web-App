export interface User {
  entryNumber: string;
  name: string;
  avatarUrl?: string;
  batch?: string;
  department?: string;
  stats: { postsCount: number; followersCount: number; followingCount: number };
  createdAt: string;
  updatedAt: string;
}

export interface Spark {
  id: string;
  authorEntryNumber: string;
  authorName: string;
  authorAvatarUrl?: string;
  category: string;
  title: string;
  body: string;
  mediaUrls: string[];
  mediaTypes: ('image' | 'video')[];
  tags: string[];
  likes: string[];
  commentsCount: number;
  sharesCount: number;
  savesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Comment {
  id: string;
  sparkId: string;
  authorEntryNumber: string;
  authorName: string;
  authorAvatarUrl?: string;
  content: string;
  likes: string[];
  createdAt: string;
}

export interface SparkPreview {
  id: string;
  title: string;
  category: string;
  authorName: string;
}

export interface Chat {
  id: string;
  participants: string[];
  participantNames: Record<string, string>;
  participantAvatars: Record<string, string>;
  lastMessage: { content: string; senderEntryNumber: string; timestamp: string; readBy: string[] };
  unreadCount: Record<string, number>;
  referencedSpark?: SparkPreview;
  updatedAt: string;
}

export interface MessageReplyPreview {
  id: string;
  senderName: string;
  content: string;
}

export interface Message {
  id: string;
  chatId: string;
  senderEntryNumber: string;
  senderName: string;
  content: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  sharedSpark?: SparkPreview;
  replyTo?: MessageReplyPreview;
  pending?: boolean;
  readBy: string[];
  createdAt: string;
}

export interface Notification {
  id: string;
  recipientEntryNumber: string;
  type: 'like' | 'comment' | 'follow' | 'message' | 'mention';
  actorEntryNumber: string;
  actorName: string;
  actorAvatarUrl?: string;
  sparkId?: string;
  commentId?: string;
  chatId?: string;
  read: boolean;
  createdAt: string;
}

export interface Session {
  name: string;
  entryNumber: string;
  avatarUrl?: string;
  password?: string;
  joinedAt: string;
  lastLogin: string;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  order: number;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  fields: string[];
  icon: string;
}
