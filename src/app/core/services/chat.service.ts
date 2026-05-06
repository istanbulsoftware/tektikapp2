import { Injectable, NgZone } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { environment } from 'src/environments/environment';
import { AuthService } from './auth.service';

export interface ChatConversation {
  id: string;
  type: 'direct' | 'group' | 'channel';
  title: string;
  unreadCount: number;
  lastMessageText?: string;
  lastMessageAt?: string;
  lastMessage?: {
    text?: string;
    createdAt?: string;
  };
  avatarUrl?: string;
  members?: Array<{
    userId: string;
    fullName?: string;
    email?: string;
    role?: string;
    joinedAt?: string;
    lastReadAt?: string | null;
  }>;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName?: string;
  text: string;
  createdAt: string;
  editedAt?: string | null;
}

@Injectable({ providedIn: 'root' })
export class ChatService {
  private socket: Socket | null = null;
  private readonly apiBaseUrl = environment.apiBaseUrl;
  private readonly messageListeners: Array<(payload: ChatMessage) => void> = [];
  private readonly typingListeners: Array<(payload: { conversationId: string; userId: string; isTyping: boolean }) => void> = [];
  private readonly conversationsState$ = new BehaviorSubject<ChatConversation[]>([]);
  private readonly unreadCountState$ = new BehaviorSubject<number>(0);
  private readonly joinedConversationIds = new Set<string>();
  private readonly openedConversationIds = new Set<string>();
  private socketEventsBound = false;

  constructor(
    private readonly http: HttpClient,
    private readonly auth: AuthService,
    private readonly ngZone: NgZone
  ) {}

  connect(): void {
    const token = this.auth.getAccessToken();
    if (!token) return;
    if (this.socket?.connected) {
      this.bindSocketEvents();
      return;
    }

    const origin = new URL(this.apiBaseUrl).origin;
    this.socket = io(origin, {
      auth: { token },
      transports: ['websocket']
    });
    this.bindSocketEvents();
  }

  disconnect(): void {
    this.socket?.disconnect();
    this.socket = null;
    this.socketEventsBound = false;
    this.joinedConversationIds.clear();
    this.openedConversationIds.clear();
    this.conversationsState$.next([]);
    this.unreadCountState$.next(0);
  }

  get unreadCountChanges() {
    return this.unreadCountState$.asObservable();
  }

  get conversationChanges() {
    return this.conversationsState$.asObservable();
  }

  onMessage(callback: (payload: ChatMessage) => void): () => void {
    this.messageListeners.push(callback);
    return () => {
      const index = this.messageListeners.indexOf(callback);
      if (index >= 0) {
        this.messageListeners.splice(index, 1);
      }
    };
  }

  onTyping(callback: (payload: { conversationId: string; userId: string; isTyping: boolean }) => void): () => void {
    this.typingListeners.push(callback);
    return () => {
      const index = this.typingListeners.indexOf(callback);
      if (index >= 0) {
        this.typingListeners.splice(index, 1);
      }
    };
  }

  joinConversation(conversationId: string): void {
    if (!conversationId) return;
    this.joinedConversationIds.add(conversationId);
    this.socket?.emit('chat:conversation:join', conversationId);
  }

  leaveConversation(conversationId: string): void {
    if (!conversationId) return;
    this.joinedConversationIds.delete(conversationId);
    this.openedConversationIds.delete(conversationId);
    this.socket?.emit('chat:conversation:leave', conversationId);
  }

  setConversationOpened(conversationId: string, isOpened: boolean): void {
    if (!conversationId) return;
    if (isOpened) {
      this.openedConversationIds.add(conversationId);
      return;
    }
    this.openedConversationIds.delete(conversationId);
  }

  startTyping(conversationId: string): void {
    this.socket?.emit('chat:typing:start', { conversationId });
  }

  stopTyping(conversationId: string): void {
    this.socket?.emit('chat:typing:stop', { conversationId });
  }

  async getOrCreateDirectConversation(userId: string): Promise<ChatConversation> {
    return firstValueFrom(
      this.http.post<ChatConversation>(`${this.apiBaseUrl}/chat/conversations/direct/${userId}`, {})
    );
  }

  async loadConversations(): Promise<ChatConversation[]> {
    const res = await firstValueFrom(
      this.http.get<{ items: ChatConversation[] }>(`${this.apiBaseUrl}/chat/conversations`)
    );
    const items = this.sortConversations((res.items ?? []).map((item: any) => this.normalizeConversation(item)));

    items.forEach((item) => {
      if (item?.id) {
        this.joinConversation(item.id);
      }
    });

    this.setConversationsState(items);
    return items;
  }

  async getUnreadCount(): Promise<number> {
    return this.syncUnreadCount();
  }

  async syncUnreadCount(): Promise<number> {
    const items = await this.loadConversations();
    return items.reduce((sum, item) => sum + (Number(item.unreadCount) || 0), 0);
  }

  async loadMessages(conversationId: string, q = ''): Promise<ChatMessage[]> {
    const search = q.trim() ? `&q=${encodeURIComponent(q.trim())}` : '';
    const res = await firstValueFrom(
      this.http.get<{ items: ChatMessage[] }>(
        `${this.apiBaseUrl}/chat/conversations/${conversationId}/messages?limit=80${search}`
      )
    );
    return res.items ?? [];
  }

