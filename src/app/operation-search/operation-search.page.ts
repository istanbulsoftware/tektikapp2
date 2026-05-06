import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, firstValueFrom } from 'rxjs';
import { environment } from 'src/environments/environment';
import { ShipmentRecord } from '../core/models/shipment.models';
import { TaxiRideRecord } from '../core/models/taxi.models';
import { TowRequestRecord } from '../core/models/tow.models';
import { AlertService } from '../core/services/alert.service';
import { DispatchService, NearbyCarrierPreviewItem, OfferTraceItem } from '../core/services/dispatch.service';
import { RealtimeDispatchService } from '../core/services/realtime-dispatch.service';
import { ShipmentService } from '../core/services/shipment.service';
import { TaxiService } from '../core/services/taxi.service';
import { TowService } from '../core/services/tow.service';
import { GoogleMapsLoaderService } from '../shared/google-maps-loader.service';

type OperationKind = 'shipment' | 'taxi' | 'tow';

type SearchState = {
  kind: OperationKind;
  id: string;
  title: string;
  searchingTitle: string;
  searchingBody: string;
  unavailableTitle: string;
  unavailableBody: string;
  detailRoute: string;
  markerColor: string;
};

type ResultState = 'live' | 'cancelled' | 'failed';

@Component({
  selector: 'app-operation-search',
  templateUrl: './operation-search.page.html',
  styleUrls: ['./operation-search.page.scss'],
  standalone: false,
})
export class OperationSearchPage implements AfterViewInit, OnDestroy {
  @ViewChild('searchMapRef') searchMapRef?: ElementRef<HTMLDivElement>;

  readonly searchHints = [
    'En yakin uygun taşıyıcılar sirayla bilgilendiriliyor.',
    'Cevap veren ilk uygun taşıyıcı ile eslestirme yapilacak.',
    'Konum ve uygunluk durumuna gore arama devam ediyor.'
  ];

  state: SearchState | null = null;
  isLoading = true;
  dispatchStatus: 'searching' | 'unavailable' | 'assigned' = 'searching';
  resultState: ResultState = 'live';
  statusText = 'Arama baslatiliyor';
  subStatusText = 'Uygun taşıyıcılar kontrol ediliyor.';
  etaText = '-';
  distanceText = '-';
  assignedCarrierName = '';
  offerTrace: OfferTraceItem[] = [];
  nearbyCarriers: NearbyCarrierPreviewItem[] = [];
  nearbyRadiusKm = 0;
  isLoadingNearby = false;
  nearbyDebug: {
    endpoint: string;
    mode: 'courier' | 'taxi' | 'tow';
    variant: 'motor' | 'araba';
    lat: number;
    lng: number;
    limit: number;
    responseRadiusKm: number;
    responseCount: number;
  } | null = null;
  currentHintIndex = 0;
  introMode = true;
  introSecondsLeft = 5;

