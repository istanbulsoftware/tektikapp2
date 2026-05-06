import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription, firstValueFrom } from 'rxjs';
import { environment } from 'src/environments/environment';
import { CustomerReview } from '../core/models/operation.models';
import { TowRequestRecord } from '../core/models/tow.models';
import { AlertService } from '../core/services/alert.service';
import { CustomerReviewService } from '../core/services/customer-review.service';
import { InvoiceLine, InvoiceService } from '../core/services/invoice.service';
import { RealtimeDispatchService } from '../core/services/realtime-dispatch.service';
import { TowService } from '../core/services/tow.service';
import { GoogleMapsLoaderService } from '../shared/google-maps-loader.service';

@Component({
  selector: 'app-tow-request-detail',
  templateUrl: './tow-request-detail.page.html',
  styleUrls: ['./tow-request-detail.page.scss'],
  standalone: false,
})
export class TowRequestDetailPage implements AfterViewInit, OnDestroy {
  @ViewChild('liveMapRef') liveMapRef?: ElementRef<HTMLDivElement>;
  request: TowRequestRecord | null = null;
  requestCode = '-';
  etaText = '-';
  liveDistanceText = '-';
  liveStatus = 'Ekip bilgisi bekleniyor';
  reviewRating = 5;
  reviewComment = '';
  reviewSubmitting = false;
  reviewEditing = false;
  private requestId: string | null = null;
  private googleMap: any;
  private directionsRenderer: any;
  private driverMarker: any;
  private targetMarker: any;
  private lastDriverPosition: { lat: number; lng: number } | null = null;
  private realtimeSubscription?: Subscription;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly towService: TowService,
    private readonly alertService: AlertService,
    private readonly customerReviewService: CustomerReviewService,
    private readonly invoiceService: InvoiceService,
    private readonly realtimeDispatchService: RealtimeDispatchService,
    private readonly mapsLoader: GoogleMapsLoaderService
  ) {}

  async ngAfterViewInit(): Promise<void> {
    this.requestId = this.route.snapshot.queryParamMap.get('id');
    if (!this.requestId) {
      await this.alertService.warning('Talep secilmedi.');
      return;
    }

    await this.loadRequest(this.requestId);
    this.realtimeSubscription = this.realtimeDispatchService.eventStream.subscribe((event) => {
      if (
        event.type === 'operation-update' &&
        event.payload.operationType === 'tow_request' &&
        event.payload.operationId === this.requestId
      ) {
        void this.loadRequest(this.requestId!, true);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.realtimeSubscription) {
      this.realtimeSubscription.unsubscribe();
      this.realtimeSubscription = undefined;
    }
  }

  get statusText(): string {
    if (!this.request) return '-';
    const map: Record<TowRequestRecord['status'], string> = {
      created: 'Talep acildi',
      accepted: 'Ekip kabul etti',
      on_way: 'Ekip geliyor',
      loading: 'Araç yükleniyor',
      towed: 'Cekim yapiliyor',
      completed: 'Tamamlandi',
      cancelled: 'Iptal edildi'
    };
    return map[this.request.status];
  }

  get flowItems(): string[] {
    if (!this.request) return [];
    const order: Array<{ key: TowRequestRecord['status']; text: string }> = [
      { key: 'created', text: 'Talep acildi' },
      { key: 'accepted', text: 'Yol yardim ekibi kabul etti' },
      { key: 'on_way', text: 'Ekip geliyor' },
      { key: 'loading', text: 'Araç yükleniyor' },
      { key: 'towed', text: 'Cekim işlemi basladi' },
      { key: 'completed', text: 'Operasyon tamamlandi' }
    ];
    if (this.request.status === 'cancelled') {
      return ['Talep acildi', 'Talep iptal edildi'];
    }
    const currentIndex = order.findIndex((item) => item.key === this.request?.status);
    return order.filter((_item, index) => index <= (currentIndex === -1 ? 0 : currentIndex)).map((item) => item.text);
  }

  get canReview(): boolean {
    return this.request?.status === 'completed' && !!this.request.assignedCarrier && !this.request.customerReview;
  }

  get canEditReview(): boolean {
    return this.request?.status === 'completed' && !!this.request.customerReview;
  }

  get existingReview(): CustomerReview | null {
    return this.request?.customerReview ?? null;
  }

  get invoiceNo(): string {
    if (!this.request) {
      return '-';
    }
    return `INV-TOW-${this.request._id.slice(-8).toUpperCase()}`;
  }

  get invoiceLines(): InvoiceLine[] {
    if (!this.request) {
      return [];
    }
    return [
      { label: 'Araç Tipi', value: this.request.vehicleType },
      { label: 'Araç Durumu', value: this.request.vehicleCondition === 'running' ? 'Calisir' : 'Calismaz' },
      { label: 'Mesafe', value: `${this.request.distanceKm.toFixed(1)} km` },
      { label: 'Araç Konumu', value: this.request.pickup.addressLine },
      { label: 'Hedef', value: this.request.destination.addressLine },
      { label: 'Not', value: this.request.note || '-' }
    ];
  }

  get trackingTargetText(): string {
    if (!this.request) {
      return '-';
    }
    return this.request.status === 'created' || this.request.status === 'accepted' || this.request.status === 'on_way'
      ? this.request.pickup.addressLine
      : this.request.destination.addressLine;
  }

  async submitReview(): Promise<void> {
    if (!this.request || (!this.canReview && !this.canEditReview)) {
      return;
    }

    this.reviewSubmitting = true;
    try {
      const review = await firstValueFrom(
        this.customerReviewService.submitReview({
          operationType: 'tow_request',
          operationId: this.request._id,
          rating: this.reviewRating,
          comment: this.reviewComment.trim() || undefined
        })
      );
      this.request = { ...this.request, customerReview: review };
      this.reviewEditing = false;
      await this.alertService.success('Degerlendirmeniz kaydedildi.');
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Degerlendirme kaydedilemedi.');
    } finally {
      this.reviewSubmitting = false;
    }
  }

  startReviewEdit(): void {
    if (!this.request?.customerReview) {
      return;
    }
    this.reviewRating = this.request.customerReview.rating;
    this.reviewComment = this.request.customerReview.comment || '';
    this.reviewEditing = true;
  }

  cancelReviewEdit(): void {
    this.reviewEditing = false;
    this.reviewRating = this.request?.customerReview?.rating || 5;
    this.reviewComment = this.request?.customerReview?.comment || '';
  }

  downloadInvoicePdf(): void {
    if (!this.request) {
      return;
    }
    this.invoiceService.downloadPdf({
      title: 'Yol Yardim Fatura Ozeti',
      invoiceNo: this.invoiceNo,
      operationNo: this.requestCode,
      operationType: 'Yol Yardim',
      createdAt: new Date(this.request.createdAt).toLocaleString('tr-TR'),
      status: this.statusText,
      totalAmount: `${this.request.estimatedPrice.toFixed(2)} TL`,
      routeSummary: `${this.request.pickup.addressLine} -> ${this.request.destination.addressLine}`,
      details: this.invoiceLines
    });
  }

  focusLiveRoute(): void {
    if (!this.request?.carrierLiveLocation || !this.googleMap) {
      return;
    }

    const maps = window.google?.maps;
    if (!maps) {
      return;
    }

    const target =
      this.request.status === 'created' || this.request.status === 'accepted' || this.request.status === 'on_way'
        ? this.request.pickup
        : this.request.destination;
    const bounds = new maps.LatLngBounds();
    bounds.extend({ lat: this.request.carrierLiveLocation.lat, lng: this.request.carrierLiveLocation.lng });
    bounds.extend({ lat: target.lat, lng: target.lng });
    this.googleMap.fitBounds(bounds, 80);
  }

  private async loadRequest(id: string, silent = false): Promise<void> {
    try {
      this.request = await firstValueFrom(this.towService.getTowRequestById(id));
      this.requestCode = `TOW-${this.request._id.slice(-6).toUpperCase()}`;
      this.syncTrackingMeta();
      await this.renderLiveMap();
    } catch (error: any) {
      if (!silent) {
        await this.alertService.error(error?.error?.message || 'Talep detayi alinamadi.');
      }
    }
  }

  private syncTrackingMeta(): void {
    if (!this.request?.carrierLiveLocation) {
      this.etaText = '-';
      this.liveDistanceText = '-';
      this.liveStatus = 'Ekip bilgisi bekleniyor';
      return;
    }

    this.etaText = this.request.etaMinutes ? `${this.request.etaMinutes} dk` : '-';
    this.liveStatus = this.request.trackingTargetLabel || 'Ekip rota uzerinde';
  }

  private async renderLiveMap(): Promise<void> {
    if (!this.liveMapRef?.nativeElement || !this.request?.carrierLiveLocation) {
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
        this.request.status === 'created' || this.request.status === 'accepted' || this.request.status === 'on_way'
          ? this.request.pickup
          : this.request.destination;
      const driverPosition = {
        lat: this.request.carrierLiveLocation.lat,
        lng: this.request.carrierLiveLocation.lng
      };
      const rotation = this.getMarkerRotation(driverPosition, { lat: target.lat, lng: target.lng });

      if (!this.googleMap) {
        this.googleMap = new maps.Map(this.liveMapRef.nativeElement, {
          center: driverPosition,
          zoom: 13,
          disableDefaultUI: true,
          zoomControl: true,
          clickableIcons: false,
          gestureHandling: 'greedy',
          styles: [
            { featureType: 'poi', stylers: [{ visibility: 'off' }] },
            { featureType: 'transit', stylers: [{ visibility: 'off' }] },
            { featureType: 'road', elementType: 'geometry', stylers: [{ saturation: -30 }, { lightness: 8 }] },
            { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#ffe1e1' }] }
          ]
        });
        this.directionsRenderer = new maps.DirectionsRenderer({
          map: this.googleMap,
          suppressMarkers: true,
          polylineOptions: {
            strokeColor: '#cc3f3f',
            strokeOpacity: 0.9,
            strokeWeight: 6
          }
        });
        this.driverMarker = new maps.Marker({
          map: this.googleMap,
          position: driverPosition,
          title: this.request.assignedCarrierName || 'Ekip',
          icon: this.createArrowIcon(maps, '#cc3f3f', rotation),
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
            strokeColor: '#9e2929',
            strokeWeight: 3
          },
          zIndex: 2
        });
        this.lastDriverPosition = driverPosition;
      } else {
        this.animateMarker(this.driverMarker, this.lastDriverPosition, driverPosition, '#cc3f3f');
        this.targetMarker.setPosition({ lat: target.lat, lng: target.lng });
        this.lastDriverPosition = driverPosition;
      }

      const directionsService = new maps.DirectionsService();
      directionsService.route(
        {
          origin: driverPosition,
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

