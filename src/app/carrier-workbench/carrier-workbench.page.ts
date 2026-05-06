import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription, firstValueFrom } from 'rxjs';
import { AppMode } from '../core/models/app-mode.models';
import { AlertService } from '../core/services/alert.service';
import { AuthService } from '../core/services/auth.service';
import { CarrierPresenceService } from '../core/services/carrier-presence.service';
import { CarrierJobItem, CarrierOverview, DispatchOfferItem, DispatchService, NearbyPoolJobItem } from '../core/services/dispatch.service';
import { ModeService } from '../core/services/mode.service';
import { RealtimeDispatchService } from '../core/services/realtime-dispatch.service';
import { GoogleMapsLoaderService } from '../shared/google-maps-loader.service';
import { environment } from 'src/environments/environment';
import { HttpClient } from '@angular/common/http';

@Component({
  selector: 'app-carrier-workbench',
  templateUrl: './carrier-workbench.page.html',
  styleUrls: ['./carrier-workbench.page.scss'],
  standalone: false
})
export class CarrierWorkbenchPage implements AfterViewInit, OnDestroy {
  @ViewChild('mapRef') mapRef?: ElementRef<HTMLDivElement>;

  currentMode: AppMode = 'courier';
  overview: CarrierOverview | null = null;
  isLoading = false;
  isUpdating = false;
  brandLogoUrl = '';
  currentLat: number | null = null;
  currentLng: number | null = null;
  latestOffer: DispatchOfferItem | null = null;
  latestPoolJob: NearbyPoolJobItem | null = null;
  offerRemainingSeconds = 0;
  private realtimeSubscription?: Subscription;
  private isViewReady = false;
  private mapInstance: any;
  private carrierMarker: any;
  private brandLogoAttempted = false;
  private offerCountdownTimer: ReturnType<typeof setInterval> | null = null;
  private isRefreshingExpiredOffer = false;

  constructor(
    private readonly dispatchService: DispatchService,
    private readonly modeService: ModeService,
    private readonly authService: AuthService,
    private readonly carrierPresenceService: CarrierPresenceService,
    private readonly realtimeDispatchService: RealtimeDispatchService,
    private readonly mapsLoader: GoogleMapsLoaderService,
    private readonly http: HttpClient,
    private readonly alertService: AlertService,
    private readonly router: Router
  ) {}

  async ngAfterViewInit(): Promise<void> {
    this.isViewReady = true;
    await this.tryLoadBrandLogo();
    await this.initializeBackgroundMap();
  }

  async ionViewWillEnter(): Promise<void> {
    this.currentMode = this.modeService.currentMode;
    this.realtimeDispatchService.subscribeMode(this.currentMode);
    await this.loadOverview();
    this.realtimeSubscription = this.realtimeDispatchService.eventStream.subscribe(() => {
      void this.loadOverview(true);
    });
    await this.initializeBackgroundMap();
  }

  ionViewDidLeave(): void {
    this.clearRealtime();
    this.stopOfferCountdown();
  }

  ngOnDestroy(): void {
    this.clearRealtime();
    this.stopOfferCountdown();
  }

  get pageTitle(): string {
    const roleLabel = this.authService.getCarrierRoleLabel(this.currentMode);
    if (roleLabel === 'Taksici') {
      return 'Taksici Kontrol Ekrani';
    }
    if (roleLabel === 'Cekici') {
      return 'Cekici Operasyon Ekrani';
    }
    if (roleLabel) {
      return `${roleLabel} Kontrol Ekrani`;
    }
    return this.currentMode === 'courier' ? 'Kurye Kontrol Ekrani' : this.currentMode === 'taxi' ? 'Taksi Surucu Ekrani' : 'Cekici Operasyon Ekrani';
  }

  get pageSubtitle(): string {
    const roleLabel = this.authService.getCarrierRoleLabel(this.currentMode);
    if (roleLabel === 'Moto Kurye') {
      return 'Moto kurye tekliflerini, aktif teslimati ve müsaitlik durumunu tek yerden yonet.';
    }
    if (roleLabel === 'Arabali Kurye') {
      return 'Arabali kurye teslimatlarini, aktif görevi ve müsaitlik durumunu tek yerden yonet.';
    }
    if (roleLabel === 'Bisikletli Kurye') {
      return 'Bisikletli kurye teslimatlarini ve aktif görev akisini tek yerden yonet.';
    }
    return this.currentMode === 'courier'
      ? 'Teklifleri, aktif teslimati ve müsaitlik durumunu tek yerden yonet.'
      : this.currentMode === 'taxi'
        ? 'Yeni çağrılari gor, aktif yolculugu takip et ve durumu guncelle.'
        : 'Yol yardim çağrılarini yonet, aktif görevi ilerlet ve ekip durumunu koru.';
  }

