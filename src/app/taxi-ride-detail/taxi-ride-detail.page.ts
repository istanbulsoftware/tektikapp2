import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription, firstValueFrom } from 'rxjs';
import { environment } from 'src/environments/environment';
import { CustomerReview } from '../core/models/operation.models';
import { TaxiRideRecord } from '../core/models/taxi.models';
import { AlertService } from '../core/services/alert.service';
import { CustomerReviewService } from '../core/services/customer-review.service';
import { InvoiceLine, InvoiceService } from '../core/services/invoice.service';
import { RealtimeDispatchService } from '../core/services/realtime-dispatch.service';
import { TaxiService } from '../core/services/taxi.service';
import { GoogleMapsLoaderService } from '../shared/google-maps-loader.service';

@Component({
  selector: 'app-taxi-ride-detail',
  templateUrl: './taxi-ride-detail.page.html',
  styleUrls: ['./taxi-ride-detail.page.scss'],
  standalone: false,
})
export class TaxiRideDetailPage implements AfterViewInit, OnDestroy {
  @ViewChild('liveMapRef') liveMapRef?: ElementRef<HTMLDivElement>;
  ride: TaxiRideRecord | null = null;
  rideCode = '-';
  etaText = '-';
  liveDistanceText = '-';
  liveStatus = 'Surucu bilgisi bekleniyor';
  reviewRating = 5;
  reviewComment = '';
  reviewSubmitting = false;
  reviewEditing = false;
  private rideId: string | null = null;
  private googleMap: any;
  private directionsRenderer: any;
  private driverMarker: any;
  private targetMarker: any;
  private lastDriverPosition: { lat: number; lng: number } | null = null;
  private realtimeSubscription?: Subscription;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly taxiService: TaxiService,
    private readonly alertService: AlertService,
    private readonly customerReviewService: CustomerReviewService,
    private readonly invoiceService: InvoiceService,
    private readonly realtimeDispatchService: RealtimeDispatchService,
    private readonly mapsLoader: GoogleMapsLoaderService
  ) {}

  async ngAfterViewInit(): Promise<void> {
    this.rideId = this.route.snapshot.queryParamMap.get('id');
    if (!this.rideId) {
      await this.alertService.warning('Yolculuk secilmedi.');
      return;
    }

    await this.loadRide(this.rideId);
    this.realtimeSubscription = this.realtimeDispatchService.eventStream.subscribe((event) => {
      if (
        event.type === 'operation-update' &&
        event.payload.operationType === 'taxi_ride' &&
        event.payload.operationId === this.rideId
      ) {
        void this.loadRide(this.rideId!, true);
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
    if (!this.ride) {
      return '-';
    }

    const map: Record<TaxiRideRecord['status'], string> = {
      created: 'Olusturuldu',
      accepted: 'Surucu kabul etti',
      arrived: 'Surucu geldi',
      ongoing: 'Yolculuk basladi',
      completed: 'Tamamlandi',
      cancelled: 'Iptal edildi'
    };

    return map[this.ride.status];
  }

  get taxiTypeText(): string {
    if (!this.ride) {
      return '-';
    }
    const map: Record<TaxiRideRecord['taxiType'], string> = {
      sari: 'Sari Taksi',
      buyuk: 'Buyuk Taksi',
      luks: 'Luks Taksi'
    };
    return map[this.ride.taxiType];
  }

  get flowItems(): string[] {
    if (!this.ride) {
      return [];
    }

    const order: Array<{ key: TaxiRideRecord['status']; text: string }> = [
      { key: 'created', text: 'Taksi çağrısi olusturuldu' },
      { key: 'accepted', text: 'Surucu çağrınizi kabul etti' },
      { key: 'arrived', text: 'Surucu alim noktasina geldi' },
      { key: 'ongoing', text: 'Yolculuk basladi' },
      { key: 'completed', text: 'Yolculuk tamamlandi' }
    ];

    if (this.ride.status === 'cancelled') {
      return ['Taksi çağrısi olusturuldu', 'Yolculuk iptal edildi'];
    }

    const currentIndex = order.findIndex((item) => item.key === this.ride?.status);
    return order.filter((_item, index) => index <= (currentIndex === -1 ? 0 : currentIndex)).map((item) => item.text);
  }

  get canReview(): boolean {
    return this.ride?.status === 'completed' && !!this.ride.assignedCarrier && !this.ride.customerReview;
  }

  get canEditReview(): boolean {
    return this.ride?.status === 'completed' && !!this.ride.customerReview;
  }

  get existingReview(): CustomerReview | null {
    return this.ride?.customerReview ?? null;
  }

  get invoiceNo(): string {
    if (!this.ride) {
      return '-';
    }
    return `INV-TAX-${this.ride._id.slice(-8).toUpperCase()}`;
  }

  get invoiceLines(): InvoiceLine[] {
    if (!this.ride) {
      return [];
    }
    return [
      { label: 'Taksi Tipi', value: this.taxiTypeText },
      { label: 'Ödeme Tipi', value: this.ride.paymentType === 'cash' ? 'Nakit' : 'Kart' },
      { label: 'Mesafe', value: `${this.ride.distanceKm.toFixed(1)} km` },
      { label: 'Alis', value: this.ride.pickup.addressLine },
      { label: 'Varis', value: this.ride.destination.addressLine }
    ];
  }

  get trackingTargetText(): string {
    if (!this.ride) {
      return '-';
    }
    return this.ride.status === 'created' || this.ride.status === 'accepted'
      ? this.ride.pickup.addressLine
      : this.ride.destination.addressLine;
  }

  async submitReview(): Promise<void> {
    if (!this.ride || (!this.canReview && !this.canEditReview)) {
      return;
    }

    this.reviewSubmitting = true;
    try {
      const review = await firstValueFrom(
        this.customerReviewService.submitReview({
          operationType: 'taxi_ride',
          operationId: this.ride._id,
          rating: this.reviewRating,
          comment: this.reviewComment.trim() || undefined
        })
      );
      this.ride = { ...this.ride, customerReview: review };
      this.reviewEditing = false;
      await this.alertService.success('Degerlendirmeniz kaydedildi.');
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Degerlendirme kaydedilemedi.');
    } finally {
      this.reviewSubmitting = false;
    }
  }

  startReviewEdit(): void {
    if (!this.ride?.customerReview) {
      return;
    }
    this.reviewRating = this.ride.customerReview.rating;
    this.reviewComment = this.ride.customerReview.comment || '';
    this.reviewEditing = true;
  }

  cancelReviewEdit(): void {
    this.reviewEditing = false;
    this.reviewRating = this.ride?.customerReview?.rating || 5;
    this.reviewComment = this.ride?.customerReview?.comment || '';
  }

  downloadInvoicePdf(): void {
    if (!this.ride) {
      return;
    }
    this.invoiceService.downloadPdf({
      title: 'Taksi Yolculugu Fatura Ozeti',
      invoiceNo: this.invoiceNo,
      operationNo: this.rideCode,
      operationType: this.taxiTypeText,
      createdAt: new Date(this.ride.createdAt).toLocaleString('tr-TR'),
      status: this.statusText,
      totalAmount: `${this.ride.estimatedFare.toFixed(2)} TL`,
      routeSummary: `${this.ride.pickup.addressLine} -> ${this.ride.destination.addressLine}`,
      details: this.invoiceLines
    });
  }

  focusLiveRoute(): void {
    if (!this.ride?.carrierLiveLocation || !this.googleMap) {
      return;
    }

    const maps = window.google?.maps;
    if (!maps) {
      return;
    }

    const target =
      this.ride.status === 'created' || this.ride.status === 'accepted'
        ? this.ride.pickup
        : this.ride.destination;
    const bounds = new maps.LatLngBounds();
    bounds.extend({ lat: this.ride.carrierLiveLocation.lat, lng: this.ride.carrierLiveLocation.lng });
    bounds.extend({ lat: target.lat, lng: target.lng });
    this.googleMap.fitBounds(bounds, 80);
  }

  private async loadRide(id: string, silent = false): Promise<void> {
    try {
      this.ride = await firstValueFrom(this.taxiService.getRideById(id));
      this.rideCode = `TRP-${this.ride._id.slice(-6).toUpperCase()}`;
      this.syncTrackingMeta();
      await this.renderLiveMap();
    } catch (error: any) {
      if (!silent) {
        await this.alertService.error(error?.error?.message || 'Yolculuk detayi alinamadi.');
      }
    }
  }

  private syncTrackingMeta(): void {
    if (!this.ride?.carrierLiveLocation) {
      this.etaText = '-';
      this.liveDistanceText = '-';
      this.liveStatus = 'Surucu bilgisi bekleniyor';
      return;
    }

    this.etaText = this.ride.etaMinutes ? `${this.ride.etaMinutes} dk` : '-';
    this.liveStatus = this.ride.trackingTargetLabel || 'Surucu rota uzerinde';
  }

  private async renderLiveMap(): Promise<void> {
    if (!this.liveMapRef?.nativeElement || !this.ride?.carrierLiveLocation) {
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
        this.ride.status === 'created' || this.ride.status === 'accepted'
          ? this.ride.pickup
          : this.ride.destination;
      const driverPosition = {
        lat: this.ride.carrierLiveLocation.lat,
        lng: this.ride.carrierLiveLocation.lng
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
            { featureType: 'road', elementType: 'geometry', stylers: [{ saturation: -25 }, { lightness: 10 }] },
            { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#d7d0ff' }] }
          ]
        });
        this.directionsRenderer = new maps.DirectionsRenderer({
          map: this.googleMap,
          suppressMarkers: true,
          polylineOptions: {
            strokeColor: '#6e47d6',
            strokeOpacity: 0.9,
            strokeWeight: 6
          }
        });
        this.driverMarker = new maps.Marker({
          map: this.googleMap,
          position: driverPosition,
          title: this.ride.assignedCarrierName || 'Surucu',
          icon: this.createArrowIcon(maps, '#6e47d6', rotation),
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
            strokeColor: '#4f33b6',
            strokeWeight: 3
          },
          zIndex: 2
        });
        this.lastDriverPosition = driverPosition;
      } else {
        this.animateMarker(this.driverMarker, this.lastDriverPosition, driverPosition, '#6e47d6');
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

