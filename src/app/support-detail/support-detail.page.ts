import { Component } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { SupportAttachment, SupportStatus, SupportTicket } from '../core/models/support.models';
import { AlertService } from '../core/services/alert.service';
import { SupportService } from '../core/services/support.service';

@Component({
  selector: 'app-support-detail',
  templateUrl: './support-detail.page.html',
  styleUrls: ['./support-detail.page.scss'],
  standalone: false,
})
export class SupportDetailPage {
  ticket: SupportTicket | null = null;
  isLoading = false;
  isSending = false;
  replyText = '';
  replyAttachments: SupportAttachment[] = [];

  constructor(
    private readonly route: ActivatedRoute,
    private readonly supportService: SupportService,
    private readonly alertService: AlertService,
  ) {}

  async ionViewWillEnter(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      await this.alertService.error('Destek kaydi bulunamadi.');
      return;
    }
    await this.loadTicket(id);
  }

  statusLabel(status: SupportStatus): string {
    const map: Record<SupportStatus, string> = {
      open: 'Acik',
      in_progress: 'İşlemde',
      waiting_user: 'Cevabiniz Bekleniyor',
      resolved: 'Cozuldu',
      closed: 'Kapatildi',
    };
    return map[status];
  }

  async sendReply(): Promise<void> {
    if (!this.ticket || !this.replyText.trim()) {
      return;
    }

    this.isSending = true;
    try {
      this.ticket = await firstValueFrom(
        this.supportService.addMessage(this.ticket._id, {
          message: this.replyText.trim(),
          attachments: this.replyAttachments,
        })
      );
      this.replyText = '';
      this.replyAttachments = [];
      await this.alertService.success('Mesajiniz gönderildi.');
    } catch (error: any) {
      const message = error?.error?.message || 'Mesaj gönderilemedi.';
      await this.alertService.error(message);
    } finally {
      this.isSending = false;
    }
  }

  async setStatus(status: SupportStatus): Promise<void> {
    if (!this.ticket) {
      return;
    }

    try {
      this.ticket = await firstValueFrom(this.supportService.updateStatus(this.ticket._id, status));
      await this.alertService.success('Kayit durumu guncellendi.');
    } catch (error: any) {
      const message = error?.error?.message || 'Durum guncellenemedi.';
      await this.alertService.error(message);
    }
  }

  async onReplyFilesSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    if (!files.length) {
      return;
    }

    if (this.replyAttachments.length + files.length > 5) {
      await this.alertService.warning('En fazla 5 gorsel ekleyebilirsiniz.');
      input.value = '';
      return;
    }

    try {
      for (const file of files) {
        if (!file.type.startsWith('image/')) {
          await this.alertService.warning('Sadece gorsel dosyasi yukleyebilirsiniz.');
          continue;
        }
        if (file.size > 5 * 1024 * 1024) {
          await this.alertService.warning(`"${file.name}" 5 MB sinirini asiyor.`);
          continue;
        }

        const dataUrl = await this.readFileAsDataUrl(file);
        this.replyAttachments.push({
          url: dataUrl,
          name: file.name,
        });
      }
    } finally {
      input.value = '';
    }
  }

  removeReplyAttachment(index: number): void {
    this.replyAttachments.splice(index, 1);
  }

  private async loadTicket(id: string): Promise<void> {
    this.isLoading = true;
    try {
      this.ticket = await firstValueFrom(this.supportService.getTicket(id));
    } catch (error: any) {
      const message = error?.error?.message || 'Destek kaydi alinamadi.';
      await this.alertService.error(message);
      this.ticket = null;
    } finally {
      this.isLoading = false;
    }
  }

  private readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('file_read_error'));
      reader.readAsDataURL(file);
    });
  }
}