  get carrierModeLabel(): string {
    return this.authService.getCarrierRoleLabel(this.currentMode) || (this.currentMode === 'courier' ? 'Kurye' : this.currentMode === 'taxi' ? 'Taksi' : 'Cekici');
  }

  get hasValidToken(): boolean {
    const token = this.authService.getAccessToken();
    if (!token) {
      return false;
    }
    try {
      const payloadBase64 = token.split('.')[1];
      if (!payloadBase64) return false;
      const payloadJson = atob(payloadBase64.replace(/-/g, '+').replace(/_/g, '/'));
      const payload = JSON.parse(payloadJson) as { exp?: number };
      if (!payload.exp) return false;
      const now = Math.floor(Date.now() / 1000);
      return payload.exp > now;
    } catch {
      return false;
    }
  }

  get isSocketConnected(): boolean {
    return this.realtimeDispatchService.isConnected;
  }

  get availabilityMessage(): string {
    const status = this.overview?.availabilityStatus;
    if (status === 'available') {
      return 'Anlık is alimini bekliyor';
    }
    if (status === 'busy') {
      return 'Aktif görevde, yeni is alimi kapali';
    }
    return 'Molada, check-in ile tekrar aktif olabilirsiniz';
  }

  get hasIncomingOffer(): boolean {
    return !!this.latestOffer;
  }

  get incomingOfferCount(): number {
    if (!this.latestOffer) {
      return 0;
    }
    return Math.max(1, this.overview?.pendingOfferCount || 0);
  }

  get incomingOfferTitle(): string {
    if (this.latestOffer?.title) {
      return this.latestOffer.title;
    }
    return 'Yeni is teklifi var';
  }

  get incomingOfferRemainingLabel(): string {
    if (!this.hasIncomingOffer || this.offerRemainingSeconds <= 0) {
      return '';
    }
    return `${this.offerRemainingSeconds} sn içinde yanitlayin`;
  }

  get incomingOfferAmount(): number | null {
    if (typeof this.latestOffer?.amount === 'number') {
      return this.latestOffer.amount;
    }
    return null;
  }

  get incomingOfferDistanceKm(): number | null {
    if (typeof this.latestOffer?.distanceKm === 'number') {
      return this.latestOffer.distanceKm;
    }
    return null;
  }

  get incomingOfferRouteText(): string {
    const pickup = this.latestOffer?.pickupAddress || '';
    const destination = this.latestOffer?.destinationAddress || '';
    if (!pickup && !destination) {
      return '';
    }
    return `${pickup} -> ${destination}`;
  }

  formatOfferArea(address: string | null | undefined): string {
    const raw = (address || '').trim();
    if (!raw) {
      return '-';
    }

    const parts = raw
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);

    const semt = parts[0] || '';
    const districtPart = [...parts].reverse().find((part) => part.includes('/')) || '';
    const ilce = districtPart ? districtPart.split('/')[0]?.trim() : '';

