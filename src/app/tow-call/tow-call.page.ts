import { Component, ElementRef, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoadingController } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { environment } from 'src/environments/environment';
import { UserAddress } from '../core/models/address.models';
import { GoogleMapsLoaderService } from '../shared/google-maps-loader.service';
import { AddressBookService } from '../core/services/address-book.service';
import { AlertService } from '../core/services/alert.service';
import { CreateTowRequestPayload, TowVehicleCondition, TowVehicleType } from '../core/models/tow.models';
import { TowService } from '../core/services/tow.service';
import { DispatchInsights, DispatchService } from '../core/services/dispatch.service';

type TowAddress = {
  title: string;
  address: string;
  lat: number;
  lng: number;
};

type VehicleOption = {
  id: TowVehicleType;
  label: string;
};

type VehicleConditionOption = {
  id: TowVehicleCondition;
  label: string;
};

@Component({
  selector: 'app-tow-call',
  templateUrl: './tow-call.page.html',
  styleUrls: ['./tow-call.page.scss'],
  standalone: false,
})
export class TowCallPage {
  @ViewChild('mapCanvas', { static: false }) mapCanvas?: ElementRef<HTMLDivElement>;

  selectedVehicleType: TowVehicleType = 'binek';
  selectedVehicleCondition: TowVehicleCondition = 'running';
  vehicleOptions: VehicleOption[] = [
    { id: 'binek', label: 'Binek' },
    { id: 'suv', label: 'SUV' },
    { id: 'minibus', label: 'Minibus' },
  ];
  conditionOptions: VehicleConditionOption[] = [
    { id: 'running', label: 'Araç calisiyor' },
    { id: 'not_running', label: 'Araç calismiyor' },
  ];

  pickupAddress: TowAddress = {
    title: 'Araç Konumu',
    address: 'Barbaros, Maresal Sk. 16/3, Uskudar/Istanbul',
    lat: 41.0402,
    lng: 29.0095
  };
  destinationAddress: TowAddress = {
    title: 'Servis Noktasi',
    address: 'Sanayi Mah. Servis Alani, Uskudar',
    lat: 41.047,
    lng: 29.018
  };

  note = '';
  distanceKm = 0;
  isSubmitting = false;
  isAddressModalOpen = false;
  addressTarget: 'pickup' | 'destination' = 'pickup';
  savedAddresses: UserAddress[] = [];
  dispatchInsight: DispatchInsights | null = null;

