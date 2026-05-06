import { Component, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription, firstValueFrom } from 'rxjs';
import { AlertService } from '../core/services/alert.service';
import { AuthService } from '../core/services/auth.service';
import { CarrierPresenceService } from '../core/services/carrier-presence.service';
import { CarrierPresenceResponse } from '../core/models/auth.models';
import { DispatchOfferItem, DispatchService, NearbyPoolJobItem } from '../core/services/dispatch.service';
import { ModeService } from '../core/services/mode.service';
import { AppMode } from '../core/models/app-mode.models';
import { RealtimeDispatchService } from '../core/services/realtime-dispatch.service';

@Component({
  selector: 'app-notifications',
  templateUrl: './notifications.page.html',
  styleUrls: ['./notifications.page.scss'],
  standalone: false,
})
export class NotificationsPage implements OnDestroy {
  currentMode: AppMode = 'courier';
  isLoading = false;
  offers: DispatchOfferItem[] = [];
  nearbyPoolJobs: NearbyPoolJobItem[] = [];
  presence: CarrierPresenceResponse | null = null;
  connectionState: 'connecting' | 'connected' | 'disconnected' = 'disconnected';
  private pushSubscription?: Subscription;
  private realtimeSubscription?: Subscription;
  private presenceSubscription?: Subscription;
  private connectionSubscription?: Subscription;

  constructor(
    private readonly authService: AuthService,
    private readonly dispatchService: DispatchService,
    private readonly modeService: ModeService,
    private readonly alertService: AlertService,
    private readonly carrierPresenceService: CarrierPresenceService,
    private readonly realtimeDispatchService: RealtimeDispatchService,
    private readonly router: Router
  ) {}

  async ionViewWillEnter(): Promise<void> {
    this.currentMode = this.modeService.currentMode;
    await this.authService.loadMe();
    if (!this.authService.isCarrierAccountUser()) {
      await this.router.navigateByUrl('/tabs/customer-notifications', { replaceUrl: true });
      return;
    }
    this.realtimeDispatchService.subscribeMode(this.currentMode);
    this.connectionState = this.realtimeDispatchService.isConnected ? 'connected' : 'connecting';
    this.connectionSubscription = this.realtimeDispatchService.connectionStateChanges.subscribe(
      (state) => (this.connectionState = state)
    );
    this.presence = this.carrierPresenceService.currentPresence;
    if (this.currentMode === 'courier') {
      await this.carrierPresenceService.syncLiveLocation();
    }
    await this.carrierPresenceService.loadPresence();
    this.presence = this.carrierPresenceService.currentPresence;
    await this.loadOffers();
    this.pushSubscription = this.carrierPresenceService.pushMessages.subscribe(() => {
      void this.loadOffers();
    });
    this.presenceSubscription = this.carrierPresenceService.presenceChanges.subscribe((presence) => {
      this.presence = presence;
    });
    this.realtimeSubscription = this.realtimeDispatchService.eventStream.subscribe((event) => {
      if (event.type !== 'operation-update' && event.payload.mode === this.currentMode) {
        void this.loadOffers();
      }
    });
  }

  ionViewDidLeave(): void {
    this.clearSubscriptions();
  }

  ngOnDestroy(): void {
    this.clearSubscriptions();
  }

  async acceptOffer(item: DispatchOfferItem): Promise<void> {
    try {
      await firstValueFrom(this.dispatchService.acceptOffer(item.id));
      await this.alertService.success('Is atamasi kabul edildi.');
      await this.loadOffers();
      await this.router.navigateByUrl('/tabs/carrier-workbench');
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Teklif kabul edilirken hata olustu.');
      await this.loadOffers();
    }
  }

  async rejectOffer(item: DispatchOfferItem): Promise<void> {
    try {
      await firstValueFrom(this.dispatchService.rejectOffer(item.id));
      await this.alertService.success('Teklif reddedildi.');
      await this.loadOffers();
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Teklif reddedilirken hata olustu.');
      await this.loadOffers();
    }
  }

  get showNearbyPoolJobs(): boolean {
    return this.currentMode === 'courier' && this.nearbyPoolJobs.length > 0;
  }

  get hasOffers(): boolean {
    return this.offers.length > 0;
  }

  get hasAnyItems(): boolean {
    return this.hasOffers || this.showNearbyPoolJobs;
  }

  get availabilityLabel(): string {
    const status = this.presence?.availabilityStatus;
    if (status === 'available') return 'Müsait';
    if (status === 'busy') return 'Mesgul';
    return 'Çevrimdışı';
  }

  get locationLabel(): string {
    return this.presence?.liveLocation ? 'Konum acik' : 'Konum bekleniyor';
  }