    if (semt && ilce) {
      return `${semt} / ${ilce}`;
    }
    if (semt) {
      return semt;
    }
    return raw;
  }

  get incomingOfferDeliveryPointCount(): number {
    return this.latestOffer?.destinationAddress ? 1 : 0;
  }

  get activeActionLabel(): string {
    const item = this.overview?.activeOperation;
    if (!item) return '';

    if (item.operationType === 'shipment') {
      if (item.status === 'assigned') return 'Paketi Al';
      if (item.status === 'pickup_received') return 'Teslim Noktasina Gel';
      if (item.status === 'at_delivery_point') return 'Teslim Sürecine Gec';
      if (item.status === 'transferred') return 'Teslim Et';
    }

    if (item.operationType === 'taxi_ride') {
      if (item.status === 'accepted') return 'Yolcuya Git';
      if (item.status === 'arrived') return 'Yolculugu Baslat';
      if (item.status === 'ongoing') return 'Yolculugu Bitir';
    }

    if (item.operationType === 'tow_request') {
      if (item.status === 'accepted') return 'Yola Cik';
      if (item.status === 'on_way') return 'Araçi Yukle';
      if (item.status === 'loading') return 'Sevki Baslat';
      if (item.status === 'towed') return 'Teslim Et';
    }
    if (item.operationType === 'restaurant_order') {
      if (item.status === 'KuryeBekliyor') return 'Siparisi Al';
      if (item.status === 'Teslimatta') return 'Teslim Et';
    }

    return '';
  }

  get hasActiveAction(): boolean {
    return !!this.getNextStatus(this.overview?.activeOperation ?? null);
  }

  isCashRestaurantOrder(item: CarrierJobItem | null | undefined): boolean {
    return !!item && item.operationType === 'restaurant_order' && !!item.payment && item.payment.toLocaleLowerCase('tr-TR').includes('kapida nakit');
  }

  async updateAvailability(status: 'available' | 'busy' | 'offline'): Promise<void> {
    try {
      await this.carrierPresenceService.setAvailabilityStatus(status);
      await this.loadOverview(true);
      await this.initializeBackgroundMap();
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Durum guncellenemedi.');
    }
  }

  async advanceActiveOperation(): Promise<void> {
    const item = this.overview?.activeOperation;
    const nextStatus = this.getNextStatus(item ?? null);
    if (!item || !nextStatus) {
      return;
    }

    this.isUpdating = true;
    try {
      await firstValueFrom(this.dispatchService.updateCarrierJobStatus(item.operationType, item.id, nextStatus));
      await this.alertService.success('Is durumu guncellendi.');
      await this.loadOverview(true);
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'İşlem guncellenemedi.');
    } finally {
      this.isUpdating = false;
    }
  }

  async goToNotifications(): Promise<void> {
    await this.router.navigateByUrl('/tabs/carrier-pool');
  }

  formatDistance(value: number | null | undefined): string {
    if (value === null || value === undefined) {
      return '-';
    }
    return `${value.toFixed(1)} km`;
  }

  async goToJobs(): Promise<void> {
    await this.router.navigateByUrl('/tabs/carrier-jobs');
  }

  async acceptIncomingOffer(): Promise<void> {
    if (!this.latestOffer?.id || this.isUpdating) {
      return;
    }
    const acceptedOfferId = this.latestOffer.id;
    this.isUpdating = true;
    try {
      await firstValueFrom(this.dispatchService.acceptOffer(acceptedOfferId));
      this.clearIncomingOfferState();
      await this.alertService.success('Teklif kabul edildi.');
      await this.loadOverview(true);
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Teklif kabul edilemedi.');
    } finally {
      this.isUpdating = false;
    }
  }

  async callCustomer(phone?: string): Promise<void> {
    if (!phone) {
      return;
    }
    window.location.href = `tel:${phone}`;
  }

  private async loadOverview(silent = false): Promise<void> {
    if (!silent) {
      this.isLoading = true;
    }

    try {
      this.overview = await firstValueFrom(this.dispatchService.getCarrierOverview(this.currentMode));
      try {
        const offers = await firstValueFrom(this.dispatchService.getOffers(this.currentMode));
        this.latestOffer = (offers.items ?? [])[0] ?? null;
        this.latestPoolJob = null;
        this.refreshOfferRemainingTime();
      } catch {
        this.latestOffer = null;
        this.latestPoolJob = null;
        this.refreshOfferRemainingTime();
      }
      await this.initializeBackgroundMap();
    } catch {
      if (!silent) {
        await this.alertService.error('Taşıyıcı paneli yüklenemedi.');
      }
      this.overview = null;
      this.latestOffer = null;
      this.latestPoolJob = null;
      this.refreshOfferRemainingTime();
    } finally {
      this.isLoading = false;
    }
  }

  private getNextStatus(item: CarrierJobItem | null): string | null {
    if (!item) {
      return null;
    }

    if (item.operationType === 'shipment') {
      if (item.status === 'assigned') return 'pickup_received';
      if (item.status === 'pickup_received') return 'at_delivery_point';
      if (item.status === 'at_delivery_point') return 'transferred';
      if (item.status === 'transferred') return 'completed';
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

  private clearRealtime(): void {
    if (this.realtimeSubscription) {
      this.realtimeSubscription.unsubscribe();
      this.realtimeSubscription = undefined;
    }
  }

  private refreshOfferRemainingTime(): void {
    this.stopOfferCountdown();
    if (!this.latestOffer?.expiresAt) {
      this.offerRemainingSeconds = 0;
      return;
    }
    this.updateOfferRemainingSeconds();
    this.offerCountdownTimer = setInterval(() => {
      this.updateOfferRemainingSeconds();
    }, 1000);
  }

  private clearIncomingOfferState(): void {
    this.latestOffer = null;
    this.offerRemainingSeconds = 0;
    this.stopOfferCountdown();
    if (this.overview) {
      this.overview = {
        ...this.overview,
        pendingOfferCount: 0
      };
    }
  }

  private stopOfferCountdown(): void {
    if (this.offerCountdownTimer) {
      clearInterval(this.offerCountdownTimer);
      this.offerCountdownTimer = null;
    }
  }

  private updateOfferRemainingSeconds(): void {
    if (!this.latestOffer?.expiresAt) {
      this.offerRemainingSeconds = 0;
      return;
    }
    const expiresAt = new Date(this.latestOffer.expiresAt).getTime();
    const now = Date.now();
    const remaining = Math.max(0, Math.ceil((expiresAt - now) / 1000));
    this.offerRemainingSeconds = remaining;
    if (remaining > 0 || this.isRefreshingExpiredOffer) {
      return;
    }
    this.latestOffer = null;
    this.stopOfferCountdown();
    this.isRefreshingExpiredOffer = true;
    void this.loadOverview(true).finally(() => {
      this.isRefreshingExpiredOffer = false;
    });
  }

  private async tryLoadBrandLogo(): Promise<void> {
    if (this.brandLogoAttempted) {
      return;
    }
    this.brandLogoAttempted = true;

    const endpoints = [`${environment.apiBaseUrl}/website-settings/public`];

    for (const url of endpoints) {
      try {
        const data = await firstValueFrom(this.http.get<any>(url));
        const logoCandidate =
          data?.logoUrl ||
          data?.logo ||
          data?.branding?.logoUrl ||
          data?.assets?.logoUrl ||
          '';
        if (logoCandidate && typeof logoCandidate === 'string') {
          this.brandLogoUrl = this.resolveAssetUrl(logoCandidate);
          return;
        }
      } catch {
        // try next endpoint
      }
    }
  }

  private resolveAssetUrl(path: string): string {
    if (!path) {
      return '';
    }
    if (/^https?:\/\//i.test(path)) {
      return path;
    }
    const normalizedBase = environment.apiBaseUrl.replace(/\/api\/?$/, '');
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${normalizedBase}${normalizedPath}`;
  }

  private async initializeBackgroundMap(): Promise<void> {
    if (!this.isViewReady || !this.mapRef?.nativeElement || !environment.googleMapsApiKey) {
      return;
    }

    try {
      await this.mapsLoader.load(environment.googleMapsApiKey);
      const maps = window.google.maps;

      const currentPos = await this.getCurrentPosition();
      const center = currentPos ?? { lat: 41.0082, lng: 28.9784 };
      this.currentLat = center.lat;
      this.currentLng = center.lng;

      if (!this.mapInstance) {
        this.mapInstance = new maps.Map(this.mapRef.nativeElement, {
          center,
          zoom: 14,
          disableDefaultUI: true,
          zoomControl: false,
          gestureHandling: 'none',
          draggable: false,
          clickableIcons: false,
          styles: [
            { featureType: 'poi', stylers: [{ visibility: 'off' }] },
            { featureType: 'transit', stylers: [{ visibility: 'off' }] },
            { featureType: 'road', elementType: 'geometry', stylers: [{ saturation: -30 }, { lightness: 8 }] },
            { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#b9dfff' }] }
          ]
        });
      } else {
        this.mapInstance.setCenter(center);
      }

      if (!this.carrierMarker) {
        this.carrierMarker = new maps.Marker({
          map: this.mapInstance,
          position: center,
          title: 'Taşıyıcınin konumu - Buradasin',
          icon: {
            path: 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z',
            fillColor: '#12a150',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 1.5,
            scale: 1.7,
            anchor: new maps.Point(12, 22)
          }
        });
      } else {
        this.carrierMarker.setPosition(center);
      }
    } catch {
      // no-op
    }
  }

  private getCurrentPosition(): Promise<{ lat: number; lng: number } | null> {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => {
          resolve({
            lat: position.coords.latitude,
            lng: position.coords.longitude
          });
        },
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 15000 }
      );
    });
  }
}



