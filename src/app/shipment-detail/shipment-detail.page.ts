import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { LoadingController } from '@ionic/angular';
import { Subscription, firstValueFrom } from 'rxjs';
import { CustomerReview } from '../core/models/operation.models';
import { ShipmentRecord } from '../core/models/shipment.models';
import { AlertService } from '../core/services/alert.service';
import { CustomerReviewService } from '../core/services/customer-review.service';
import { InvoiceLine, InvoiceService } from '../core/services/invoice.service';
import { RealtimeDispatchService } from '../core/services/realtime-dispatch.service';
import { ShipmentService } from '../core/services/shipment.service';
import { GoogleMapsLoaderService } from '../shared/google-maps-loader.service';
import { environment } from 'src/environments/environment';

@Component({
  selector: 'app-shipment-detail',
  templateUrl: './shipment-detail.page.html',
  styleUrls: ['./shipment-detail.page.scss'],
  standalone: false,
})
export class ShipmentDetailPage implements AfterViewInit, OnDestroy {
  @ViewChild('liveMapRef') liveMapRef?: ElementRef<HTMLDivElement>;
  shipment: ShipmentRecord | null = null;
  shipmentCode = '-';
  isLoading = false;
  etaText = '-';
  liveDistanceText = '-';
  liveStatus = 'Kurye bilgisi bekleniyor';
  reviewRating = 5;
  reviewComment = '';
  reviewSubmitting = false;
  reviewEditing = false;
  private shipmentId: string | null = null;
  private googleMap: any;
  private directionsRenderer: any;
  private courierMarker: any;
  private targetMarker: any;
  private lastCourierPosition: { lat: number; lng: number } | null = null;
  private realtimeSubscription?: Subscription;
  private lastRealtimeRefreshAt = 0;
  private pendingRealtimeRefresh?: ReturnType<typeof setTimeout>;
  private silentRefreshInFlight = false;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly shipmentService: ShipmentService,
    private readonly loadingController: LoadingController,
    private readonly alertService: AlertService,
    private readonly customerReviewService: CustomerReviewService,
    private readonly invoiceService: InvoiceService,
    private readonly realtimeDispatchService: RealtimeDispatchService,
    private readonly mapsLoader: GoogleMapsLoaderService
  ) {}

  async ngAfterViewInit(): Promise<void> {
    await this.renderLiveMap();
  }

  ngOnDestroy(): void {
    this.clearRealtimeSubscription();
  }

  ionViewDidLeave(): void {
    this.clearRealtimeSubscription();
  }

  async ionViewWillEnter(): Promise<void> {
    this.shipmentId = this.route.snapshot.queryParamMap.get('id');
    if (!this.shipmentId) {
      await this.alertService.warning('Gönderi secilmedi.');
      return;
    }

    this.clearRealtimeSubscription();
    await this.loadShipment(this.shipmentId);
    this.realtimeSubscription = this.realtimeDispatchService.eventStream.subscribe((event) => {
      if (
        event.type === 'operation-update' &&
        event.payload.operationType === 'shipment' &&
        event.payload.operationId === this.shipmentId
      ) {
        this.scheduleRealtimeRefresh();
      }
    });
  }

  get statusText(): string {
    if (!this.shipment) {
      return '-';
    }

    if (this.shipment.dispatchStatus === 'unavailable' && this.shipment.status === 'created') {
      return 'Havuzda bekliyor';
    }

    const statusMap: Record<ShipmentRecord['status'], string> = {
      created: 'Olusturuldu',
      assigned: 'Atandi',
      pickup_received: 'Teslim alindi',
      at_delivery_point: 'Teslimat noktasinda',
      transferred: 'Devredildi',
      cancelled: 'Iptal edildi',
      completed: 'Tamamlandi'
    };
    return statusMap[this.shipment.status];
  }

  get serviceTypeText(): string {
    if (!this.shipment) {
      return '-';
    }
    const map: Record<ShipmentRecord['serviceType'], string> = {
      fast: 'Hızlı Gönderi',
      'same-day': 'Gun İçinde',
      scheduled: 'Ileri Tarihli'
    };
    return map[this.shipment.serviceType];
  }

  get packageTypeText(): string {
    if (!this.shipment) {
      return '-';
    }
    if (this.shipment.packageType === 'diger' && this.shipment.customPackageLabel) {
      return this.shipment.customPackageLabel;
    }
    const map: Record<ShipmentRecord['packageType'], string> = {
      yemek: 'Yemek',
      hediye: 'Hediye',
      cicek: 'Cicek',
      evrak: 'Evrak',
      diger: 'Diger'
    };
    return map[this.shipment.packageType];
  }

  get flowItems(): string[] {
    if (!this.shipment) {
      return [];
    }
    const order: Array<{ key: ShipmentRecord['status']; text: string }> = [
      { key: 'created', text: 'Gönderi olusturuldu' },
      { key: 'assigned', text: 'Kurye atamasi yapildi' },
      { key: 'pickup_received', text: 'Kurye paketi teslim aldi' },
      { key: 'at_delivery_point', text: 'Kurye teslimat noktasina ulasti' },
      { key: 'transferred', text: 'Gönderi devredildi' },
      { key: 'completed', text: 'Teslimat tamamlandi' }
    ];

    if (this.shipment.status === 'cancelled') {
      return ['Gönderi olusturuldu', 'Gönderi iptal edildi'];
    }

    const currentIndex = order.findIndex((item) => item.key === this.shipment?.status);
    return order
      .filter((_item, index) => index <= (currentIndex === -1 ? 0 : currentIndex))
      .map((item) => item.text);
  }

  get timelineItems() {
    const history = [...(this.shipment?.statusHistory ?? [])]
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    if (history.length) {
      return history.map((entry) => ({
        ...entry,
        actorLabel: this.getActorLabel(entry.actorType),
        timeLabel: this.formatTimelineDate(entry.createdAt)
      }));
    }

    return this.flowItems.map((title, index) => ({
      key: `fallback-${index}`,
      title,
      description: '',
      actorType: 'system' as const,
      actorLabel: 'Sistem',
      createdAt: '',
      timeLabel: '-'
    }));
  }

  get canCancel(): boolean {
    if (!this.shipment) {
      return false;
    }
    return this.shipment.status !== 'completed' && this.shipment.status !== 'cancelled';
  }

  get hasLiveTracking(): boolean {
    return !!this.shipment?.carrierLiveLocation;
  }

  get isPoolWaiting(): boolean {
    return !!this.shipment && this.shipment.status === 'created' && this.shipment.dispatchStatus === 'unavailable';
  }

  get dispatchStatusText(): string {
    if (!this.shipment) {
      return '-';
    }

    const labels: Record<ShipmentRecord['dispatchStatus'], string> = {
      searching: 'Kurye araniyor',
      unavailable: 'Havuzda bekliyor',
      assigned: 'Kurye atandi'
    };

    return labels[this.shipment.dispatchStatus];
  }

  get trackingTargetText(): string {
    if (!this.shipment) {
      return '-';
    }

    return this.shipment.status === 'created' || this.shipment.status === 'assigned'
      ? this.shipment.pickup.addressLine
      : (this.shipment.dropoffs[0]?.addressLine ?? this.shipment.pickup.addressLine);
  }

  formatTimelineDate(value?: string | null): string {
    if (!value) {
      return '-';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return '-';
    }
    return new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  }

  get canReview(): boolean {
    return this.shipment?.status === 'completed' && !!this.shipment.assignedCarrier && !this.shipment.customerReview;
  }

  get canEditReview(): boolean {
    return this.shipment?.status === 'completed' && !!this.shipment.customerReview;
  }

  get existingReview(): CustomerReview | null {
    return this.shipment?.customerReview ?? null;
  }

  get invoiceNo(): string {
    if (!this.shipment) {
      return '-';
    }
    return `INV-SHP-${this.shipment._id.slice(-8).toUpperCase()}`;
  }

  get invoiceLines(): InvoiceLine[] {
    if (!this.shipment) {
      return [];
    }
    return [
      { label: 'Servis', value: this.serviceTypeText },
      { label: 'Araç', value: this.shipment.vehicleType === 'araba' ? 'Araba' : 'Motor' },
      { label: 'Paket Turu', value: this.packageTypeText },
      { label: 'Agirlik', value: `${this.shipment.weightTier} kg` },
      { label: 'Mesafe', value: `${this.shipment.distanceKm.toFixed(1)} km` },
      { label: 'Cikis', value: this.shipment.pickup.addressLine },
      { label: 'Teslimat', value: this.shipment.dropoffs.map((drop) => drop.addressLine).join(' / ') }
    ];
  }

  async cancelShipment(): Promise<void> {
    if (!this.shipment) {
      return;
    }

    const loading = await this.loadingController.create({ message: 'Guncelleniyor...' });
    await loading.present();

    try {
      this.shipment = await firstValueFrom(
        this.shipmentService.updateShipmentStatus(this.shipment._id, 'cancelled')
      );
      await this.alertService.success('Gönderi iptal edildi.');
    } catch (error: any) {
      const message = error?.error?.message || 'Gönderi iptal edilirken hata olustu.';
      await this.alertService.error(message);
    } finally {
      await loading.dismiss();
    }
  }

  async submitReview(): Promise<void> {
    if (!this.shipment || (!this.canReview && !this.canEditReview)) {
      return;
    }

    this.reviewSubmitting = true;
    try {
      const review = await firstValueFrom(
        this.customerReviewService.submitReview({
          operationType: 'shipment',
          operationId: this.shipment._id,
          rating: this.reviewRating,
          comment: this.reviewComment.trim() || undefined
        })
      );
      this.shipment = { ...this.shipment, customerReview: review };
      this.reviewEditing = false;
      await this.alertService.success('Degerlendirmeniz kaydedildi.');
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Degerlendirme kaydedilemedi.');
    } finally {
      this.reviewSubmitting = false;
    }
  }

  startReviewEdit(): void {
    if (!this.shipment?.customerReview) {
      return;
    }
    this.reviewRating = this.shipment.customerReview.rating;
    this.reviewComment = this.shipment.customerReview.comment || '';
    this.reviewEditing = true;
  }

  cancelReviewEdit(): void {
    this.reviewEditing = false;
    this.reviewRating = this.shipment?.customerReview?.rating || 5;
    this.reviewComment = this.shipment?.customerReview?.comment || '';
  }

  downloadInvoicePdf(): void {
    if (!this.shipment) {
      return;
    }
    this.invoiceService.downloadPdf({
      title: 'Gönderi Fatura Ozeti',
      invoiceNo: this.invoiceNo,
      operationNo: this.shipmentCode,
      operationType: this.serviceTypeText,
      createdAt: new Date(this.shipment.createdAt).toLocaleString('tr-TR'),
      status: this.statusText,
      totalAmount: `${this.shipment.totalPrice.toFixed(2)} TL`,
      routeSummary: `${this.shipment.pickup.addressLine} -> ${this.shipment.dropoffs.map((drop) => drop.addressLine).join(' / ')}`,
      details: this.invoiceLines
    });
  }

  focusLiveRoute(): void {
    if (!this.shipment?.carrierLiveLocation || !this.googleMap) {
      return;
    }

    const maps = window.google?.maps;
    if (!maps) {
      return;
    }

    const target =
      this.shipment.status === 'created' || this.shipment.status === 'assigned'
        ? this.shipment.pickup
        : this.shipment.dropoffs[0] ?? this.shipment.pickup;

    const bounds = new maps.LatLngBounds();
    bounds.extend({
      lat: this.shipment.carrierLiveLocation.lat,
      lng: this.shipment.carrierLiveLocation.lng
    });
    bounds.extend({ lat: target.lat, lng: target.lng });
    this.googleMap.fitBounds(bounds, 80);
  }

  private async loadShipment(id: string, silent = false): Promise<void> {
    if (silent) {
      if (this.silentRefreshInFlight) {
        return;
      }
      this.silentRefreshInFlight = true;
    }

    this.isLoading = true;
    const loading = silent ? null : await this.loadingController.create({ message: 'Detaylar yükleniyor...' });
    if (loading) {
      await loading.present();
    }

    try {
      this.shipment = await firstValueFrom(this.shipmentService.getShipmentById(id));
      this.shipmentCode = `GND-${this.shipment._id.slice(-6).toUpperCase()}`;
      this.syncTrackingMeta();
      await this.renderLiveMap();
    } catch (error: any) {
      if (!silent) {
        this.shipment = null;
        const message = error?.error?.message || 'Gönderi detayi alinamadi.';
        await this.alertService.error(message);
      }
    } finally {
      this.isLoading = false;
      if (silent) {
        this.silentRefreshInFlight = false;
      }
      if (loading) {
        await loading.dismiss();
      }
    }
  }

  private scheduleRealtimeRefresh(): void {
    if (!this.shipmentId) {
      return;
    }

    const now = Date.now();
    const throttleMs = 4000;
    const elapsed = now - this.lastRealtimeRefreshAt;

    if (elapsed >= throttleMs && !this.pendingRealtimeRefresh) {
      this.lastRealtimeRefreshAt = now;
      void this.loadShipment(this.shipmentId, true);
      return;
    }

    if (this.pendingRealtimeRefresh) {
      return;
    }

    this.pendingRealtimeRefresh = setTimeout(() => {
      this.pendingRealtimeRefresh = undefined;
      this.lastRealtimeRefreshAt = Date.now();
      if (this.shipmentId) {
        void this.loadShipment(this.shipmentId, true);
      }
    }, Math.max(800, throttleMs - elapsed));
  }

  private clearRealtimeSubscription(): void {
    if (this.pendingRealtimeRefresh) {
      clearTimeout(this.pendingRealtimeRefresh);
      this.pendingRealtimeRefresh = undefined;
    }
    if (this.realtimeSubscription) {
      this.realtimeSubscription.unsubscribe();
      this.realtimeSubscription = undefined;
    }
  }

  private syncTrackingMeta(): void {
    if (this.isPoolWaiting) {
      this.etaText = '-';
      this.liveDistanceText = this.shipment?.distanceKm ? `${this.shipment.distanceKm.toFixed(1)} km rota` : '-';
      this.liveStatus = 'Kurye aramasi havuzda devam ediyor';
      return;
    }

    if (!this.shipment?.carrierLiveLocation) {
      this.etaText = '-';
      this.liveDistanceText = '-';
      this.liveStatus = 'Kurye bilgisi bekleniyor';
      return;
    }

    this.etaText = this.shipment.etaMinutes ? `${this.shipment.etaMinutes} dk` : '-';
    this.liveDistanceText = this.shipment.distanceKm ? `${this.shipment.distanceKm.toFixed(1)} km rota` : '-';
    this.liveStatus = this.shipment.trackingTargetLabel || 'Kurye konumu guncelleniyor';
  }

  private getActorLabel(actorType: 'system' | 'customer' | 'carrier' | 'admin'): string {
    if (actorType === 'customer') return 'Musteri';
    if (actorType === 'carrier') return 'Kurye';
    if (actorType === 'admin') return 'Admin';
    return 'Sistem';
  }

  private async renderLiveMap(): Promise<void> {
    if (!this.liveMapRef?.nativeElement || !this.shipment?.carrierLiveLocation) {
      return;
    }

    if (!environment.googleMapsApiKey) {
      this.liveStatus = 'Harita API anahtari eksik';
      return;
    }

    try {
      await this.mapsLoader.load(environment.googleMapsApiKey);
      const maps = window.google.maps;
      const target =
        this.shipment.status === 'created' || this.shipment.status === 'assigned'
          ? this.shipment.pickup
          : this.shipment.dropoffs[0] ?? this.shipment.pickup;
      const courierPosition = {
        lat: this.shipment.carrierLiveLocation.lat,
        lng: this.shipment.carrierLiveLocation.lng
      };
      const rotation = this.getMarkerRotation(courierPosition, { lat: target.lat, lng: target.lng });

      if (!this.googleMap) {
        this.googleMap = new maps.Map(this.liveMapRef.nativeElement, {
          center: courierPosition,
          zoom: 13,
          disableDefaultUI: true,
          zoomControl: true,
          clickableIcons: false,
          gestureHandling: 'greedy',
          styles: [
            { featureType: 'poi', stylers: [{ visibility: 'off' }] },
            { featureType: 'transit', stylers: [{ visibility: 'off' }] },
            { featureType: 'road', elementType: 'geometry', stylers: [{ saturation: -20 }, { lightness: 10 }] },
            { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#cfe8ff' }] }
          ]
        });
        this.directionsRenderer = new maps.DirectionsRenderer({
          map: this.googleMap,
          suppressMarkers: true,
          polylineOptions: {
            strokeColor: '#1d79d8',
            strokeOpacity: 0.92,
            strokeWeight: 6
          }
        });
        this.courierMarker = new maps.Marker({
          map: this.googleMap,
          position: courierPosition,
          title: this.shipment.assignedCarrierName || 'Kurye',
          icon: this.createArrowIcon(maps, '#1d79d8', rotation),
          zIndex: 3
        });
        this.targetMarker = new maps.Marker({
          map: this.googleMap,
          position: { lat: target.lat, lng: target.lng },
          title: 'Hedef',
          icon: {
            path: maps.SymbolPath.CIRCLE,
            scale: 8,
            fillColor: '#ffffff',
            fillOpacity: 1,
            strokeColor: '#153d77',
            strokeWeight: 3
          },
          zIndex: 2
        });
        this.lastCourierPosition = courierPosition;
      } else {
        this.animateMarker(this.courierMarker, this.lastCourierPosition, courierPosition, '#1d79d8');
        this.targetMarker?.setPosition({ lat: target.lat, lng: target.lng });
        this.lastCourierPosition = courierPosition;
      }

      const directionsService = new maps.DirectionsService();
      directionsService.route(
        {
          origin: courierPosition,
          destination: { lat: target.lat, lng: target.lng },
          travelMode: maps.TravelMode.DRIVING
        },
        (result: any, status: string) => {
          if (status !== 'OK' || !result) {
            return;
          }

          this.directionsRenderer.setDirections(result);
          const leg = result.routes?.[0]?.legs?.[0];
          if (leg) {
            this.etaText = leg.duration?.text || this.etaText;
            this.liveDistanceText = leg.distance?.text || this.liveDistanceText;
          }
          const bounds = result.routes?.[0]?.bounds;
          if (bounds) {
            this.googleMap.fitBounds(bounds, 80);
          }
        }
      );
    } catch {
      this.liveStatus = 'Harita yüklenemedi';
    }
  }

  private createArrowIcon(maps: any, color: string, rotation: number) {
    return {
      path: maps.SymbolPath.FORWARD_CLOSED_ARROW,
      scale: 6,
      fillColor: color,
      fillOpacity: 1,
      strokeColor: '#ffffff',
      strokeWeight: 2,
      rotation
    };
  }

  private getMarkerRotation(
    from: { lat: number; lng: number },
    to: { lat: number; lng: number }
  ): number {
    const dy = to.lat - from.lat;
    const dx = to.lng - from.lng;
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    return angle + 90;
  }

  private animateMarker(
    marker: any,
    from: { lat: number; lng: number } | null,
    to: { lat: number; lng: number },
    color: string
  ): void {
    const maps = window.google?.maps;
    if (!maps || !marker) {
      return;
    }

    if (!from) {
      marker.setPosition(to);
      marker.setIcon(this.createArrowIcon(maps, color, 90));
      return;
    }

    const rotation = this.getMarkerRotation(from, to);
    marker.setIcon(this.createArrowIcon(maps, color, rotation));

    const start = performance.now();
    const duration = 700;

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      marker.setPosition({
        lat: from.lat + (to.lat - from.lat) * eased,
        lng: from.lng + (to.lng - from.lng) * eased
      });

      if (progress < 1) {
        requestAnimationFrame(step);
      }
    };

    requestAnimationFrame(step);
  }
}

