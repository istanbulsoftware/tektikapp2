import { Component } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { ActionSheetController } from '@ionic/angular';
import { Subscription, firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';
import { environment } from 'src/environments/environment';
import { AppMode } from '../core/models/app-mode.models';
import { OperationType } from '../core/models/operation.models';
import { AlertService } from '../core/services/alert.service';
import { AuthService } from '../core/services/auth.service';
import { ChatService } from '../core/services/chat.service';
import { CustomerReviewService } from '../core/services/customer-review.service';
import { CarrierJobItem, DispatchService, ShipmentActionType } from '../core/services/dispatch.service';
import { ModeService } from '../core/services/mode.service';
import { RealtimeDispatchService } from '../core/services/realtime-dispatch.service';
import { GoogleMapsLoaderService } from '../shared/google-maps-loader.service';

@Component({
  selector: 'app-carrier-jobs',
  templateUrl: './carrier-jobs.page.html',
  styleUrls: ['./carrier-jobs.page.scss'],
  standalone: false
})
export class CarrierJobsPage {
  currentMode: AppMode = 'courier';
  scope: 'active' | 'completed' | 'all' = 'active';
  isLoading = false;
  items: CarrierJobItem[] = [];
  private readonly reviewedKeys = new Set<string>();
  private realtimeSubscription?: Subscription;

  isPackagedDelegateModalOpen = false;
  packagedDelegateTargetItem: CarrierJobItem | null = null;
  packagedDelegateSource: 'current' | 'manual' = 'current';
  packagedDelegateAddress = '';
  packagedDelegateNote = '';
  packagedDelegateLat: number | null = null;
  packagedDelegateLng: number | null = null;
  packagedDelegateResolvedLabel = '';
  packagedDelegateMapUrl: SafeResourceUrl | null = null;
  packagedDelegateResolving = false;

  constructor(
    private readonly dispatchService: DispatchService,
    private readonly modeService: ModeService,
    private readonly authService: AuthService,
    private readonly chatService: ChatService,
    private readonly customerReviewService: CustomerReviewService,
    private readonly realtimeDispatchService: RealtimeDispatchService,
    private readonly alertService: AlertService,
    private readonly sanitizer: DomSanitizer,
    private readonly googleMapsLoader: GoogleMapsLoaderService,
    private readonly router: Router,
    private readonly actionSheetController: ActionSheetController
  ) {}

  async ionViewWillEnter(): Promise<void> {
    this.currentMode = this.modeService.currentMode;
    this.scope = 'active';
    this.realtimeDispatchService.subscribeMode(this.currentMode);
    await this.loadJobs();
    this.realtimeSubscription = this.realtimeDispatchService.eventStream.subscribe((event) => {
      if ('mode' in event.payload && event.payload.mode === this.currentMode) {
        void this.loadJobs(true);
      }
    });
  }

  ionViewDidLeave(): void {
    if (this.realtimeSubscription) {
      this.realtimeSubscription.unsubscribe();
      this.realtimeSubscription = undefined;
    }
  }

  async changeScope(scope: 'active' | 'completed' | 'all'): Promise<void> {
    this.scope = scope;
    await this.loadJobs();
  }

  async onScopeChange(value: string | number | boolean | null | undefined): Promise<void> {
    const scope = value === 'completed' || value === 'all' ? value : 'active';
    await this.changeScope(scope);
  }

  async advance(item: CarrierJobItem): Promise<void> {
    const nextStatus = this.getNextStatus(item);
    if (!nextStatus) return;
    try {
      await firstValueFrom(this.dispatchService.updateCarrierJobStatus(item.operationType, item.id, nextStatus));
      await this.alertService.success('GÃ¶rev durumu gÃ¼ncellendi.');
      await this.loadJobs(true);
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'GÃ¶rev gÃ¼ncellenemedi.');
    }
  }

  async onPrimaryAction(item: CarrierJobItem): Promise<void> {
    if (this.isHandoverPending(item)) {
      await this.confirmHandover(item);
      return;
    }
    if (this.hasAdvance(item)) {
      await this.advance(item);
      return;
    }
    await this.openDetail(item);
  }

  async onDropoffAction(item: CarrierJobItem, stepIndex: number): Promise<void> {
    const step = (item.dropoffSteps ?? []).find((s) => s.index === stepIndex);
    if (!step || step.isCompleted) return;
    if (!['pickup_received', 'transferred', 'at_delivery_point'].includes(item.status)) {
      await this.alertService.warning('Bu adÄ±m iÃ§in Ã¶nce uygun teslimat aÅŸamasÄ±na geÃ§in.');
      return;
    }
    await this.advance(item);
  }

  async onPickupAction(item: CarrierJobItem): Promise<void> {
    if (this.isPickupActionDisabled(item)) return;
    await this.advance(item);
  }

  async runShipmentAction(
    item: CarrierJobItem,
    action: ShipmentActionType,
    options?: {
      requireNote?: boolean;
      title?: string;
      text?: string;
      delegateStepIndex?: number;
      note?: string;
      handoverLocation?: { label: string; addressLine: string; lat: number; lng: number };
    }
  ): Promise<void> {
    if (item.operationType !== 'shipment') return;
    const isConfirmed = await this.alertService.confirm({
      title: options?.title ?? 'Ä°ÅŸlem OnayÄ±',
      text: options?.text ?? 'Bu iÅŸlemi yapmak istediÄŸinize emin misiniz?',
      confirmText: 'Evet',
      cancelText: 'VazgeÃ§'
    });
    if (!isConfirmed) return;

    let note: string | undefined = options?.note;
    if (options?.requireNote) {
      const result = await Swal.fire({
        title: 'KÄ±sa Not',
        input: 'textarea',
        inputPlaceholder: 'LÃ¼tfen kÄ±sa bir aÃ§Ä±klama yazÄ±n...',
        showCancelButton: true,
        confirmButtonText: 'GÃ¶nder',
        cancelButtonText: 'VazgeÃ§',
        confirmButtonColor: '#39A7C0',
        cancelButtonColor: '#9fb0c8',
        heightAuto: false,
        inputValidator: (value) => (!value?.trim() ? 'Not alanÄ± zorunludur.' : null)
      });
      if (!result.isConfirmed) return;
      note = String(result.value ?? '').trim();
    }

    try {
      await firstValueFrom(
        this.dispatchService.runShipmentAction(item.id, {
          action,
          note,
          ...(options?.handoverLocation ? { handoverLocation: options.handoverLocation } : {}),
          ...(typeof options?.delegateStepIndex === 'number' ? { delegateStepIndex: options.delegateStepIndex } : {})
        })
      );
      await this.alertService.success('Ä°ÅŸlem baÅŸarÄ±yla tamamlandÄ±.');
      await this.loadJobs(true);
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Ä°ÅŸlem sÄ±rasÄ±nda bir hata oluÅŸtu.');
    }
  }

  async openShipmentActions(item: CarrierJobItem): Promise<void> {
    if (!this.canShowShipmentExtraActions(item)) return;
    const actions: Array<{ text: string; role?: 'destructive'; execute: () => Promise<void> }> = [];

    if (this.canCancelBeforePickup(item)) {
      actions.push({
        text: 'Ä°ptal Et (Paket AlÄ±nmadÄ±)',
        role: 'destructive',
        execute: () => this.runShipmentAction(item, 'cancel_before_pickup', { requireNote: true, title: 'Paket AlÄ±nmadan Ä°ptal' })
      });
    }

    if (this.canDelegateOrEscalate(item)) {
      actions.push(
        { text: 'ArÄ±za / Acil Devir', execute: () => this.runShipmentAction(item, 'report_breakdown', { requireNote: true, title: 'ArÄ±za Bildirimi' }) },
        { text: 'Paketli Devir', execute: () => this.openPackagedDelegateModal(item) },
        { text: 'MÃ¼ÅŸteriye UlaÅŸÄ±lamadÄ±', execute: () => this.runShipmentAction(item, 'unreachable_customer', { requireNote: true }) },
        { text: 'Adres Sorunu', execute: () => this.runShipmentAction(item, 'address_issue', { requireNote: true }) },
        { text: 'MÃ¼ÅŸteri Reddetti', execute: () => this.runShipmentAction(item, 'customer_rejected', { requireNote: true }) }
      );
    }

    const actionSheet = await this.actionSheetController.create({
      header: 'Ek Ä°ÅŸlemler',
      buttons: [...actions.map((a) => ({ text: a.text, ...(a.role ? { role: a.role } : {}), handler: () => void a.execute() })), { text: 'VazgeÃ§', role: 'cancel' }]
    });
    await actionSheet.present();
  }

  canShowReviewButton(item: CarrierJobItem): boolean {
    return ['shipment', 'taxi_ride', 'tow_request'].includes(item.operationType) && item.status === 'completed';
  }

  isReviewed(item: CarrierJobItem): boolean {
    return this.reviewedKeys.has(this.getReviewKey(item));
  }

  async openReviewModal(item: CarrierJobItem): Promise<void> {
    if (!this.canShowReviewButton(item)) return;
    const operationType = item.operationType as OperationType;
    let initialRating = 5;
    let initialComment = '';
    try {
      const existing = await firstValueFrom(this.customerReviewService.getMyReview(operationType, item.id));
      if (existing.review) {
        initialRating = Number(existing.review.rating || 5);
        initialComment = existing.review.comment || '';
      }
    } catch {}

    const result = await Swal.fire({
      title: 'MÃ¼ÅŸteriyi DeÄŸerlendir',
      html: `<div style="display:grid;gap:14px;padding-top:4px;"><div id="reviewStars" style="display:flex;justify-content:center;gap:8px;">${[1,2,3,4,5].map((star)=>`<button type="button" class="review-star-btn ${star<=initialRating?'active':''}" data-star="${star}" aria-label="${star} yÄ±ldÄ±z" style="border:0;background:#eff3ff;color:${star<=initialRating?'#f59e0b':'#9ca3af'};width:44px;height:44px;border-radius:12px;font-size:30px;line-height:1;cursor:pointer;">â˜…</button>`).join('')}</div><textarea id="reviewComment" maxlength="500" placeholder="Yorumunuzu yazÄ±n (isteÄŸe baÄŸlÄ±)" style="width:100%;min-height:110px;border:1px solid #cdd7ee;border-radius:14px;padding:12px 14px;font-size:14px;color:#1f2937;background:#f8fbff;outline:none;resize:none;">${initialComment}</textarea></div>`,
      showCancelButton: true,
      confirmButtonText: 'GÃ¶nder',
      cancelButtonText: 'VazgeÃ§',
      confirmButtonColor: '#2563eb',
      cancelButtonColor: '#94a3b8',
      heightAuto: false,
      didOpen: () => {
        const popup = Swal.getPopup();
        if (!popup) return;
        const stars = Array.from(popup.querySelectorAll('.review-star-btn')) as HTMLButtonElement[];
        let selected = initialRating;
        const paint = () => {
          stars.forEach((btn) => {
            const value = Number(btn.dataset['star'] || '0');
            btn.style.color = value <= selected ? '#f59e0b' : '#9ca3af';
            btn.style.background = value <= selected ? '#fff6dc' : '#eff3ff';
          });
        };
        stars.forEach((btn) => btn.addEventListener('click', () => {
          selected = Number(btn.dataset['star'] || '5');
          paint();
          popup.setAttribute('data-selected-rating', String(selected));
        }));
        popup.setAttribute('data-selected-rating', String(initialRating));
        paint();
      },
      preConfirm: () => {
        const popup = Swal.getPopup();
        if (!popup) return null;
        const selectedRating = Number(popup.getAttribute('data-selected-rating') || '0');
        const comment = (popup.querySelector('#reviewComment') as HTMLTextAreaElement | null)?.value?.trim() || '';
        if (!selectedRating || selectedRating < 1 || selectedRating > 5) {
          Swal.showValidationMessage('LÃ¼tfen 1-5 arasÄ± bir yÄ±ldÄ±z seÃ§in.');
          return null;
        }
        return { rating: selectedRating, comment };
      }
    });
    if (!result.isConfirmed || !result.value) return;
    try {
      await firstValueFrom(this.customerReviewService.submitReview({ operationType, operationId: item.id, rating: result.value.rating, comment: result.value.comment || undefined }));
      this.reviewedKeys.add(this.getReviewKey(item));
      await this.alertService.success('DeÄŸerlendirme kaydedildi.');
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'DeÄŸerlendirme kaydedilemedi.');
    }
  }

  async openCustomerChat(item: CarrierJobItem): Promise<void> {
    const customerUserId = (item as any)?.customerUserId || (item as any)?.customerId || (item as any)?.userId || '';
    if (!customerUserId) {
      await this.alertService.error('Bu gÃ¶revde mÃ¼ÅŸteri sohbet kimliÄŸi bulunamadÄ±.');
      return;
    }
    try {
      const conversation = await this.chatService.getOrCreateDirectConversation(customerUserId);
      await this.router.navigate(['/tabs/chat-thread', conversation.id]);
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Sohbet baÅŸlatÄ±lamadÄ±.');
    }
  }

  private async loadJobs(silent = false): Promise<void> {
    if (!silent) this.isLoading = true;
    try {
      const response = await firstValueFrom(this.dispatchService.getCarrierJobs(this.currentMode, 'active'));
      this.items = response.items ?? [];
    } catch {
      if (!silent) await this.alertService.error('GÃ¶rev listesi alÄ±namadÄ±.');
      this.items = [];
    } finally {
      this.isLoading = false;
    }
  }

  getNextLabel(item: CarrierJobItem): string {
    if (item.operationType === 'shipment') {
      if (item.status === 'assigned') return 'Paketi Al';
      if (item.status === 'handover_pending') {
        if (this.isHandoverFromCourier(item)) return item.handover?.fromCourierConfirmedAt ? 'Devir OnaylandÄ±' : 'Paketi Devrettim';
        if (this.isHandoverToCourier(item)) return item.handover?.toCourierConfirmedAt ? 'Devir OnaylandÄ±' : 'Paketi Teslim AldÄ±m';
        return 'Devir Bekleniyor';
      }
      if (item.status === 'pickup_received') return 'Teslim NoktasÄ±na Gel';
      if (item.status === 'at_delivery_point') return 'Teslim Et';
      if (item.status === 'transferred') return this.hasPendingDropoff(item) ? 'TeslimatÄ± Yap' : 'TeslimatÄ± Tamamla';
    }
    if (item.operationType === 'taxi_ride') {
      if (item.status === 'accepted') return 'Yolcuya Git';
      if (item.status === 'arrived') return 'YolculuÄŸu BaÅŸlat';
      if (item.status === 'ongoing') return 'YolculuÄŸu Bitir';
    }
    if (item.operationType === 'tow_request') {
      if (item.status === 'accepted') return 'Yola Ã‡Ä±k';
      if (item.status === 'on_way') return 'AracÄ± YÃ¼kle';
      if (item.status === 'loading') return 'Sevki BaÅŸlat';
      if (item.status === 'towed') return 'Teslim Et';
    }
    if (item.operationType === 'restaurant_order') {
      if (item.status === 'KuryeBekliyor') return 'SipariÅŸi Al';
      if (item.status === 'Teslimatta') return 'Teslim Et';
    }
    return 'Detay';
  }

  hasAdvance(item: CarrierJobItem): boolean { return !!this.getNextStatus(item); }
  hasDetail(item: CarrierJobItem): boolean { return item.operationType !== 'restaurant_order'; }

  isPrimaryActionDisabled(item: CarrierJobItem): boolean {
    if (item.operationType === 'shipment' && item.status === 'handover_pending') {
      if (this.isHandoverFromCourier(item)) return !!item.handover?.fromCourierConfirmedAt;
      if (this.isHandoverToCourier(item)) return !!item.handover?.toCourierConfirmedAt;
      return true;
    }
    if (item.operationType === 'shipment' && item.status === 'transferred' && this.hasPendingDropoff(item)) return true;
    return !this.hasAdvance(item) && !this.hasDetail(item);
  }

  shouldShowPrimaryAction(item: CarrierJobItem): boolean {
    return item.operationType !== 'shipment';
  }

  get carrierModeLabel(): string {
    return this.authService.getCarrierRoleLabel(this.currentMode) || (this.currentMode === 'courier' ? 'Kurye' : this.currentMode === 'taxi' ? 'Taksi' : 'Ã‡ekici');
  }

  isCashRestaurantOrder(item: CarrierJobItem): boolean {
    return item.operationType === 'restaurant_order' && !!item.payment && item.payment.toLocaleLowerCase('tr-TR').includes('kapÄ±da nakit');
  }

  getPaymentTypeLabel(item: CarrierJobItem): string {
    const rawPayment = item.payment?.trim();
    if (rawPayment) return rawPayment;
    if (item.operationType === 'shipment') return 'Ã–deme: Belirtilmedi';
    return 'Ã–deme: Bilinmiyor';
  }

  isPickupCompleted(item: CarrierJobItem): boolean { return item.operationType !== 'shipment' || item.status !== 'assigned'; }
  getPickupActionLabel(item: CarrierJobItem): string { return this.isPickupCompleted(item) ? 'Teslim AlÄ±ndÄ±' : 'Teslim Al'; }
  isPickupActionDisabled(item: CarrierJobItem): boolean { return item.operationType !== 'shipment' || item.status !== 'assigned'; }
  canShowShipmentExtraActions(item: CarrierJobItem): boolean { return item.operationType === 'shipment' && item.status !== 'completed' && item.status !== 'cancelled'; }
  canCancelBeforePickup(item: CarrierJobItem): boolean { return item.operationType === 'shipment' && item.status === 'assigned'; }
  canCancelAfterPickup(_: CarrierJobItem): boolean { return false; }
  canDelegateOrEscalate(item: CarrierJobItem): boolean { return item.operationType === 'shipment' && ['pickup_received', 'at_delivery_point', 'transferred'].includes(item.status); }

  private async openDetail(item: CarrierJobItem): Promise<void> {
    if (item.operationType === 'shipment') {
      await this.router.navigate(['/shipment-detail'], { queryParams: { id: item.id } });
      return;
    }
    if (item.operationType === 'taxi_ride') {
      await this.router.navigate(['/taxi-ride-detail'], { queryParams: { id: item.id } });
      return;
    }
    if (item.operationType === 'tow_request') {
      await this.router.navigate(['/tow-request-detail'], { queryParams: { id: item.id } });
    }
  }

  private getNextStatus(item: CarrierJobItem): string | null {
    if (item.operationType === 'shipment') {
      if (item.status === 'assigned') return 'pickup_received';
      if (item.status === 'handover_pending') return null;
      if (item.status === 'pickup_received') return 'transferred';
      if (item.status === 'at_delivery_point') return 'transferred';
      if (item.status === 'transferred') return this.hasPendingDropoff(item) ? 'at_delivery_point' : 'completed';
    }
    if (item.operationType === 'taxi_ride') {
      if (item.status === 'accepted') return 'arrived';
      if (item.status === 'arrived') return 'ongoing';
      if (item.status === 'ongoing') return 'completed';
    }
    if (item.operationType === 'tow_request') {
      if (item.status === 'accepted') return 'on_way';
      if (item.status === 'on_way') return 'loading';
      if (item.status === 'loading') return 'towed';
      if (item.status === 'towed') return 'completed';
    }
    if (item.operationType === 'restaurant_order') {
      if (item.status === 'KuryeBekliyor') return 'Teslimatta';
      if (item.status === 'Teslimatta') return 'TeslimEdildi';
    }
    return null;
  }

  private hasPendingDropoff(item: CarrierJobItem): boolean {
    const total = Number(item.totalDropoffCount ?? 0);
    const completed = Number(item.completedDropoffCount ?? 0);
    return total > 0 && completed < total;
  }

  private getReviewKey(item: CarrierJobItem): string { return `${item.operationType}:${item.id}`; }

  getDropoffActionLabel(item: CarrierJobItem, step: { isCompleted: boolean }): string {
    if (step.isCompleted) return 'Teslim Edildi';
    if (item.status === 'pickup_received' || item.status === 'transferred') return 'TeslimatÄ± Yap';
    if (item.status === 'at_delivery_point') return 'Teslim Et';
    return 'Yolda';
  }

  isDropoffActionDisabled(item: CarrierJobItem, step: { isCompleted: boolean }): boolean {
    if (step.isCompleted) return true;
    if (item.status === 'handover_pending') return true;
    return !['pickup_received', 'at_delivery_point', 'transferred'].includes(item.status);
  }

  isHandoverPending(item: CarrierJobItem): boolean { return item.operationType === 'shipment' && item.status === 'handover_pending'; }
  isHandoverFromCourier(item: CarrierJobItem): boolean {
    const currentUserId = this.authService.currentMe?.user?.id;
    return !!currentUserId && !!item.handover?.fromCourierId && item.handover.fromCourierId === currentUserId;
  }
  isHandoverToCourier(item: CarrierJobItem): boolean {
    const currentUserId = this.authService.currentMe?.user?.id;
    return !!currentUserId && !!item.handover?.toCourierId && item.handover.toCourierId === currentUserId;
  }

  async confirmHandover(item: CarrierJobItem): Promise<void> {
    if (!this.isHandoverPending(item)) return;
    if (this.isHandoverFromCourier(item)) return this.runShipmentAction(item, 'handover_confirm_from', { title: 'Devir OnayÄ±' });
    if (this.isHandoverToCourier(item)) return this.runShipmentAction(item, 'handover_confirm_to', { title: 'Teslim Alma OnayÄ±' });
  }

  private async openPackagedDelegateModal(item: CarrierJobItem): Promise<void> {
    this.packagedDelegateTargetItem = item;
    this.packagedDelegateSource = 'current';
    this.packagedDelegateAddress = '';
    this.packagedDelegateNote = '';
    this.packagedDelegateLat = null;
    this.packagedDelegateLng = null;
    this.packagedDelegateResolvedLabel = '';
    this.packagedDelegateMapUrl = null;
    this.isPackagedDelegateModalOpen = true;
    await this.resolveFromCurrentLocation();
  }

  private async pickLiveLocation(): Promise<{ lat: number; lng: number } | null> {
    if (!navigator?.geolocation) return null;
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 6000 }
      );
    });
  }

  async onPackagedSourceChange(): Promise<void> {
    this.packagedDelegateLat = null;
    this.packagedDelegateLng = null;
    this.packagedDelegateResolvedLabel = '';
    this.packagedDelegateMapUrl = null;
    if (this.packagedDelegateSource === 'current') await this.resolveFromCurrentLocation();
  }

  async resolveFromCurrentLocation(): Promise<void> {
    this.packagedDelegateResolving = true;
    try {
      const pos = await this.pickLiveLocation();
      if (!pos) {
        await this.alertService.warning('Mevcut konum alÄ±namadÄ±. Manuel adresten doÄŸrulayÄ±n.');
        return;
      }
      this.packagedDelegateLat = pos.lat;
      this.packagedDelegateLng = pos.lng;
      this.packagedDelegateResolvedLabel = 'Mevcut konum doÄŸrulandÄ±';
      this.packagedDelegateMapUrl = this.buildMapPreviewUrl(pos.lat, pos.lng);
    } finally {
      this.packagedDelegateResolving = false;
    }
  }

  async resolveManualAddress(): Promise<void> {
    const query = this.packagedDelegateAddress.trim();
    if (!query) {
      await this.alertService.warning('Ã–nce teslim noktasÄ± adresini girin.');
      return;
    }
    this.packagedDelegateResolving = true;
    try {
      const apiKey = environment.googleMapsApiKey;
      if (!apiKey) {
        await this.alertService.error('Google Maps API anahtarÄ± bulunamadÄ±.');
        return;
      }
      await this.googleMapsLoader.load(apiKey);
      const geocoder = new window.google.maps.Geocoder();
      const result = await new Promise<any>((resolve) => {
        geocoder.geocode({ address: query, componentRestrictions: { country: 'TR' } }, (responses: any[], status: string) => {
          if (status === 'OK' && responses?.length) resolve(responses[0]);
          else resolve(null);
        });
      });
      if (!result) {
        await this.alertService.error('Adres doÄŸrulanamadÄ±. Daha net bir adres girin.');
        return;
      }
      const lat = result.geometry?.location?.lat?.();
      const lng = result.geometry?.location?.lng?.();
      if (typeof lat !== 'number' || typeof lng !== 'number') {
        await this.alertService.error('Adres koordinatÄ± alÄ±namadÄ±.');
        return;
      }
      this.packagedDelegateAddress = result.formatted_address || query;
      this.packagedDelegateLat = lat;
      this.packagedDelegateLng = lng;
      this.packagedDelegateResolvedLabel = 'Adres doÄŸrulandÄ±';
      this.packagedDelegateMapUrl = this.buildMapPreviewUrl(lat, lng);
    } finally {
      this.packagedDelegateResolving = false;
    }
  }

  closePackagedDelegateModal(): void {
    this.isPackagedDelegateModalOpen = false;
  }

  async submitPackagedDelegate(): Promise<void> {
    const item = this.packagedDelegateTargetItem;
    if (!item) return;
    if (!this.packagedDelegateAddress.trim()) return this.alertService.warning('Teslim noktasÄ± zorunludur.');
    if (!this.packagedDelegateNote.trim()) return this.alertService.warning('Paket durumu notu zorunludur.');
    if (typeof this.packagedDelegateLat !== 'number' || typeof this.packagedDelegateLng !== 'number') {
      return this.alertService.warning('LÃ¼tfen konumu doÄŸrulayÄ±n.');
    }

    await this.runShipmentAction(item, 'delegate_packaged', {
      title: 'Paketli Devir OnayÄ±',
      text: 'Onaydan sonra yeni kurye seÃ§ilen kesin konuma yÃ¶nlendirilecek. Devam edilsin mi?',
      handoverLocation: {
        label: 'Teslim NoktasÄ±',
        addressLine: this.packagedDelegateAddress.trim(),
        lat: this.packagedDelegateLat,
        lng: this.packagedDelegateLng
      },
      note: this.packagedDelegateNote.trim()
    });

    this.isPackagedDelegateModalOpen = false;
  }

  get hasResolvedPackagedLocation(): boolean {
    return typeof this.packagedDelegateLat === 'number' && typeof this.packagedDelegateLng === 'number';
  }

  private buildMapPreviewUrl(lat: number, lng: number): SafeResourceUrl {
    return this.sanitizer.bypassSecurityTrustResourceUrl(`https://maps.google.com/maps?q=${lat},${lng}&z=16&output=embed`);
  }
}

