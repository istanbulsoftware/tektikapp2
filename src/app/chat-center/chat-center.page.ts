import { Component, OnDestroy, OnInit } from '@angular/core';
import { AlertController } from '@ionic/angular';
import { Router } from '@angular/router';
import { ChatConversation, ChatService } from '../core/services/chat.service';
import { AuthService } from '../core/services/auth.service';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-chat-center',
  standalone: false,
  templateUrl: './chat-center.page.html',
  styleUrls: ['./chat-center.page.scss']
})
export class ChatCenterPage implements OnInit, OnDestroy {
  conversations: ChatConversation[] = [];
  totalUnread = 0;
  search = '';
  private readonly subscriptions: Subscription[] = [];

  constructor(
    public readonly chat: ChatService,
    private readonly authService: AuthService,
    private readonly router: Router,
    private readonly alertCtrl: AlertController
  ) {}

  async ngOnInit(): Promise<void> {
    try {
      await this.authService.loadMe();
      this.chat.connect();
      await this.chat.setPresence('online');
      this.subscriptions.push(
        this.chat.conversationChanges.subscribe((items) => {
          this.conversations = items;
        }),
        this.chat.unreadCountChanges.subscribe((count) => {
          this.totalUnread = count;
        })
      );
      await this.loadConversations();
    } catch {
      await this.showAlert('Hata', 'Mesajlasma ekrani acilamadi.');
    }
  }

  ngOnDestroy(): void {
    this.subscriptions.forEach((subscription) => subscription.unsubscribe());
    void this.chat.setPresence('offline');
  }

  async loadConversations(): Promise<void> {
    await this.chat.loadConversations();
  }

  async openConversation(item: ChatConversation): Promise<void> {
    await this.router.navigate(['/tabs/chat-thread', item.id]);
  }

  get filteredConversations(): ChatConversation[] {
    const query = this.search.trim().toLocaleLowerCase('tr-TR');
    if (!query) {
      return this.conversations;
    }

    return this.conversations.filter((conv) => {
      const title = this.getConversationTitle(conv).toLocaleLowerCase('tr-TR');
      const preview = this.getConversationPreview(conv).toLocaleLowerCase('tr-TR');
      return title.includes(query) || preview.includes(query);
    });
  }

  getConversationTitle(conv: ChatConversation): string {
    const explicitTitle = (conv.title || '').trim();
    if (explicitTitle) {
      return explicitTitle;
    }

    if (conv.type === 'direct') {
      const currentUserId = this.authService.currentMe?.user?.id ?? '';
      const otherMember = (conv.members ?? []).find((member) => member.userId !== currentUserId);
      const derivedTitle = otherMember?.fullName?.trim() || otherMember?.email?.trim() || '';
      if (derivedTitle) {
        return derivedTitle;
      }
      return 'Birebir Sohbet';
    }

    return 'Sohbet';
  }

  getConversationPreview(conv: ChatConversation): string {
    const dynamicValue =
      (conv as any)?.lastMessageText ||
      (conv as any)?.lastMessage?.text ||
      (conv as any)?.lastMessage ||
      '';
    return typeof dynamicValue === 'string' && dynamicValue.trim()
      ? dynamicValue.trim()
      : (conv.type === 'direct' ? 'Mesajlasmaya baslamak için dokunun' : 'Konusmaya baslamak için dokunun');
  }

  getConversationTime(conv: ChatConversation): string {
    const raw =
      (conv as any)?.lastMessageAt ||
      (conv as any)?.lastMessage?.createdAt ||
      '';
    if (!raw) return '';
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return '';

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const messageDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const diffDays = Math.round((today.getTime() - messageDay.getTime()) / 86400000);

    if (diffDays === 0) {
      return date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    }

    if (diffDays === 1) {
      return 'Dun';
    }

    if (date.getFullYear() === now.getFullYear()) {
      return date.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' });
    }

    return date.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: '2-digit' });
  }

  getAvatarInitials(value?: string): string {
    const source = (value || '').trim();
    if (!source) return '??';
    const parts = source.split(/\s+/).filter(Boolean).slice(0, 2);
    return parts.map((part) => part[0]?.toUpperCase() || '').join('') || '??';
  }

  private async showAlert(header: string, message: string): Promise<void> {
    const alert = await this.alertCtrl.create({ header, message, buttons: ['Tamam'] });
    await alert.present();
  }
}

