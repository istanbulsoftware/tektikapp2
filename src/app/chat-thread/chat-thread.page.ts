import { AfterViewChecked, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { AlertController } from '@ionic/angular';
import { ActivatedRoute, Router } from '@angular/router';
import { ChatConversation, ChatMessage, ChatService } from '../core/services/chat.service';
import { AuthService } from '../core/services/auth.service';

@Component({
  selector: 'app-chat-thread',
  standalone: false,
  templateUrl: './chat-thread.page.html',
  styleUrls: ['./chat-thread.page.scss']
})
export class ChatThreadPage implements OnInit, OnDestroy, AfterViewChecked {
  @ViewChild('messagesContainer') messagesContainer?: ElementRef<HTMLDivElement>;

  selected: ChatConversation | null = null;
  allMessages: ChatMessage[] = [];
  visibleMessages: ChatMessage[] = [];
  draft = '';
  typingText = '';
  currentUserId = '';
  conversationId = '';

  readonly pageSize = 10;
  visibleCount = 10;
  private pendingScrollToBottom = false;
  isLoadingOlder = false;
  private detachMessageListener: (() => void) | null = null;
  private detachTypingListener: (() => void) | null = null;
  private pendingRestoreScroll:
    | {
        previousHeight: number;
        previousTop: number;
      }
    | null = null;

  constructor(
    public readonly chat: ChatService,
    private readonly authService: AuthService,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly alertCtrl: AlertController
  ) {}

  async ngOnInit(): Promise<void> {
    try {
      const me = await this.authService.loadMe();
      this.currentUserId = me?.user?.id ?? '';
      this.chat.connect();
      await this.chat.setPresence('online');

      this.detachMessageListener = this.chat.onMessage((incoming) => {
        if (incoming.conversationId !== this.conversationId) return;
        this.upsertMessage(incoming);
        void this.chat.markRead(incoming.conversationId, incoming.id);
        this.pendingScrollToBottom = true;
      });

      this.detachTypingListener = this.chat.onTyping((evt) => {
        if (evt.conversationId === this.conversationId && evt.isTyping) {
          this.typingText = 'Yaziyor...';
          setTimeout(() => (this.typingText = ''), 1200);
        }
      });

      this.route.paramMap.subscribe((params) => {
        this.conversationId = params.get('conversationId') || '';
        if (this.conversationId) {
          void this.loadThread();
        }
      });
    } catch {
      await this.showAlert('Hata', 'Mesajlasma ekrani acilamadi.');
    }
  }

  ngOnDestroy(): void {
    this.detachMessageListener?.();
    this.detachTypingListener?.();
    this.detachMessageListener = null;
    this.detachTypingListener = null;
    if (this.conversationId) {
      this.chat.setConversationOpened(this.conversationId, false);
      this.chat.leaveConversation(this.conversationId);
    }
  }

  ngAfterViewChecked(): void {
    if (this.pendingRestoreScroll) {
      const el = this.messagesContainer?.nativeElement;
      if (el) {
        const { previousHeight, previousTop } = this.pendingRestoreScroll;
        el.scrollTop = el.scrollHeight - previousHeight + previousTop;
      }
      this.pendingRestoreScroll = null;
    }

    if (this.pendingScrollToBottom) {
      this.pendingScrollToBottom = false;
      this.scrollToBottom();
    }
  }

  async backToList(): Promise<void> {
    await this.router.navigate(['/tabs/chat']);
  }

  async send(): Promise<void> {
    if (!this.conversationId || !this.draft.trim()) return;
    try {
      const text = this.draft.trim();
      this.draft = '';
      await this.chat.sendMessage(this.conversationId, text);
      this.pendingScrollToBottom = true;
    } catch {
      await this.showAlert('Hata', 'Mesaj gönderilemedi.');
    }
  }

  hasOlderMessages(): boolean {
    return this.visibleMessages.length < this.allMessages.length;
  }

  showOlderMessages(): void {
    this.visibleCount += this.pageSize;
    this.visibleMessages = this.getTail(this.allMessages, this.visibleCount);
  }

  onMessagesScroll(): void {
    const el = this.messagesContainer?.nativeElement;
    if (!el || this.isLoadingOlder || !this.hasOlderMessages()) {
      return;
    }

    if (el.scrollTop > 56) {
      return;
    }

    this.isLoadingOlder = true;
    this.pendingRestoreScroll = {
      previousHeight: el.scrollHeight,
      previousTop: el.scrollTop
    };
    this.showOlderMessages();
    this.isLoadingOlder = false;
  }

  formatDateLabel(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' });
  }

  formatMessageTime(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  }

  shouldShowDateSeparator(index: number): boolean {
    if (index === 0) return true;
    const prev = this.visibleMessages[index - 1];
    const curr = this.visibleMessages[index];
    if (!prev || !curr) return false;
    const prevDay = new Date(prev.createdAt).toDateString();
    const currDay = new Date(curr.createdAt).toDateString();
    return prevDay !== currDay;
  }

  getMessageStatus(item: ChatMessage): string {
    const anyItem = item as any;
    if (anyItem.readAt || anyItem.isRead) return 'Okundu';
    if (anyItem.deliveredAt || anyItem.isDelivered) return 'Iletildi';
    return 'Gönderildi';
  }

  getMessageStatusIcon(item: ChatMessage): string {
    const anyItem = item as any;
    if (anyItem.readAt || anyItem.isRead) return 'checkmark-done-outline';
    if (anyItem.deliveredAt || anyItem.isDelivered) return 'checkmark-done-outline';
    return 'checkmark-outline';
  }

  getAvatarInitials(value?: string): string {
    const source = (value || '').trim();
    if (!source) return '??';
    const parts = source.split(/\s+/).filter(Boolean).slice(0, 2);
    return parts.map((part) => part[0]?.toUpperCase() || '').join('') || '??';
  }

  isOwnMessage(item: ChatMessage): boolean {
    return !!this.currentUserId && item.senderId === this.currentUserId;
  }

  getConversationTitle(conv: ChatConversation | null): string {
    if (!conv) return 'Sohbet';
    const explicitTitle = (conv.title || '').trim();
    if (explicitTitle) {
      return explicitTitle;
    }

    if (conv.type === 'direct') {
      const otherMember = (conv.members ?? []).find((member) => member.userId !== this.currentUserId);
      const derivedTitle = otherMember?.fullName?.trim() || otherMember?.email?.trim() || '';
      if (derivedTitle) {
        return derivedTitle;
      }
    }

    return 'Sohbet';
  }

  private async loadThread(): Promise<void> {
    const conversations = await this.chat.loadConversations();
    this.selected = conversations.find((x) => x.id === this.conversationId) || null;
    this.chat.joinConversation(this.conversationId);
    this.chat.setConversationOpened(this.conversationId, true);

    this.visibleCount = this.pageSize;
    this.allMessages = await this.chat.loadMessages(this.conversationId, '');
    this.visibleMessages = this.getTail(this.allMessages, this.visibleCount);

    const last = this.allMessages[this.allMessages.length - 1];
    if (last) await this.chat.markRead(this.conversationId, last.id);
    this.pendingScrollToBottom = true;
  }

  private getTail(items: ChatMessage[], count: number): ChatMessage[] {
    if (count >= items.length) return [...items];
    return items.slice(items.length - count);
  }

  private upsertMessage(message: ChatMessage): void {
    const existingIndex = this.allMessages.findIndex((item) => item.id === message.id);

    if (existingIndex >= 0) {
      const nextMessages = [...this.allMessages];
      nextMessages[existingIndex] = { ...nextMessages[existingIndex], ...message };
      this.allMessages = nextMessages;
    } else {
      this.allMessages = [...this.allMessages, message];
    }

    this.allMessages = [...this.allMessages].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    this.visibleMessages = this.getTail(this.allMessages, this.visibleCount);
  }

  private scrollToBottom(): void {
    const el = this.messagesContainer?.nativeElement;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }

  private async showAlert(header: string, message: string): Promise<void> {
    const alert = await this.alertCtrl.create({ header, message, buttons: ['Tamam'] });
    await alert.present();
  }
}