  private operationId: string | null = null;
  private googleMap: any;
  private routeRenderer: any;
  private pickupMarker: any;
  private destinationMarker: any;
  private realtimeSubscription?: Subscription;
  private hintTimer?: ReturnType<typeof setInterval>;
  private introTimer?: ReturnType<typeof setInterval>;
  private offerTraceTimer?: ReturnType<typeof setInterval>;
  private redirectInFlight = false;
  private poolRedirectTimer?: ReturnType<typeof setTimeout>;
  private poolRedirectCountdownTimer?: ReturnType<typeof setInterval>;
  private poolRedirectSecondsLeft = 0;
  private latestRecord: ShipmentRecord | TaxiRideRecord | TowRequestRecord | null = null;
  private lastRealtimeRefreshAt = 0;
  private pendingRealtimeRefresh?: ReturnType<typeof setTimeout>;
  private silentRefreshInFlight = false;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly shipmentService: ShipmentService,
    private readonly taxiService: TaxiService,
    private readonly towService: TowService,
    private readonly alertService: AlertService,
    private readonly dispatchService: DispatchService,
    private readonly realtimeDispatchService: RealtimeDispatchService,
    private readonly mapsLoader: GoogleMapsLoaderService
  ) {}

  async ngAfterViewInit(): Promise<void> {
    const kindParam = this.route.snapshot.queryParamMap.get('type');
    const idParam = this.route.snapshot.queryParamMap.get('id');

    if (!kindParam || !idParam || !this.isOperationKind(kindParam)) {
      await this.alertService.warning('Arama detayi bulunamadi.');
      await this.router.navigateByUrl('/mode-select');
      return;
    }

    this.state = this.createState(kindParam);
    this.operationId = idParam;
    this.startHintRotation();
    this.startIntroPhase();
    this.startOfferTracePolling();
    await this.loadOperation();

    this.clearRealtimeSubscription();
    this.realtimeSubscription = this.realtimeDispatchService.eventStream.subscribe((event) => {
      if (
        event.type === 'operation-update' &&
        this.state &&
        this.matchesOperation(event.payload.operationType, this.state.kind) &&
        event.payload.operationId === this.operationId
      ) {
        this.scheduleRealtimeRefresh();
      }
    });
  }

  ngOnDestroy(): void {
    this.clearRealtimeSubscription();
    if (this.hintTimer) {
      clearInterval(this.hintTimer);
      this.hintTimer = undefined;
    }
    if (this.introTimer) {
      clearInterval(this.introTimer);
      this.introTimer = undefined;
    }
    if (this.offerTraceTimer) {
      clearInterval(this.offerTraceTimer);
      this.offerTraceTimer = undefined;
    }
    if (this.poolRedirectTimer) {
      clearTimeout(this.poolRedirectTimer);
      this.poolRedirectTimer = undefined;
    }
    if (this.poolRedirectCountdownTimer) {
      clearInterval(this.poolRedirectCountdownTimer);
      this.poolRedirectCountdownTimer = undefined;
    }
  }

  ionViewDidLeave(): void {
    this.clearRealtimeSubscription();
  }

  get currentHint(): string {
    return this.searchHints[this.currentHintIndex] || this.searchHints[0];
  }

  get showAssignedState(): boolean {
    return this.resultState === 'live' && !this.introMode && this.dispatchStatus === 'assigned';
  }

  get showUnavailableState(): boolean {
    return this.resultState === 'live' && !this.introMode && this.dispatchStatus === 'unavailable';
  }

  get showPoolSentState(): boolean {
    return this.showUnavailableState && !!this.latestRecord && this.isShipmentMovedToPool(this.latestRecord);
  }

  get showSearchingState(): boolean {
    return this.resultState === 'live' && (this.introMode || this.dispatchStatus === 'searching');
  }

  get showCancelledState(): boolean {
    return this.resultState === 'cancelled';
  }

  get showFailedState(): boolean {
    return this.resultState === 'failed';
  }

  get canGoBack(): boolean {
    return this.showUnavailableState;
  }

  get shouldShowResultActions(): boolean {
    return this.showUnavailableState || this.showCancelledState || this.showFailedState;
  }

  get hasNearbyCarriers(): boolean {
    return this.nearbyCarriers.length > 0;
  }

  get activeOfferTrace(): OfferTraceItem | null {
    return this.offerTrace.find((offer) => offer.isActive || offer.status === 'pending') ?? null;
  }

  get latestResolvedOfferTrace(): OfferTraceItem | null {
    return this.offerTrace.find((offer) => offer.status !== 'pending') ?? null;
  }

  async goToDetails(): Promise<void> {
    if (!this.state || !this.operationId) {
      return;
    }
    await this.router.navigate([this.state.detailRoute], { queryParams: { id: this.operationId } });
  }

  async goBack(): Promise<void> {
    if (!this.state) {
      return;
    }

    if (this.state.kind === 'shipment' && this.operationId) {
      await this.router.navigate(['/shipment-detail'], { queryParams: { id: this.operationId } });
      return;
    }

    const listRouteByKind: Record<OperationKind, string> = {
      shipment: '/tabs/courier-shipments',
      taxi: '/tabs/taxi-rides',
      tow: '/tabs/tow-requests'
    };

    await this.router.navigateByUrl(listRouteByKind[this.state.kind]);
  }

  async startNewRequest(): Promise<void> {
    if (!this.state) {
      return;
    }

    const createRouteByKind: Record<OperationKind, string> = {
      shipment: '/tabs/courier-create',
      taxi: '/tabs/taxi-call',
      tow: '/tabs/tow-call'
    };

    await this.router.navigateByUrl(createRouteByKind[this.state.kind]);
  }

  async retryLoad(): Promise<void> {
    this.resultState = 'live';
    this.redirectInFlight = false;
    this.introMode = false;
    this.dispatchStatus = 'searching';
    this.statusText = this.state?.searchingTitle || 'Arama suruyor';
    this.subStatusText = this.state?.searchingBody || 'Uygun taşıyıcılar kontrol ediliyor.';
    await this.loadOperation();
  }

  async goModeSelect(): Promise<void> {
    await this.router.navigateByUrl('/mode-select');
  }

  private async loadOperation(silent = false): Promise<void> {
    if (!this.state || !this.operationId) {
      return;
    }

    if (silent && this.silentRefreshInFlight) {
      return;
    }

    if (!silent) {
      this.isLoading = true;
    }
    if (silent) {
      this.silentRefreshInFlight = true;
    }

    try {
      if (this.state.kind === 'shipment') {
        const item = await firstValueFrom(this.shipmentService.getShipmentById(this.operationId));
        await this.loadOfferTrace();
        await this.loadNearbyCarriers(item.pickup.lat, item.pickup.lng, item.vehicleType === 'araba' ? 'araba' : 'motor');
        await this.renderRouteMap(item.pickup, item.dropoffs[0] ?? item.pickup, this.state.markerColor);
        this.applyOperationState(item);
      } else if (this.state.kind === 'taxi') {
        const item = await firstValueFrom(this.taxiService.getRideById(this.operationId));
        await this.loadOfferTrace();
        await this.loadNearbyCarriers(item.pickup.lat, item.pickup.lng, 'araba');
        await this.renderRouteMap(item.pickup, item.destination, this.state.markerColor);
        this.applyOperationState(item);
      } else {
        const item = await firstValueFrom(this.towService.getTowRequestById(this.operationId));
        await this.loadOfferTrace();
        await this.loadNearbyCarriers(item.pickup.lat, item.pickup.lng, 'araba');
        await this.renderRouteMap(item.pickup, item.destination, this.state.markerColor);
        this.applyOperationState(item);
      }
    } catch (error: any) {
      if (!silent) {
        this.showFailedResult(error?.error?.message || 'Arama durumu alinamadi.');
      }
    } finally {
      if (silent) {
        this.silentRefreshInFlight = false;
      }
      this.isLoading = false;
    }
  }

  private scheduleRealtimeRefresh(): void {
    const now = Date.now();
    const throttleMs = 2500;
    const elapsed = now - this.lastRealtimeRefreshAt;

    if (elapsed >= throttleMs) {
      this.lastRealtimeRefreshAt = now;
      void this.loadOperation(true);
      return;
    }

    if (this.pendingRealtimeRefresh) {
      return;
    }

    this.pendingRealtimeRefresh = setTimeout(() => {
      this.pendingRealtimeRefresh = undefined;
      this.lastRealtimeRefreshAt = Date.now();
      void this.loadOperation(true);
    }, throttleMs - elapsed);
  }

  private clearRealtimeSubscription(): void {
    this.realtimeSubscription?.unsubscribe();
    this.realtimeSubscription = undefined;
    if (this.pendingRealtimeRefresh) {
      clearTimeout(this.pendingRealtimeRefresh);
      this.pendingRealtimeRefresh = undefined;
    }
    this.silentRefreshInFlight = false;
  }

  private applyOperationState(item: ShipmentRecord | TaxiRideRecord | TowRequestRecord): void {
    this.latestRecord = item;
    this.resultState = 'live';
    this.dispatchStatus = item.dispatchStatus;
    this.assignedCarrierName = item.assignedCarrierName || '';
    this.etaText = item.etaMinutes ? `${item.etaMinutes} dk` : '-';
    this.distanceText =
      typeof item.distanceKm === 'number' && item.distanceKm > 0 ? `${item.distanceKm.toFixed(1)} km` : '-';

    if (!this.state) {
      return;
    }

    if (this.introMode) {
      this.statusText = this.state.searchingTitle;
      this.subStatusText = `${this.state.searchingBody} ${this.introSecondsLeft} sn`;
      return;
    }

    if (item.dispatchStatus === 'assigned') {
      this.statusText = this.assignedCarrierName
        ? `${this.assignedCarrierName} talebi kabul etti`
        : 'Uygun taşıyıcı bulundu';
      this.subStatusText = 'Canli takip ekranina geciliyor.';
      void this.redirectToDetailSoon();
      return;
    }

    if (item.dispatchStatus === 'unavailable') {
      if (this.isShipmentMovedToPool(item)) {
        this.statusText = 'Teklif süresi doldu';
        void this.redirectToShipmentListSoon();
      } else {
        this.statusText = this.state.unavailableTitle;
        this.subStatusText = this.state.unavailableBody;
      }
      return;
    }

    this.statusText = this.state.searchingTitle;
    this.subStatusText = this.getSearchingSubStatus();
  }

  private async redirectToDetailSoon(): Promise<void> {
    if (this.redirectInFlight || this.resultState !== 'live' || !this.state || !this.operationId) {
      return;
    }

    this.redirectInFlight = true;
    await new Promise((resolve) => setTimeout(resolve, 1400));
    await this.router.navigate([this.state.detailRoute], { queryParams: { id: this.operationId } });
  }

  private async redirectToShipmentListSoon(): Promise<void> {
    if (this.redirectInFlight || !this.state || this.state.kind !== 'shipment') {
      return;
    }

    this.redirectInFlight = true;
    this.poolRedirectSecondsLeft = 2;
    this.subStatusText = `Hızlı gönderi havuza gönderildi. ${this.poolRedirectSecondsLeft} sn içinde gönderiler ekranina yönlendiriliyorsunuz.`;

    if (this.poolRedirectTimer) {
      clearTimeout(this.poolRedirectTimer);
    }
    if (this.poolRedirectCountdownTimer) {
      clearInterval(this.poolRedirectCountdownTimer);
    }

    this.poolRedirectCountdownTimer = setInterval(() => {
      this.poolRedirectSecondsLeft = Math.max(0, this.poolRedirectSecondsLeft - 1);
      if (this.poolRedirectSecondsLeft > 0) {
        this.subStatusText = `Hızlı gönderi havuza gönderildi. ${this.poolRedirectSecondsLeft} sn içinde gönderiler ekranina yönlendiriliyorsunuz.`;
        return;
      }

      if (this.poolRedirectCountdownTimer) {
        clearInterval(this.poolRedirectCountdownTimer);
        this.poolRedirectCountdownTimer = undefined;
      }
      this.subStatusText = 'Hızlı gönderi havuza gönderildi. Yönlendiriliyorsunuz...';
    }, 1000);

    this.poolRedirectTimer = setTimeout(() => {
      this.poolRedirectTimer = undefined;
      if (this.poolRedirectCountdownTimer) {
        clearInterval(this.poolRedirectCountdownTimer);
        this.poolRedirectCountdownTimer = undefined;
      }
      void this.router.navigateByUrl('/tabs/courier-shipments');
    }, 1800);
  }

  private async renderRouteMap(
    origin: { lat: number; lng: number },
    destination: { lat: number; lng: number },
    strokeColor: string
  ): Promise<void> {
    if (!this.searchMapRef?.nativeElement || !environment.googleMapsApiKey) {
      return;
    }

    try {
      await this.mapsLoader.load(environment.googleMapsApiKey);
      const maps = window.google.maps;

      if (!this.googleMap) {
        this.googleMap = new maps.Map(this.searchMapRef.nativeElement, {
          center: origin,
          zoom: 13,
          disableDefaultUI: true,
          zoomControl: true
        });
        this.routeRenderer = new maps.DirectionsRenderer({
          map: this.googleMap,
          suppressMarkers: true,
          polylineOptions: {
            strokeColor,
            strokeOpacity: 0.95,
            strokeWeight: 6
          }
        });
        this.pickupMarker = new maps.Marker({
          map: this.googleMap,
          position: origin,
          icon: {
            path: maps.SymbolPath.CIRCLE,
            scale: 8,
            fillColor: strokeColor,
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 3
          }
        });
        this.destinationMarker = new maps.Marker({
          map: this.googleMap,
          position: destination
        });
      } else {
        this.googleMap.setCenter(origin);
        this.pickupMarker.setPosition(origin);
        this.destinationMarker.setPosition(destination);
      }

      const directionsService = new maps.DirectionsService();
      directionsService.route(
        {
          origin,
          destination,
          travelMode: maps.TravelMode.DRIVING
        },
        (result: any, status: string) => {
          if (status !== 'OK' || !result) {
            return;
          }

          this.routeRenderer.setDirections(result);
          const leg = result.routes?.[0]?.legs?.[0];
          if (leg && this.dispatchStatus === 'searching') {
            this.etaText = leg.duration?.text || this.etaText;
            this.distanceText = leg.distance?.text || this.distanceText;
          }
        }
      );
    } catch {
      this.distanceText = this.distanceText === '-' ? 'Harita hazir değil' : this.distanceText;
    }
  }

  private createState(kind: OperationKind): SearchState {
    const config: Record<OperationKind, SearchState> = {
      shipment: {
        kind: 'shipment',
        id: 'shipment',
        title: 'Kurye Araniyor',
        searchingTitle: 'Etrafinizdaki uygun kuryeleri ariyoruz',
        searchingBody: 'Kurye agindaki müsait taşıyıcılara sirayla teklif gönderiliyor.',
        unavailableTitle: 'Uygun kurye bulunamadi',
        unavailableBody: 'Biraz sonra tekrar deneyebilir veya gönderi listenizden durumu takip edebilirsiniz.',
        detailRoute: '/shipment-detail',
        markerColor: '#1d79d8'
      },
      taxi: {
        kind: 'taxi',
        id: 'taxi',
        title: 'Taksi Araniyor',
        searchingTitle: 'Etrafinizdaki uygun taksileri ariyoruz',
        searchingBody: 'En yakin müsait suruculere sira ile bildirim gönderiliyor.',
        unavailableTitle: 'Uygun taksi bulunamadi',
        unavailableBody: 'Biraz sonra tekrar deneyebilir veya yolculuk listenizden durumu takip edebilirsiniz.',
        detailRoute: '/taxi-ride-detail',
        markerColor: '#6e47d6'
      },
      tow: {
        kind: 'tow',
        id: 'tow',
        title: 'Cekici Araniyor',
        searchingTitle: 'Yol yardim ekiplerini ariyoruz',
        searchingBody: 'Yakin ve müsait ekipler sirayla bilgilendiriliyor.',
        unavailableTitle: 'Uygun ekip bulunamadi',
        unavailableBody: 'Biraz sonra tekrar deneyebilir veya talep listenizden durumu takip edebilirsiniz.',
        detailRoute: '/tow-request-detail',
        markerColor: '#cc3f3f'
      }
    };

    return config[kind];
  }

  private startHintRotation(): void {
    this.hintTimer = setInterval(() => {
      this.currentHintIndex = (this.currentHintIndex + 1) % this.searchHints.length;
    }, 4500);
  }

  private startIntroPhase(): void {
    this.introMode = true;
    this.resultState = 'live';
    this.introSecondsLeft = 5;
    if (this.state) {
      this.statusText = this.state.searchingTitle;
      this.subStatusText = `${this.state.searchingBody} ${this.introSecondsLeft} sn`;
    }
    this.introTimer = setInterval(() => {
      this.introSecondsLeft = Math.max(0, this.introSecondsLeft - 1);
      if (this.state && this.introMode) {
        this.statusText = this.state.searchingTitle;
        this.subStatusText = `${this.state.searchingBody} ${this.introSecondsLeft} sn`;
      }

      if (this.introSecondsLeft === 0) {
        if (this.introTimer) {
          clearInterval(this.introTimer);
          this.introTimer = undefined;
        }
        this.introMode = false;
        if (this.latestRecord) {
          this.applyOperationState(this.latestRecord);
        }
      }
    }, 1000);
  }

  private startOfferTracePolling(): void {
    if (this.offerTraceTimer) {
      clearInterval(this.offerTraceTimer);
    }
    this.offerTraceTimer = setInterval(() => {
      if (this.showSearchingState) {
        void this.loadOfferTrace();
      }
    }, 2500);
  }

  private isOperationKind(value: string): value is OperationKind {
    return value === 'shipment' || value === 'taxi' || value === 'tow';
  }

  private matchesOperation(
    eventType: 'shipment' | 'taxi_ride' | 'tow_request',
    kind: OperationKind
  ): boolean {
    return (
      (kind === 'shipment' && eventType === 'shipment') ||
      (kind === 'taxi' && eventType === 'taxi_ride') ||
      (kind === 'tow' && eventType === 'tow_request')
    );
  }

  private async loadOfferTrace(): Promise<void> {
    if (!this.state || !this.operationId) {
      this.offerTrace = [];
      return;
    }

    const operationType =
      this.state.kind === 'shipment' ? 'shipment' : this.state.kind === 'taxi' ? 'taxi_ride' : 'tow_request';
    try {
      const data = await firstValueFrom(
        this.dispatchService.getOfferTrace({
          operationType,
          operationId: this.operationId
        })
      );
      this.offerTrace = data.items ?? [];
    } catch {
      this.offerTrace = [];
    }

    const latestResolvedOffer = this.latestResolvedOfferTrace;
    if (
      latestResolvedOffer?.status === 'expired' &&
      this.showSearchingState &&
      this.resultState === 'live'
    ) {
      this.scheduleRealtimeRefresh();
    }

    if (this.latestRecord && this.resultState === 'live' && !this.introMode) {
      this.applyOperationState(this.latestRecord);
    }
  }

  private getSearchingSubStatus(): string {
    if (!this.state) {
      return 'Uygun taşıyıcılar kontrol ediliyor.';
    }

    const activeOffer = this.activeOfferTrace;
    if (activeOffer) {
      const remainingSec = this.getOfferRemainingSeconds(activeOffer.expiresAt);
      const timeLabel = remainingSec > 0 ? ` ${remainingSec} sn içinde` : '';
      return `${activeOffer.carrierName} için teklif acik.${timeLabel} yanit bekleniyor.`;
    }

    const latestResolvedOffer = this.latestResolvedOfferTrace;
    if (latestResolvedOffer?.status === 'accepted') {
      return `${latestResolvedOffer.carrierName} teklifi kabul etti. Eslesme tamamlaniyor.`;
    }

    if (latestResolvedOffer?.status === 'rejected') {
      return `${latestResolvedOffer.carrierName} teklifi reddetti. Siradaki uygun taşıyıcıya geciliyor.`;
    }

    if (latestResolvedOffer?.status === 'expired') {
      return `${latestResolvedOffer.carrierName} teklif süresi doldu. Siradaki uygun taşıyıcı araniyor.`;
    }

    if (this.hasNearbyCarriers) {
      return `${this.nearbyCarriers.length} uygun taşıyıcı kontrol ediliyor. Sirayla teklif gönderiliyor.`;
    }

    return this.state.searchingBody;
  }

  private isShipmentMovedToPool(item: ShipmentRecord | TaxiRideRecord | TowRequestRecord): item is ShipmentRecord {
    return this.state?.kind === 'shipment' && (item as ShipmentRecord).serviceType === 'fast';
  }

  private getOfferRemainingSeconds(expiresAt?: string | null): number {
    if (!expiresAt) {
      return 0;
    }
    const expiresAtMs = new Date(expiresAt).getTime();
    if (Number.isNaN(expiresAtMs)) {
      return 0;
    }
    return Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000));
  }

  private async loadNearbyCarriers(lat: number, lng: number, variant: 'motor' | 'araba'): Promise<void> {
    if (!this.state) {
      this.nearbyCarriers = [];
      this.nearbyRadiusKm = 0;
      return;
    }

    this.isLoadingNearby = true;
    try {
      const mode = this.state.kind === 'shipment' ? 'courier' : this.state.kind === 'taxi' ? 'taxi' : 'tow';
      const limit = 12;
      this.nearbyDebug = {
        endpoint: '/api/dispatch/nearby-carriers-preview',
        mode,
        variant,
        lat,
        lng,
        limit,
        responseRadiusKm: 0,
        responseCount: 0
      };
      const data = await firstValueFrom(
        this.dispatchService.getNearbyCarriersPreview({
          lat,
          lng,
          variant,
          mode,
          limit
        })
      );
      this.nearbyCarriers = data.items ?? [];
      this.nearbyRadiusKm = data.radiusKm ?? 0;
      this.nearbyDebug = {
        ...(this.nearbyDebug as NonNullable<typeof this.nearbyDebug>),
        responseRadiusKm: this.nearbyRadiusKm,
        responseCount: this.nearbyCarriers.length
      };
    } catch {
      this.nearbyCarriers = [];
      this.nearbyRadiusKm = 0;
      if (this.nearbyDebug) {
        this.nearbyDebug = {
          ...this.nearbyDebug,
          responseRadiusKm: 0,
          responseCount: 0
        };
      }
    } finally {
      this.isLoadingNearby = false;
    }
  }

  offerStatusForCarrier(carrierName: string): 'accepted' | 'rejected' | 'expired' | 'pending' | 'none' {
    const norm = this.normalizeCarrierName(carrierName);
    if (!norm) return 'none';
    const match = this.offerTrace.find((offer) => this.normalizeCarrierName(offer.carrierName) === norm);
    return match?.status ?? 'none';
  }

  offerStatusLabelForCarrier(carrierName: string): string {
    const status = this.offerStatusForCarrier(carrierName);
    if (status === 'accepted') return 'Kabul etti';
    if (status === 'rejected') return 'Reddetti';
    if (status === 'expired') return 'Süresi doldu';
    if (status === 'pending') return 'Teklif gönderildi';
    return 'Sira bekliyor';
  }

  private normalizeCarrierName(value: string): string {
    return (value || '').trim().toLocaleLowerCase('tr-TR');
  }

  get firstNearbyCarrier(): NearbyCarrierPreviewItem | null {
    return this.nearbyCarriers.length > 0 ? this.nearbyCarriers[0] : null;
  }

  private getFirstNearbyOfferStatus(): 'accepted' | 'rejected' | 'expired' | 'pending' | 'none' {
    const carrier = this.firstNearbyCarrier;
    if (!carrier) return 'none';
    return this.offerStatusForCarrier(carrier.fullName);
  }

  get diagnoseExpired(): string {
    const status = this.getFirstNearbyOfferStatus();
    return status === 'expired'
      ? 'Karsiliyor'
      : status === 'pending'
        ? 'Henüz net değil (teklif süreci devam ediyor)'
        : 'Karsilamiyor';
  }

  get diagnoseRejected(): string {
    const status = this.getFirstNearbyOfferStatus();
    return status === 'rejected' ? 'Karsiliyor' : 'Karsilamiyor';
  }

  get diagnoseAvailabilityOrSocket(): string {
    const status = this.getFirstNearbyOfferStatus();
    if (status === 'none' && this.nearbyCarriers.length > 0) {
      return 'Muhtemel (teklif izi yok: available/check-in/socket degisimi olabilir)';
    }
    if (status === 'pending' || status === 'accepted' || status === 'rejected' || status === 'expired') {
      return 'Karsilamiyor (teklif izi var)';
    }
    return 'Bilinmiyor';
  }

  private showCancelledResult(): void {
    if (!this.state) {
      return;
    }

    this.resultState = 'cancelled';
    this.introMode = false;
    this.dispatchStatus = 'unavailable';
    this.statusText = `${this.state.title} iptal edildi`;
    this.subStatusText = 'Bu talep kapatildi. Istiyorsaniz yeni bir çağrı olusturabilir veya mod secimine donebilirsiniz.';
    this.assignedCarrierName = '';
    this.redirectInFlight = false;
  }

  private showFailedResult(message: string): void {
    this.resultState = 'failed';
    this.introMode = false;
    this.dispatchStatus = 'unavailable';
    this.statusText = 'Arama durumu alinamadi';
    this.subStatusText = message || 'Baglantiyi kontrol edip tekrar deneyin.';
    this.assignedCarrierName = '';
    this.redirectInFlight = false;
  }
}



