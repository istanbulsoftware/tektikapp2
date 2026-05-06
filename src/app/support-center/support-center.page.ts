import { Component } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AppMode } from '../core/models/app-mode.models';
import {
  SupportAttachment,
  CreateSupportTicketPayload,
  SupportCategory,
  SupportPriority,
  SupportStatus,
  SupportTicket,
} from '../core/models/support.models';
import { AlertService } from '../core/services/alert.service';
import { ModeService } from '../core/services/mode.service';
import { ActiveOperationItem } from '../core/models/operation.models';
import { ActiveOperationsService } from '../core/services/active-operations.service';
import { SupportService } from '../core/services/support.service';

@Component({
  selector: 'app-support-center',
  templateUrl: './support-center.page.html',
  styleUrls: ['./support-center.page.scss'],
  standalone: false,
})
export class SupportCenterPage {
  isLoading = false;
  isSubmitting = false;
  isCreateOpen = false;
  selectedStatus: 'all' | SupportStatus = 'all';
  tickets: SupportTicket[] = [];
  createAttachments: SupportAttachment[] = [];
  activeOperations: ActiveOperationItem[] = [];
  contextSummary = '';
  supportContext: {
    operationType?: string;
    operationId?: string;
    title?: string;
    status?: string;
  } | null = null;

  categoryOptions: Array<{ id: SupportCategory; label: string }> = [
    { id: 'general', label: 'Genel' },
    { id: 'payment', label: 'Ödeme' },
    { id: 'technical', label: 'Teknik' },
    { id: 'account', label: 'Hesap' },
    { id: 'operation', label: 'Operasyon' },
  ];

  priorityOptions: Array<{ id: SupportPriority; label: string }> = [
    { id: 'low', label: 'Dusuk' },
    { id: 'normal', label: 'Normal' },
    { id: 'high', label: 'Yuksek' },
    { id: 'urgent', label: 'Acil' },
  ];

  form: {
    subject: string;
    category: SupportCategory;
    priority: SupportPriority;
    message: string;
  } = {
    subject: '',
    category: 'general',
    priority: 'normal',
    message: '',
  };

  constructor(
    private readonly route: ActivatedRoute,
    private readonly supportService: SupportService,
    private readonly modeService: ModeService,
    private readonly activeOperationsService: ActiveOperationsService,
    private readonly alertService: AlertService,
  ) {}

  async ionViewWillEnter(): Promise<void> {
    this.applySupportContextFromQuery();
    await this.loadActiveOperations();
    await this.loadTickets();
  }

  get filteredTickets(): SupportTicket[] {
    if (this.selectedStatus === 'all') {
      return this.tickets;
    }
    return this.tickets.filter((ticket) => ticket.status === this.selectedStatus);
  }

  get quickTemplates(): Array<{ label: string; subject: string; message: string; priority?: SupportPriority }> {
    const operationType = this.supportContext?.operationType;
    if (operationType === 'shipment') {
      return [
        { label: 'Kurye gecikti', subject: 'Kurye gecikmesi', message: 'Kurye planlanan sürede gelmedi. Gönderi için durum kontrolu talep ediyorum.', priority: 'high' },
        { label: 'Adres sorunu', subject: 'Kurye adres sorunu', message: 'Kurye teslimat veya adres konusunda sorun yasiyor. Operasyon destegi rica ediyorum.' },
        { label: 'Fiyat sorusu', subject: 'Kurye fiyatlandirma sorusu', message: 'Gönderi ucreti ile ilgili kontrol ve aciklama talep ediyorum.' },
      ];
    }

    if (operationType === 'taxi') {
      return [
        { label: 'Surucu gecikti', subject: 'Taksi surucusu gecikmesi', message: 'Surucu planlanan sürede ulasmadi. Mevcut yolculuk için destek rica ediyorum.', priority: 'high' },
        { label: 'Rota sorunu', subject: 'Taksi rota sorunu', message: 'Rota veya varis noktasi ile ilgili kontrol rica ediyorum.' },
        { label: 'Ödeme sorusu', subject: 'Taksi ödeme sorusu', message: 'Yolculuk ödeme detayi ile ilgili bilgi rica ediyorum.' },
      ];
    }

    if (operationType === 'tow') {
      return [
        { label: 'Ekip gecikti', subject: 'Yol yardim ekibi gecikmesi', message: 'Yol yardim ekibi planlanan sürede gelmedi. Acil durum kontrolu rica ediyorum.', priority: 'urgent' },
        { label: 'Araç durumu', subject: 'Yol yardim araç durumu sorusu', message: 'Araçin cekim süreciyle ilgili destek ve bilgilendirme rica ediyorum.' },
        { label: 'Servis noktasi', subject: 'Servis noktasi degisikligi', message: 'Yol yardim hedef noktasi ile ilgili guncelleme talep ediyorum.' },
      ];
    }

    return [
      { label: 'Genel sorun', subject: 'Genel destek talebi', message: 'Yasadigim sorunu asagida acikliyorum:' },
      { label: 'Ödeme', subject: 'Ödeme destegi', message: 'Ödeme ile ilgili destek rica ediyorum.' },
      { label: 'Teknik', subject: 'Teknik destek', message: 'Uygulama veya ekran ile ilgili teknik destek rica ediyorum.' },
    ];
  }