  private map?: any;
  private pickupMarker?: any;
  private destinationMarker?: any;
  private directionsService?: any;
  private directionsRenderer?: any;
  private lastRepeatId: string | null = null;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly googleMapsLoader: GoogleMapsLoaderService,
    private readonly addressBookService: AddressBookService,
    private readonly dispatchService: DispatchService,
    private readonly towService: TowService,
    private readonly loadingController: LoadingController,
    private readonly alertService: AlertService,
    private readonly router: Router
  ) {}

  async ionViewDidEnter(): Promise<void> {
    await this.loadSavedAddresses();
    await this.initMap();
    await this.loadRepeatPayloadIfNeeded();
    await this.loadFavoriteRouteIfNeeded();
    await this.refreshDispatchInsights();
  }

  get estimatedPrice(): number {
    const baseByVehicle: Record<TowVehicleType, number> = {
      binek: 950,
      suv: 1200,
      minibus: 1450
    };
    const kmExtra = this.distanceKm * 38;
    return Math.round((baseByVehicle[this.selectedVehicleType] + kmExtra) * 100) / 100;
  }

  get estimatedWaitMinutes(): number {
    if (this.dispatchInsight) {
      return this.dispatchInsight.estimatedWaitMinutes;
    }
    const distance = this.distanceKm || 4;
    const vehicleFactor: Record<TowVehicleType, number> = {
      binek: 1,
      suv: 1.12,
      minibus: 1.24,
    };
    const conditionFactor = this.selectedVehicleCondition === 'not_running' ? 1.2 : 1;
    return Math.max(6, Math.round(distance * 1.4 * (vehicleFactor[this.selectedVehicleType] || 1) * conditionFactor));
  }

  get demandLabel(): string {
    const wait = this.estimatedWaitMinutes;
    if (wait <= 7) {
      return 'Hızlı müsaitlik';
    }
    if (wait <= 11) {
      return 'Normal müsaitlik';
    }
    return 'Sinirli müsaitlik';
  }

  get demandTone(): 'low' | 'medium' | 'high' {
    if (this.dispatchInsight) {
      return this.dispatchInsight.demandLevel;
    }
    const wait = this.estimatedWaitMinutes;
    if (wait <= 7) {
      return 'low';
    }
    if (wait <= 11) {
      return 'medium';
    }
    return 'high';
  }

  async locatePickup(): Promise<void> {
    if (!navigator.geolocation || !this.map) {
      return;
    }
    navigator.geolocation.getCurrentPosition(async (position) => {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      this.pickupAddress = {
        ...this.pickupAddress,
        address: await this.reverseGeocode(lat, lng),
        lat,
        lng
      };
      await this.drawRoute();
    });
  }

  openAddressModal(target: 'pickup' | 'destination'): void {
    this.addressTarget = target;
    this.isAddressModalOpen = true;
  }

  closeAddressModal(): void {
    this.isAddressModalOpen = false;
  }

  async chooseAddress(item: UserAddress): Promise<void> {
    const selected: TowAddress = {
      title: this.addressTarget === 'pickup' ? 'Araç Konumu' : 'Cekim Noktasi',
      address: item.addressLine,
      lat: item.lat,
      lng: item.lng,
    };

    if (this.addressTarget === 'pickup') {
      this.pickupAddress = selected;
    } else {
      this.destinationAddress = selected;
    }

    this.closeAddressModal();
    await this.drawRoute();
  }

  selectVehicleType(type: TowVehicleType): void {
    this.selectedVehicleType = type;
    void this.refreshDispatchInsights();
  }

  selectVehicleCondition(condition: TowVehicleCondition): void {
    this.selectedVehicleCondition = condition;
    void this.refreshDispatchInsights();
  }

  get dispatchHintText(): string {
    if (!this.dispatchInsight) {
      return 'Yakin yol yardim ekipleri sirayla bilgilendiriliyor';
    }
    return `${this.dispatchInsight.availableCandidates} müsait ekip · ${this.dispatchInsight.dispatchRetrySec} sn aralik`;
  }

  async createTowRequest(): Promise<void> {
    const payload: CreateTowRequestPayload = {
      pickup: {
        label: this.pickupAddress.title,
        addressLine: this.pickupAddress.address,
        lat: this.pickupAddress.lat,
        lng: this.pickupAddress.lng
      },
      destination: {
        label: this.destinationAddress.title,
        addressLine: this.destinationAddress.address,
        lat: this.destinationAddress.lat,
        lng: this.destinationAddress.lng
      },
      vehicleType: this.selectedVehicleType,
      vehicleCondition: this.selectedVehicleCondition,
      note: this.note.trim() || undefined,
      distanceKm: this.distanceKm,
      estimatedPrice: this.estimatedPrice
    };

    this.isSubmitting = true;
    const loading = await this.loadingController.create({ message: 'Yol Yardim talebi olusturuluyor...' });
    await loading.present();
    try {
      const created = await firstValueFrom(this.towService.createTowRequest(payload));
      void firstValueFrom(this.addressBookService.trackFavoriteRoute({
        mode: 'tow',
        originLabel: payload.pickup.label,
        originAddressLine: payload.pickup.addressLine,
        originLat: payload.pickup.lat,
        originLng: payload.pickup.lng,
        destinationLabel: payload.destination.label,
        destinationAddressLine: payload.destination.addressLine,
        destinationLat: payload.destination.lat,
        destinationLng: payload.destination.lng
      })).catch(() => undefined);
      await this.router.navigate(['/operation-search'], { queryParams: { type: 'tow', id: created._id } });
    } catch (error: any) {
      const message = error?.error?.message || 'Yol Yardim talebi olusturulamadi.';
      await this.alertService.error(message);
    } finally {
      this.isSubmitting = false;
      await loading.dismiss();
    }
  }

  private async initMap(): Promise<void> {
    if (this.map || !this.mapCanvas?.nativeElement) {
      return;
    }
    await this.googleMapsLoader.load(environment.googleMapsApiKey);
    const maps = window.google.maps;
    this.map = new maps.Map(this.mapCanvas.nativeElement, {
      center: { lat: this.pickupAddress.lat, lng: this.pickupAddress.lng },
      zoom: 13,
      disableDefaultUI: true,
      gestureHandling: 'greedy'
    });
    this.directionsService = new maps.DirectionsService();
    this.directionsRenderer = new maps.DirectionsRenderer({
      suppressMarkers: true,
      polylineOptions: { strokeColor: '#cc3f3f', strokeWeight: 5 }
    });
    this.directionsRenderer.setMap(this.map);
    await this.drawRoute();
  }

  private async drawRoute(): Promise<void> {
    if (!this.map || !this.directionsService || !this.directionsRenderer) {
      return;
    }
    const maps = window.google.maps;
    if (this.pickupMarker) this.pickupMarker.setMap(null);
    if (this.destinationMarker) this.destinationMarker.setMap(null);

    this.pickupMarker = new maps.Marker({
      position: { lat: this.pickupAddress.lat, lng: this.pickupAddress.lng },
      map: this.map,
      icon: {
        path: maps.SymbolPath.CIRCLE,
        scale: 8,
        fillColor: '#d9534f',
        fillOpacity: 1,
        strokeColor: '#fff',
        strokeWeight: 3
      }
    });
    this.destinationMarker = new maps.Marker({
      position: { lat: this.destinationAddress.lat, lng: this.destinationAddress.lng },
      map: this.map,
      icon: {
        path: maps.SymbolPath.BACKWARD_CLOSED_ARROW,
        scale: 6,
        fillColor: '#8a1e1e',
        fillOpacity: 1,
        strokeColor: '#fff',
        strokeWeight: 2
      }
    });

    await new Promise<void>((resolve) => {
      this.directionsService.route(
        {
          origin: { lat: this.pickupAddress.lat, lng: this.pickupAddress.lng },
          destination: { lat: this.destinationAddress.lat, lng: this.destinationAddress.lng },
          travelMode: maps.TravelMode.DRIVING
        },
        (result: any, status: string) => {
          if (status === 'OK' && result) {
            this.directionsRenderer.setDirections(result);
            const legs = result.routes?.[0]?.legs ?? [];
            const meters = legs.reduce((sum: number, leg: any) => sum + (leg?.distance?.value ?? 0), 0);
            this.distanceKm = Math.round((meters / 1000) * 10) / 10;
            void this.refreshDispatchInsights();
          }
          resolve();
        }
      );
    });
  }

  private async refreshDispatchInsights(): Promise<void> {
    try {
      this.dispatchInsight = await firstValueFrom(
        this.dispatchService.getInsights({
          mode: 'tow',
          distanceKm: this.distanceKm || 0,
          variant: this.selectedVehicleType,
          condition: this.selectedVehicleCondition,
        })
      );
    } catch {
      this.dispatchInsight = null;
    }
  }

  private async loadRepeatPayloadIfNeeded(): Promise<void> {
    const repeatId = this.route.snapshot.queryParamMap.get('repeatId');
    if (!repeatId || repeatId === this.lastRepeatId) {
      return;
    }

    try {
      const record = await firstValueFrom(this.towService.getTowRequestById(repeatId));
      this.lastRepeatId = repeatId;
      this.selectedVehicleType = record.vehicleType;
      this.selectedVehicleCondition = record.vehicleCondition;
      this.note = record.note || '';
      this.pickupAddress = {
        title: record.pickup.label || 'Araç Konumu',
        address: record.pickup.addressLine,
        lat: record.pickup.lat,
        lng: record.pickup.lng
      };
      this.destinationAddress = {
        title: record.destination.label || 'Servis Noktasi',
        address: record.destination.addressLine,
        lat: record.destination.lat,
        lng: record.destination.lng
      };
      await this.drawRoute();
      await this.alertService.success('Geçmiş yol yardim bilgileri forma yansitildi.');
    } catch {
      await this.alertService.warning('Geçmiş yol yardim bilgileri yüklenemedi.');
    }
  }

  private async loadFavoriteRouteIfNeeded(): Promise<void> {
    const favoriteRouteId = this.route.snapshot.queryParamMap.get('favoriteRouteId');
    if (!favoriteRouteId) {
      return;
    }

    try {
      const routes = await firstValueFrom(this.addressBookService.getFavoriteRoutes());
      const match = routes.find((item) => item._id === favoriteRouteId && item.mode === 'tow');
      if (!match) {
        return;
      }

      this.pickupAddress = {
        title: match.originLabel,
        address: match.originAddressLine,
        lat: match.originLat,
        lng: match.originLng
      };
      this.destinationAddress = {
        title: match.destinationLabel,
        address: match.destinationAddressLine,
        lat: match.destinationLat,
        lng: match.destinationLng
      };
      await this.drawRoute();
    } catch {
      // ignore
    }
  }

  private async reverseGeocode(lat: number, lng: number): Promise<string> {
    try {
      await this.googleMapsLoader.load(environment.googleMapsApiKey);
      const geocoder = new window.google.maps.Geocoder();
      const result = await new Promise<string>((resolve) => {
        geocoder.geocode({ location: { lat, lng } }, (responses: any[], status: string) => {
          if (status === 'OK' && responses?.length) {
            resolve(responses[0].formatted_address);
            return;
          }
          resolve(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
        });
      });
      return result;
    } catch {
      return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    }
  }

  private async loadSavedAddresses(): Promise<void> {
    try {
      this.savedAddresses = await firstValueFrom(this.addressBookService.getSharedAddresses());
    } catch {
      this.savedAddresses = [];
    }
  }
}