  get modeLabel(): string {
    if (this.currentMode === 'taxi') return 'Taksi';
    if (this.currentMode === 'tow') return 'Cekici';
    return 'Kurye';
  }

  get pageTitle(): string {
    if (this.currentMode === 'taxi') return 'Taksi Havuzu';
    if (this.currentMode === 'tow') return 'Cekici Havuzu';
    return 'Kurye Havuzu';
  }

  get offerSectionTitle(): string {
    if (this.currentMode === 'taxi') return 'Gelen Taksi Teklifleri';
    if (this.currentMode === 'tow') return 'Gelen Cekici Teklifleri';
    return 'Gelen Kurye Teklifleri';
  }

  get offerEmptyTitle(): string {
    if (this.currentMode === 'taxi') return 'Henüz taksi teklifi yok';
    if (this.currentMode === 'tow') return 'Henüz cekici teklifi yok';
    return 'Henüz kurye teklifi yok';
  }

  get offerEmptyText(): string {
    if (this.currentMode === 'courier') {
      return 'Yeni is teklifleri geldiginde burada gorunecek. Asagida size yakin havuz gönderileri de listelenebilir.';
    }
    return 'Yeni is teklifleri geldiginde bu ekranda listelenecek.';
  }

  get locationReady(): boolean {
    return !!this.presence?.liveLocation;
  }

  formatDistance(value: number | null | undefined): string {
    if (value === null || value === undefined) {
      return 'Konum bekleniyor';
    }
    return `${value.toFixed(1)} km`;
  }

  formatCreatedAgo(value: string): string {
    const createdAt = new Date(value).getTime();
    if (Number.isNaN(createdAt)) {
      return '';
    }

    const diffMinutes = Math.max(0, Math.floor((Date.now() - createdAt) / 60000));
    if (diffMinutes < 1) {
      return 'Az once olusturuldu';
    }
    if (diffMinutes < 60) {
      return `${diffMinutes} dk once`;
    }

    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) {
      return `${diffHours} sa once`;
    }

    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays} gun once`;
  }

  getPoolServiceTypeLabel(value: NearbyPoolJobItem['serviceType']): string {
    if (value === 'same-day') return 'Gun içinde';
    if (value === 'scheduled') return 'Ileri tarihli';
    return 'Hızlı gönderi';
  }

  getPoolVehicleTypeLabel(value: NearbyPoolJobItem['vehicleType']): string {
    return value === 'araba' ? 'Araba' : 'Motor';
  }

  getPoolPackageTypeLabel(item: NearbyPoolJobItem): string {
    if (item.packageType === 'diger') {
      return item.customPackageLabel?.trim() || 'Diger paket';
    }

    const labels: Record<Exclude<NearbyPoolJobItem['packageType'], 'diger'>, string> = {
      yemek: 'Yemek',
      hediye: 'Hediye',
      cicek: 'Cicek',
      evrak: 'Evrak'
    };

    return labels[item.packageType];
  }

  async requestLocationAccess(): Promise<void> {
    try {
      await this.carrierPresenceService.syncLiveLocation();
      await this.carrierPresenceService.loadPresence();
      this.presence = this.carrierPresenceService.currentPresence;
      await this.loadOffers();
    } catch {
      await this.alertService.error('Konum izni alinamadi. Tarayici veya cihaz izinlerini kontrol edin.');
    }
  }

  private async loadOffers(): Promise<void> {
    this.isLoading = true;
    try {
      const [offerData, poolData] = await Promise.all([
        firstValueFrom(this.dispatchService.getOffers(this.currentMode)),
        this.currentMode === 'courier'
          ? firstValueFrom(this.dispatchService.getNearbyPoolJobs(this.currentMode))
          : Promise.resolve({ items: [] as NearbyPoolJobItem[] })
      ]);
      this.offers = offerData.items ?? [];
      this.nearbyPoolJobs = poolData.items ?? [];
    } catch {
      this.offers = [];
      this.nearbyPoolJobs = [];
    } finally {
      this.isLoading = false;
    }
  }

  private clearSubscriptions(): void {
    if (this.pushSubscription) {
      this.pushSubscription.unsubscribe();
      this.pushSubscription = undefined;
    }
    if (this.realtimeSubscription) {
      this.realtimeSubscription.unsubscribe();
      this.realtimeSubscription = undefined;
    }
    if (this.presenceSubscription) {
      this.presenceSubscription.unsubscribe();
      this.presenceSubscription = undefined;
    }
    if (this.connectionSubscription) {
      this.connectionSubscription.unsubscribe();
      this.connectionSubscription = undefined;
    }
  }
}