  async createTicket(): Promise<void> {
    if (!this.form.subject.trim() || !this.form.message.trim()) {
      await this.alertService.warning('Baslik ve mesaj zorunludur.');
      return;
    }

    this.isSubmitting = true;
    try {
      const payload: CreateSupportTicketPayload = {
        mode: this.modeService.currentMode as AppMode,
        subject: this.form.subject.trim(),
        category: this.form.category,
        priority: this.form.priority,
        message: this.form.message.trim(),
        attachments: this.createAttachments,
      };

      await firstValueFrom(this.supportService.createTicket(payload));
      await this.alertService.success('Destek talebiniz olusturuldu.');

      this.form = {
        subject: '',
        category: 'general',
        priority: 'normal',
        message: '',
      };
      this.createAttachments = [];
      this.isCreateOpen = false;

      await this.loadTickets();
    } catch (error: any) {
      const message = error?.error?.message || 'Destek talebi olusturulamadi.';
      await this.alertService.error(message);
    } finally {
      this.isSubmitting = false;
    }
  }

  toggleCreateForm(): void {
    this.isCreateOpen = !this.isCreateOpen;
  }

  clearContext(): void {
    this.supportContext = null;
    this.contextSummary = '';
  }

  applyTemplate(template: { subject: string; message: string; priority?: SupportPriority }): void {
    this.form.subject = template.subject;
    this.form.message = this.supportContext
      ? `${this.buildPrefilledMessage(
          this.supportContext.operationType,
          this.supportContext.operationId,
          this.supportContext.title,
          this.supportContext.status,
        )}\n\n${template.message}`
      : template.message;
    this.form.category = 'operation';
    if (template.priority) {
      this.form.priority = template.priority;
    }
  }

  bindOperation(item: ActiveOperationItem): void {
    const mappedType = item.operationType === 'shipment' ? 'shipment' : item.operationType === 'taxi_ride' ? 'taxi' : 'tow';
    this.supportContext = {
      operationType: mappedType,
      operationId: item.operationId,
      title: item.title,
      status: item.statusLabel,
    };
    this.contextSummary = [item.title, `#${item.operationId.slice(-6).toUpperCase()}`, item.statusLabel].join(' · ');
    this.form.category = 'operation';
    this.form.priority = 'high';
    this.form.subject = `${this.operationTypeLabel(mappedType)} için destek talebi`;
    this.form.message = this.buildPrefilledMessage(mappedType, item.operationId, item.title, item.statusLabel);
    this.isCreateOpen = true;
  }

  async onCreateFilesSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    if (!files.length) {
      return;
    }

    if (this.createAttachments.length + files.length > 5) {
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
        this.createAttachments.push({
          url: dataUrl,
          name: file.name,
        });
      }
    } finally {
      input.value = '';
    }
  }

  removeCreateAttachment(index: number): void {
    this.createAttachments.splice(index, 1);
  }

  statusLabel(status: SupportStatus): string {
    const map: Record<SupportStatus, string> = {
      open: 'Acik',
      in_progress: 'İşlemde',
      waiting_user: 'Kullanıcı Cevabi Bekleniyor',
      resolved: 'Cozuldu',
      closed: 'Kapatildi',
    };
    return map[status];
  }

  private async loadTickets(): Promise<void> {
    this.isLoading = true;
    try {
      const response = await firstValueFrom(this.supportService.listTickets({ limit: 50 }));
      this.tickets = response.items;
    } catch (error: any) {
      const message = error?.error?.message || 'Destek kayitlari alinamadi.';
      await this.alertService.error(message);
      this.tickets = [];
    } finally {
      this.isLoading = false;
    }
  }

  private async loadActiveOperations(): Promise<void> {
    try {
      this.activeOperations = await this.activeOperationsService.getActiveOperations();
    } catch {
      this.activeOperations = [];
    }
  }

  private applySupportContextFromQuery(): void {
    const params = this.route.snapshot.queryParamMap;
    const operationType = params.get('operationType') || undefined;
    const operationId = params.get('operationId') || undefined;
    const title = params.get('title') || undefined;
    const status = params.get('status') || undefined;
    const mode = (params.get('mode') as AppMode | null) || (this.modeService.currentMode as AppMode);

    if (!operationType && !operationId && !title) {
      return;
    }

    this.supportContext = { operationType, operationId, title, status };
    this.contextSummary = [
      title || this.operationTypeLabel(operationType),
      operationId ? `#${operationId.slice(-6).toUpperCase()}` : '',
      status ? this.operationStatusLabel(status) : '',
    ]
      .filter(Boolean)
      .join(' · ');

    this.form = {
      subject: `${this.operationTypeLabel(operationType)} için destek talebi`,
      category: 'operation',
      priority: 'high',
      message: this.buildPrefilledMessage(operationType, operationId, title, status),
    };
    this.modeService.setMode(mode);
    this.isCreateOpen = true;
  }

  private buildPrefilledMessage(
    operationType?: string,
    operationId?: string,
    title?: string,
    status?: string,
  ): string {
    return [
      `İşlem: ${title || this.operationTypeLabel(operationType)}`,
      operationId ? `Kayit No: ${operationId}` : '',
      status ? `Mevcut Durum: ${this.operationStatusLabel(status)}` : '',
      '',
      'Yasadigim sorunu asagida acikliyorum:',
    ]
      .filter(Boolean)
      .join('\n');
  }

  private operationTypeLabel(type?: string): string {
    const map: Record<string, string> = {
      shipment: 'Kurye gönderisi',
      taxi: 'Taksi çağrısi',
      tow: 'Yol yardim çağrısi',
    };
    return (type && map[type]) || 'Operasyon';
  }

  private operationStatusLabel(status: string): string {
    const map: Record<string, string> = {
      searching: 'Araniyor',
      assigned: 'Atandi',
      accepted: 'Kabul edildi',
      on_the_way: 'Yolda',
      arrived: 'Varis saglandi',
      completed: 'Tamamlandi',
      unavailable: 'Uygun eslesme bulunamadi',
      cancelled: 'Iptal edildi',
    };
    return map[status] || status;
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