  async sendMessage(conversationId: string, text: string, replyToMessageId?: string): Promise<ChatMessage> {
    return firstValueFrom(
      this.http.post<ChatMessage>(`${this.apiBaseUrl}/chat/conversations/${conversationId}/messages`, {
        text,
        replyToMessageId
      })
    );
  }

  async editMessage(messageId: string, text: string): Promise<ChatMessage> {
    return firstValueFrom(this.http.patch<ChatMessage>(`${this.apiBaseUrl}/chat/messages/${messageId}`, { text }));
  }

  async deleteMessage(messageId: string, mode: 'self' | 'everyone'): Promise<void> {
    await firstValueFrom(this.http.delete(`${this.apiBaseUrl}/chat/messages/${messageId}`, { body: { mode } }));
  }

  async forwardMessage(messageId: string, targetConversationId: string): Promise<void> {
    await firstValueFrom(
      this.http.post(`${this.apiBaseUrl}/chat/messages/${messageId}/forward`, { targetConversationId })
    );
  }

  async pinMessage(conversationId: string, messageId: string): Promise<void> {
    await firstValueFrom(this.http.post(`${this.apiBaseUrl}/chat/conversations/${conversationId}/pin/${messageId}`, {}));
  }

  async unpinMessage(conversationId: string, messageId: string): Promise<void> {
    await firstValueFrom(this.http.delete(`${this.apiBaseUrl}/chat/conversations/${conversationId}/pin/${messageId}`));
  }

  async markRead(conversationId: string, messageId: string): Promise<void> {
    await firstValueFrom(this.http.post(`${this.apiBaseUrl}/chat/conversations/${conversationId}/read`, { messageId }));
    const items = this.conversationsState$.value;
    const index = items.findIndex((item) => item.id === conversationId);
    if (index >= 0) {
      const next = [...items];
      next[index] = {
        ...next[index],
        unreadCount: 0
      };
      this.setConversationsState(this.sortConversations(next));
      return;
    }
    await this.syncUnreadCount();
  }

  async setPresence(status: 'online' | 'offline' | 'busy'): Promise<void> {
    await firstValueFrom(this.http.post(`${this.apiBaseUrl}/chat/presence`, { status }));
  }

  private bindSocketEvents(): void {
    if (!this.socket || this.socketEventsBound) return;
    this.socketEventsBound = true;

    this.socket.on('chat:message:new', (payload: ChatMessage) => {
      this.ngZone.run(() => {
        const currentUserId = this.auth.currentMe?.user?.id ?? '';
        const isOwnMessage = !!currentUserId && payload.senderId === currentUserId;
        const isActiveConversation = this.openedConversationIds.has(payload.conversationId);
        this.applyIncomingMessageToState(payload, isOwnMessage, isActiveConversation);

        this.messageListeners.forEach((listener) => listener(payload));
      });
    });

    this.socket.on('chat:typing', (payload: { conversationId: string; userId: string; isTyping: boolean }) => {
      this.ngZone.run(() => {
        this.typingListeners.forEach((listener) => listener(payload));
      });
    });
  }

  private normalizeConversation(item: any): ChatConversation {
    return {
      ...item,
      unreadCount: Number(item?.unreadCount ?? item?.unread ?? item?.unreadMessages ?? 0) || 0,
      lastMessageText:
        (item?.lastMessageText && String(item.lastMessageText)) ||
        (item?.lastMessage?.text && String(item.lastMessage.text)) ||
        '',
      lastMessageAt:
        (item?.lastMessageAt && String(item.lastMessageAt)) ||
        (item?.lastMessage?.createdAt && String(item.lastMessage.createdAt)) ||
        ''
    };
  }

  private setConversationsState(items: ChatConversation[]): void {
    this.conversationsState$.next(items);
    this.unreadCountState$.next(
      items.reduce((sum, item) => sum + (Number(item.unreadCount) || 0), 0)
    );
  }

  private sortConversations(items: ChatConversation[]): ChatConversation[] {
    return [...items].sort((a: any, b: any) => {
      const aTime = new Date(a?.lastMessage?.createdAt || a?.lastMessageAt || 0).getTime();
      const bTime = new Date(b?.lastMessage?.createdAt || b?.lastMessageAt || 0).getTime();
      return bTime - aTime;
    });
  }

  private applyIncomingMessageToState(payload: ChatMessage, isOwnMessage: boolean, isActiveConversation: boolean): void {
    const items = this.conversationsState$.value;
    const index = items.findIndex((item) => item.id === payload.conversationId);

    if (index < 0) {
      void this.loadConversations();
      return;
    }

    const next = [...items];
    const current = next[index];
    next[index] = {
      ...current,
      lastMessage: {
        ...(current as any).lastMessage,
        text: payload.text || (current as any)?.lastMessage?.text || '',
        createdAt: payload.createdAt || (current as any)?.lastMessage?.createdAt || ''
      },
      lastMessageText: payload.text || current.lastMessageText || '',
      lastMessageAt: payload.createdAt || current.lastMessageAt || '',
      unreadCount: !isOwnMessage && !isActiveConversation ? Number(current.unreadCount || 0) + 1 : Number(current.unreadCount || 0)
    };

    this.setConversationsState(this.sortConversations(next));
  }
}
