import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription, firstValueFrom } from 'rxjs';
import { environment } from 'src/environments/environment';
import { ShipmentRecord } from '../core/models/shipment.models';
import { AlertService } from '../core/services/alert.service';
import { RealtimeDispatchService } from '../core/services/realtime-dispatch.service';
import { ShipmentService } from '../core/services/shipment.service';
import { GoogleMapsLoaderService } from '../shared/google-maps-loader.service';

@Component({
  selector: 'app-shipment-map-track',
  templateUrl: './shipment-map-track.page.html',
  styleUrls: ['./shipment-map-track.page.scss'],
  standalone: false,
})
export class ShipmentMapTrackPage implements AfterViewInit, OnDestroy {
  @ViewChild('mapRef') mapRef?: ElementRef<HTMLDivElement>;

  etaText = '-';
  liveStatus = 'Kurye bilgisi bekleniyor';
  liveDistance = '-';
  mapModeLabel = 'Rota onizlemesi';
  shipmentId: string | null = null;
  private shipment: ShipmentRecord | null = null;
  private isViewReady = false;
  private googleMap: any;
  private directionsRenderer: any;
  private courierMarker: any;
  private targetMarker: any;
  private pickupMarker: any;
  private realtimeSubscription?: Subscription;
  private lastRealtimeRefreshAt = 0;
  private pendingRealtimeRefresh?: ReturnType<typeof setTimeout>;
  private silentRefreshInFlight = false;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly mapsLoader: GoogleMapsLoaderService,
    private readonly shipmentService: ShipmentService,
    private readonly alertService: AlertService,
    private readonly realtimeDispatchService: RealtimeDispatchService
  ) {}

  async ngAfterViewInit(): Promise<void> {
    this.isViewReady = true;
    if (this.shipment) {
      await this.initializeMap();
    }
  }

  async ionViewWillEnter(): Promise<void> {
    this.shipmentId = this.route.snapshot.queryParamMap.get('id');
    if (!this.shipmentId) {
      this.liveStatus = 'Gönderi secilmedi';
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

  ngOnDestroy(): void {
    this.clearRealtimeSubscription();
  }

  ionViewDidLeave(): void {
    this.clearRealtimeSubscription();
  }

  get stepStates(): Array<{ label: string; active: boolean }> {
    const status = this.shipment?.status;
    return [
      {
        label: 'Kurye bulundu',
        active:
          status === 'assigned' ||
          status === 'pickup_received' ||
          status === 'at_delivery_point' ||
          status === 'transferred' ||
          status === 'completed'
      },
      {
        label: 'Teslim alindi',
        active:
          status === 'pickup_received' ||
          status === 'at_delivery_point' ||
          status === 'transferred' ||
          status === 'completed'
      },
      {
        label: 'Teslimat yaklasti',
        active: status === 'at_delivery_point' || status === 'transferred' || status === 'completed'
      }
    ];
  }

  get canRenderMap(): boolean {
    return !!this.shipment;
  }

  get targetAddressText(): string {
    if (!this.shipment) {
      return '-';
    }

    const target =
      this.shipment.status === 'created' || this.shipment.status === 'assigned'
        ? this.shipment.pickup
        : this.shipment.dropoffs[0] ?? this.shipment.pickup;

    return target.addressLine;
  }

  private async loadShipment(id: string, silent = false): Promise<void> {
    if (silent) {
      if (this.silentRefreshInFlight) {
        return;
      }
      this.silentRefreshInFlight = true;
    }

    try {
      this.shipment = await firstValueFrom(this.shipmentService.getShipmentById(id));
      this.syncMeta();
      if (this.isViewReady) {
        await this.initializeMap();
      }
    } catch (error: any) {
      if (!silent) {
        await this.alertService.error(error?.error?.message || 'Canli takip bilgisi alinamadi.');
      }
      this.liveStatus = 'Canli takip bilgisi alinamadi';
    } finally {
      if (silent) {
        this.silentRefreshInFlight = false;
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
    this.realtimeSubscription?.unsubscribe();
    this.realtimeSubscription = undefined;
  }

  private syncMeta(): void {
    if (!this.shipment) {
      this.etaText = '-';
      this.liveDistance = '-';
      this.liveStatus = 'Gönderi bilgisi bekleniyor';
      this.mapModeLabel = 'Rota onizlemesi';
      return;
    }

    if (!this.shipment.carrierLiveLocation) {
      this.etaText = '-';
      this.liveDistance = this.shipment.distanceKm ? `${this.shipment.distanceKm.toFixed(1)} km rota` : '-';
      this.liveStatus =
        this.shipment.dispatchStatus === 'searching'
          ? 'Kurye araniyor'
          : this.shipment.dispatchStatus === 'unavailable'
            ? 'Kurye havuzda bekliyor'
            : this.shipment.status === 'completed'
              ? 'Teslimat tamamlandi'
              : 'Kurye konumu henüz paylasilmiyor';
      this.mapModeLabel = 'Rota onizlemesi';
      return;
    }

    this.etaText = this.shipment.etaMinutes ? `${this.shipment.etaMinutes} dk` : '-';
    this.liveDistance = this.shipment.distanceKm ? `${this.shipment.distanceKm.toFixed(1)} km rota` : '-';
    this.liveStatus = this.shipment.trackingTargetLabel || 'Kurye rota uzerinde ilerliyor';
    this.mapModeLabel = 'Canli kurye takibi';
  }

  private async initializeMap(): Promise<void> {
    if (!this.mapRef?.nativeElement || !this.shipment) {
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
      const courierPosition = this.shipment.carrierLiveLocation
        ? {
            lat: this.shipment.carrierLiveLocation.lat,
            lng: this.shipment.carrierLiveLocation.lng
          }
        : null;
      const mapCenter = courierPosition ?? { lat: this.shipment.pickup.lat, lng: this.shipment.pickup.lng };

      if (!this.googleMap) {
        this.googleMap = new maps.Map(this.mapRef.nativeElement, {
          center: mapCenter,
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
            strokeOpacity: 0.9,
            strokeWeight: 6
          }
        });

        this.pickupMarker = new maps.Marker({
          map: this.googleMap,
          position: { lat: this.shipment.pickup.lat, lng: this.shipment.pickup.lng },
          title: this.shipment.pickup.label || 'Cikis',
          icon: {
            path: maps.SymbolPath.CIRCLE,
            scale: 7,
            fillColor: '#5ea7f4',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 2
          }
        });

        this.targetMarker = new maps.Marker({
          map: this.googleMap,
          position: { lat: target.lat, lng: target.lng },
          title: 'Hedef',
          icon: {
            path: maps.SymbolPath.CIRCLE,
            scale: 8,
            fillColor: '#88c45a',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 2
          }
        });
      } else {
        this.googleMap.setCenter(mapCenter);
        this.pickupMarker?.setPosition({ lat: this.shipment.pickup.lat, lng: this.shipment.pickup.lng });
        this.targetMarker?.setPosition({ lat: target.lat, lng: target.lng });
      }

      if (courierPosition) {
        if (!this.courierMarker) {
          this.courierMarker = new maps.Marker({
            map: this.googleMap,
            position: courierPosition,
            title: this.shipment.assignedCarrierName || 'Kurye'
          });
        } else {
          this.courierMarker.setPosition(courierPosition);
        }
      } else if (this.courierMarker) {
        this.courierMarker.setMap(null);
        this.courierMarker = null;
      }

      const bounds = new maps.LatLngBounds();
      bounds.extend({ lat: this.shipment.pickup.lat, lng: this.shipment.pickup.lng });
      bounds.extend({ lat: target.lat, lng: target.lng });
      if (courierPosition) {
        bounds.extend(courierPosition);
      }

      const directionsService = new maps.DirectionsService();
      directionsService.route(
        {
          origin: courierPosition ?? { lat: this.shipment.pickup.lat, lng: this.shipment.pickup.lng },
          destination: { lat: target.lat, lng: target.lng },
          travelMode: maps.TravelMode.DRIVING
        },
        (result: any, status: string) => {
          if (status !== 'OK' || !result) {
            this.googleMap.fitBounds(bounds, 140);
            this.limitOverZoom();
            return;
          }

          this.directionsRenderer.setDirections(result);
          const leg = result.routes?.[0]?.legs?.[0];
          if (leg) {
            if (courierPosition) {
              this.etaText = leg.duration?.text || this.etaText;
            }
            this.liveDistance = leg.distance?.text || this.liveDistance;
          }

          const routeBounds = result.routes?.[0]?.bounds;
          if (routeBounds) {
            this.googleMap.fitBounds(routeBounds, 140);
            this.limitOverZoom();
            return;
          }

          this.googleMap.fitBounds(bounds, 140);
          this.limitOverZoom();
        }
      );
    } catch {
      this.liveStatus = 'Harita yüklenemedi';
    }
  }

  private limitOverZoom(): void {
    if (!this.googleMap) {
      return;
    }

    const currentZoom = this.googleMap.getZoom?.();
    if (typeof currentZoom === 'number' && currentZoom > 15) {
      this.googleMap.setZoom(15);
    }
  }
}

