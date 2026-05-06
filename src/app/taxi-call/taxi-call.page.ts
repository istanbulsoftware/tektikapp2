import { Component, ElementRef, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoadingController } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { environment } from 'src/environments/environment';
import { GoogleMapsLoaderService } from '../shared/google-maps-loader.service';
import { AddressBookService } from '../core/services/address-book.service';
import { AlertService } from '../core/services/alert.service';
import { CreateTaxiRidePayload, TaxiType as ApiTaxiType } from '../core/models/taxi.models';
import { TaxiService } from '../core/services/taxi.service';
import { DispatchInsights, DispatchService } from '../core/services/dispatch.service';

type TaxiType = {
  id: ApiTaxiType;
  name: string;
  img: string;
};

type TaxiAddress = {
  title: string;
  address: string;
  lat: number;
  lng: number;
  icon?: string;
};

type PlacePrediction = {
  placeId: string;
  mainText: string;
  secondaryText: string;
};

@Component({
  selector: 'app-taxi-call',
  templateUrl: './taxi-call.page.html',
  styleUrls: ['./taxi-call.page.scss'],
  standalone: false,
})
export class TaxiCallPage {
  private readonly allowedCities = ['istanbul', 'bursa'];
  private readonly taxiFarePricing = {
    openingFee: 54.5,
    perKmFee: 36.3,
    flagDropFee: 175
  };

  @ViewChild('mapCanvas', { static: false }) mapCanvas?: ElementRef<HTMLDivElement>;
  @ViewChild('modalSearchInput', { static: false }) modalSearchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('mapPickCanvas', { static: false }) mapPickCanvas?: ElementRef<HTMLDivElement>;

  taxiTypes: TaxiType[] = [
    { id: 'sari', name: 'Sari', img: 'assets/taxi.png' },
    { id: 'buyuk', name: 'Buyuk', img: 'assets/taxi.png' },
    { id: 'luks', name: 'Luks', img: 'assets/taxi.png' },
  ];

  selectedTaxiType: TaxiType['id'] = 'sari';
  selectedPaymentType: 'card' | 'cash' = 'card';
  meterOn = false;
  tipCall = false;
  isSubmitting = false;

  isAddressModalOpen = false;
  isMapPickerOpen = false;
  searchText = '';
  cityError = '';
  modalPredictions: PlacePrediction[] = [];
  selectedDestination: TaxiAddress | null = null;
  mapPickerAddressText = '';
  mapPickerCenter: { lat: number; lng: number } | null = null;
  routeDistanceKm = 0;
  dispatchInsight: DispatchInsights | null = null;

  pickupAddress: TaxiAddress = {
    title: 'Konumum',
    address: 'Barbaros, Maresal Sk. 16/3, Uskudar/Istanbul',
    lat: 41.0402,
    lng: 29.0095
  };

  quickAddresses: TaxiAddress[] = [
    { title: 'Ev', address: 'Barbaros, Maresal Sk. 16/3, Uskudar', lat: 41.0402, lng: 29.0095, icon: 'home-outline' },
    { title: 'Is', address: 'Maslak Merkez, Sariyer', lat: 41.1114, lng: 29.0212, icon: 'briefcase-outline' },
    { title: 'Spor', address: 'Barbaros Parki Hali Saha, Uskudar', lat: 41.0356, lng: 29.0133, icon: 'football-outline' },
  ];

  savedAddresses: TaxiAddress[] = [];

  private map?: any;
  private mapPickerMap?: any;
  private pickupMarker?: any;
  private destinationMarker?: any;
  private directionsService?: any;
  private directionsRenderer?: any;
  private autocompleteService?: any;
  private searchDebounceTimer?: ReturnType<typeof setTimeout>;
  private mapPickerInitialized = false;
  private lastRepeatId: string | null = null;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly googleMapsLoader: GoogleMapsLoaderService,
    private readonly addressBookService: AddressBookService,
    private readonly dispatchService: DispatchService,
    private readonly taxiService: TaxiService,
    private readonly loadingController: LoadingController,
    private readonly alertService: AlertService,
    private readonly router: Router
  ) {}

  async ionViewDidEnter(): Promise<void> {
    this.loadSavedAddresses();
    await this.initMap();
    await this.loadRepeatPayloadIfNeeded();
    await this.loadFavoriteRouteIfNeeded();
    await this.refreshDispatchInsights();
  }

  get destinationLabel(): string {
    return this.selectedDestination?.address || 'Nereye gitmek istersin?';
  }

  get paymentTypeLabel(): string {
    return this.selectedPaymentType === 'card' ? 'Kredi Karti' : 'Pesin Ödeme';
  }

  get canCallTaxi(): boolean {
    return !!this.selectedDestination && !this.isSubmitting;
  }

  get estimatedFare(): number {
    return this.calculateEstimatedFare();
  }

  get estimatedWaitMinutes(): number {
    if (this.dispatchInsight) {
      return this.dispatchInsight.estimatedWaitMinutes;
    }
    const distance = this.routeDistanceKm || 3;
    const typeFactor: Record<ApiTaxiType, number> = {
      sari: 1,
      buyuk: 1.15,
      luks: 1.25,
    };
    const hour = new Date().getHours();
    const peakFactor = hour >= 17 && hour <= 21 ? 1.45 : hour >= 12 && hour <= 14 ? 1.2 : 1;
    return Math.max(3, Math.round(distance * 1.25 * (typeFactor[this.selectedTaxiType] || 1) * peakFactor));
  }

  get demandLevel(): 'Dusuk' | 'Orta' | 'Yuksek' {
    const wait = this.estimatedWaitMinutes;
    if (wait <= 4) {
      return 'Dusuk';
    }
    if (wait <= 7) {
      return 'Orta';
    }
    return 'Yuksek';
  }

  get demandTone(): 'low' | 'medium' | 'high' {
    if (this.dispatchInsight) {
      return this.dispatchInsight.demandLevel;
    }
    if (this.demandLevel === 'Dusuk') {
      return 'low';
    }
    if (this.demandLevel === 'Orta') {
      return 'medium';
    }
    return 'high';
  }

  get hasSelectedDestination(): boolean {
    return !!this.selectedDestination;
  }

  get filteredSavedAddresses(): TaxiAddress[] {
    const query = this.normalize(this.searchText);
    return this.savedAddresses.filter((entry) => {
      if (!this.isAllowedAddressText(entry.address)) {
        return false;
      }

      if (!query) {
        return true;
      }

      return this.normalize(entry.title).includes(query) || this.normalize(entry.address).includes(query);
    });
  }

  async openAddressModal(): Promise<void> {
    this.searchText = '';
    this.modalPredictions = [];
    this.cityError = '';
    this.isMapPickerOpen = false;
    this.isAddressModalOpen = true;
    setTimeout(() => {
      void this.initModalAutocomplete();
    }, 80);
  }

  closeAddressModal(): void {
    this.isAddressModalOpen = false;
    this.isMapPickerOpen = false;
    this.modalPredictions = [];
    this.cityError = '';
  }

  selectQuickAddress(address: TaxiAddress): void {
    void this.selectDestination(address);
  }

  async selectDestination(address: TaxiAddress): Promise<void> {
    this.selectedDestination = address;
    this.closeAddressModal();
    await this.drawRouteToDestination(address);
  }

  async selectFromMapCenter(): Promise<void> {
    if (!this.map) {
      return;
    }
    this.isMapPickerOpen = true;
    setTimeout(() => {
      void this.initMapPicker();
    }, 80);
  }

  closeMapPicker(): void {
    this.isMapPickerOpen = false;
  }

  async applyMapPickedAddress(): Promise<void> {
    if (!this.mapPickerCenter || !this.mapPickerAddressText) {
      return;
    }

    if (!this.isAllowedAddressText(this.mapPickerAddressText)) {
      this.cityError = 'Sadece Istanbul ve Bursa içindeki konumlar secilebilir.';
      await this.alertService.warning(this.cityError);
      return;
    }

    await this.selectDestination({
      title: 'Haritadan Secilen',
      address: this.mapPickerAddressText,
      lat: this.mapPickerCenter.lat,
      lng: this.mapPickerCenter.lng,
      icon: 'navigate-outline'
    });
  }

  selectPaymentType(type: 'card' | 'cash'): void {
    this.selectedPaymentType = type;
  }

  selectTaxiType(type: TaxiType['id']): void {
    this.selectedTaxiType = type;
    void this.refreshDispatchInsights();
  }

  get dispatchHintText(): string {
    if (!this.dispatchInsight) {
      return 'Yakin suruculer sirayla bilgilendiriliyor';
    }
    return `${this.dispatchInsight.availableCandidates} müsait surucu · ${this.dispatchInsight.dispatchRetrySec} sn aralik`;
  }

  async locateMe(): Promise<void> {
    if (!navigator.geolocation || !this.map) {
      return;
    }

    navigator.geolocation.getCurrentPosition(async (position) => {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      this.map.setCenter({ lat, lng });
      const address = await this.reverseGeocode(lat, lng);

      this.pickupAddress = {
        title: 'Konumum',
        address,
        lat,
        lng
      };

      if (this.pickupMarker) {
        this.pickupMarker.setMap(null);
      }

      const maps = window.google.maps;
      this.pickupMarker = new maps.Marker({
        position: { lat, lng },
        map: this.map,
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: '#f1c542',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 3
        }
      });

      if (this.selectedDestination) {
        await this.drawRouteToDestination(this.selectedDestination);
      }
    });
  }

  async callTaxi(): Promise<void> {
    if (!this.selectedDestination) {
      await this.alertService.warning('Lutfen once gideceginiz adresi secin.');
      return;
    }

    const payload: CreateTaxiRidePayload = {
      pickup: {
        label: this.pickupAddress.title,
        addressLine: this.pickupAddress.address,
        lat: this.pickupAddress.lat,
        lng: this.pickupAddress.lng
      },
      destination: {
        label: this.selectedDestination.title,
        addressLine: this.selectedDestination.address,
        lat: this.selectedDestination.lat,
        lng: this.selectedDestination.lng
      },
      taxiType: this.selectedTaxiType,
      paymentType: this.selectedPaymentType,
      meterOn: this.meterOn,
      tipCall: this.tipCall,
      distanceKm: this.routeDistanceKm,
      estimatedFare: this.calculateEstimatedFare()
    };

    this.isSubmitting = true;
    const loading = await this.loadingController.create({ message: 'Taksi çağrıliyor...' });
    await loading.present();

    try {
      const created = await firstValueFrom(this.taxiService.createRide(payload));
      void firstValueFrom(this.addressBookService.trackFavoriteRoute({
        mode: 'taxi',
        originLabel: payload.pickup.label,
        originAddressLine: payload.pickup.addressLine,
        originLat: payload.pickup.lat,
        originLng: payload.pickup.lng,
        destinationLabel: payload.destination.label,
        destinationAddressLine: payload.destination.addressLine,
        destinationLat: payload.destination.lat,
        destinationLng: payload.destination.lng
      })).catch(() => undefined);
      await this.router.navigate(['/operation-search'], { queryParams: { type: 'taxi', id: created._id } });
    } catch (error: any) {
      const message = error?.error?.message || 'Taksi çağrısi olusturulamadi.';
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
    const center = { lat: 41.0402, lng: 29.0095 };
    this.map = new maps.Map(this.mapCanvas.nativeElement, {
      center,
      zoom: 14,
      disableDefaultUI: true,
      zoomControl: false,
      gestureHandling: 'greedy'
    });

    this.pickupMarker = new maps.Marker({
      position: center,
      map: this.map,
      icon: {
        path: maps.SymbolPath.CIRCLE,
        scale: 8,
        fillColor: '#f1c542',
        fillOpacity: 1,
        strokeColor: '#ffffff',
        strokeWeight: 3
      }
    });

    this.directionsService = new maps.DirectionsService();
    this.directionsRenderer = new maps.DirectionsRenderer({
      suppressMarkers: true,
      polylineOptions: {
        strokeColor: '#f1c542',
        strokeWeight: 5
      }
    });
    this.directionsRenderer.setMap(this.map);
  }

  private async initModalAutocomplete(): Promise<void> {
    if (!this.isAddressModalOpen || this.isMapPickerOpen || this.autocompleteService) {
      return;
    }

    try {
      await this.googleMapsLoader.load(environment.googleMapsApiKey);
      this.autocompleteService = new window.google.maps.places.AutocompleteService();
    } catch {
      // Arama olmadan kayitli adres secimi ile devam eder.
    }
  }

  onModalSearchInput(value: string): void {
    this.searchText = value;
    this.cityError = '';
    const query = value.trim();
    if (!query || query.length < 2 || !this.autocompleteService) {
      this.modalPredictions = [];
      return;
    }

    if (this.searchDebounceTimer) {
      clearTimeout(this.searchDebounceTimer);
    }

    this.searchDebounceTimer = setTimeout(() => {
      this.fetchModalPredictions(query);
    }, 180);
  }

  async selectModalPrediction(prediction: PlacePrediction): Promise<void> {
    const resolved = await this.resolvePlaceId(prediction.placeId);
    if (!resolved) {
      return;
    }
    await this.selectDestination(resolved);
  }

  private async initMapPicker(): Promise<void> {
    if (!this.mapPickCanvas?.nativeElement) {
      return;
    }

    await this.googleMapsLoader.load(environment.googleMapsApiKey);
    const maps = window.google.maps;

    const startCenter = this.selectedDestination
      ? { lat: this.selectedDestination.lat, lng: this.selectedDestination.lng }
      : { lat: this.pickupAddress.lat, lng: this.pickupAddress.lng };

    if (!this.mapPickerMap) {
      this.mapPickerMap = new maps.Map(this.mapPickCanvas.nativeElement, {
        center: startCenter,
        zoom: 15,
        disableDefaultUI: true,
        gestureHandling: 'greedy'
      });
    } else {
      this.mapPickerMap.setCenter(startCenter);
    }

    if (!this.mapPickerInitialized) {
      this.mapPickerMap.addListener('idle', async () => {
        if (!this.isMapPickerOpen || !this.mapPickerMap) {
          return;
        }
        const center = this.mapPickerMap.getCenter();
        const lat = center?.lat?.();
        const lng = center?.lng?.();
        if (typeof lat !== 'number' || typeof lng !== 'number') {
          return;
        }
        this.mapPickerCenter = { lat, lng };
        this.mapPickerAddressText = await this.reverseGeocode(lat, lng);
        this.cityError = this.isAllowedAddressText(this.mapPickerAddressText)
          ? ''
          : 'Sadece Istanbul ve Bursa içindeki konumlar secilebilir.';
      });
      this.mapPickerInitialized = true;
    }

    const center = this.mapPickerMap.getCenter();
    const lat = center?.lat?.();
    const lng = center?.lng?.();
    if (typeof lat === 'number' && typeof lng === 'number') {
      this.mapPickerCenter = { lat, lng };
      this.mapPickerAddressText = await this.reverseGeocode(lat, lng);
      this.cityError = this.isAllowedAddressText(this.mapPickerAddressText)
        ? ''
        : 'Sadece Istanbul ve Bursa içindeki konumlar secilebilir.';
    }
  }

  private async drawRouteToDestination(destination: TaxiAddress): Promise<void> {
    if (!this.map || !this.directionsService || !this.directionsRenderer) {
      return;
    }

    const maps = window.google.maps;
    if (this.destinationMarker) {
      this.destinationMarker.setMap(null);
    }

    this.destinationMarker = new maps.Marker({
      position: { lat: destination.lat, lng: destination.lng },
      map: this.map,
      icon: {
        path: maps.SymbolPath.BACKWARD_CLOSED_ARROW,
        scale: 6,
        fillColor: '#b98500',
        fillOpacity: 1,
        strokeColor: '#ffffff',
        strokeWeight: 2
      }
    });

    await new Promise<void>((resolve) => {
      this.directionsService.route(
        {
          origin: { lat: this.pickupAddress.lat, lng: this.pickupAddress.lng },
          destination: { lat: destination.lat, lng: destination.lng },
          travelMode: maps.TravelMode.DRIVING
        },
        (result: any, status: string) => {
          if (status === 'OK' && result) {
            this.directionsRenderer.setDirections(result);
            const legs = result.routes?.[0]?.legs ?? [];
            const meters = legs.reduce((sum: number, leg: any) => sum + (leg?.distance?.value ?? 0), 0);
            this.routeDistanceKm = Math.round((meters / 1000) * 10) / 10;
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
          mode: 'taxi',
          distanceKm: this.routeDistanceKm || 0,
          variant: this.selectedTaxiType,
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
      const record = await firstValueFrom(this.taxiService.getRideById(repeatId));
      this.lastRepeatId = repeatId;
      this.selectedTaxiType = record.taxiType;
      this.selectedPaymentType = record.paymentType;
      this.meterOn = record.meterOn;
      this.tipCall = record.tipCall;
      this.pickupAddress = {
        title: record.pickup.label || 'Konumum',
        address: record.pickup.addressLine,
        lat: record.pickup.lat,
        lng: record.pickup.lng
      };
      this.selectedDestination = {
        title: record.destination.label || 'Varis',
        address: record.destination.addressLine,
        lat: record.destination.lat,
        lng: record.destination.lng
      };
      await this.drawRouteToDestination(this.selectedDestination);
      await this.alertService.success('Geçmiş yolculuk bilgileri forma yansitildi.');
    } catch {
      await this.alertService.warning('Geçmiş yolculuk bilgileri yüklenemedi.');
    }
  }

  private async loadFavoriteRouteIfNeeded(): Promise<void> {
    const favoriteRouteId = this.route.snapshot.queryParamMap.get('favoriteRouteId');
    if (!favoriteRouteId) {
      return;
    }

    try {
      const routes = await firstValueFrom(this.addressBookService.getFavoriteRoutes());
      const match = routes.find((item) => item._id === favoriteRouteId && item.mode === 'taxi');
      if (!match) {
        return;
      }

      this.pickupAddress = {
        title: match.originLabel,
        address: match.originAddressLine,
        lat: match.originLat,
        lng: match.originLng
      };
      this.selectedDestination = {
        title: match.destinationLabel,
        address: match.destinationAddressLine,
        lat: match.destinationLat,
        lng: match.destinationLng
      };
      await this.drawRouteToDestination(this.selectedDestination);
    } catch {
      // ignore
    }
  }

  private calculateEstimatedFare(): number {
    const opening = this.taxiFarePricing.openingFee;
    const kmCost = this.routeDistanceKm * this.taxiFarePricing.perKmFee;
    const flagDrop = this.taxiFarePricing.flagDropFee;
    return Math.round((opening + kmCost + flagDrop) * 100) / 100;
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

  private fetchModalPredictions(query: string): void {
    this.autocompleteService.getPlacePredictions(
      {
        input: query,
        componentRestrictions: { country: 'tr' }
      },
      (predictions: any[] = [], status: string) => {
        if (status !== 'OK' || !predictions?.length) {
          this.modalPredictions = [];
          return;
        }

        const allowedPredictions = predictions.filter((item) => this.isAllowedPrediction(item));
        this.modalPredictions = allowedPredictions.slice(0, 6).map((item) => ({
          placeId: item.place_id,
          mainText: item.structured_formatting?.main_text || item.description,
          secondaryText: item.structured_formatting?.secondary_text || ''
        }));

        if (!this.modalPredictions.length) {
          this.cityError = 'Arama sonuclari yalnizca Istanbul ve Bursa ile sinirlandirilir.';
        }
      }
    );
  }

  private async resolvePlaceId(placeId: string): Promise<TaxiAddress | null> {
    try {
      await this.googleMapsLoader.load(environment.googleMapsApiKey);
      const geocoder = new window.google.maps.Geocoder();
      const place = await new Promise<any>((resolve) => {
        geocoder.geocode({ placeId }, (responses: any[], status: string) => {
          if (status === 'OK' && responses?.length) {
            resolve(responses[0]);
            return;
          }
          resolve(null);
        });
      });

      if (!place) {
        return null;
      }

      if (!this.isAllowedGeocodePlace(place)) {
        this.cityError = 'Sadece Istanbul ve Bursa içindeki adresler secilebilir.';
        return null;
      }

      const lat = place.geometry?.location?.lat?.();
      const lng = place.geometry?.location?.lng?.();
      if (typeof lat !== 'number' || typeof lng !== 'number') {
        return null;
      }

      return {
        title: place.address_components?.[0]?.long_name || 'Arama Sonucu',
        address: place.formatted_address || '',
        lat,
        lng,
        icon: 'search-outline'
      };
    } catch {
      return null;
    }
  }

  private loadSavedAddresses(): void {
    firstValueFrom(this.addressBookService.getSharedAddresses())
      .then((items) => {
        this.savedAddresses = items
          .filter((entry) => typeof entry.addressLine === 'string' && this.isAllowedAddressText(entry.addressLine))
          .map((entry) => ({
            title: entry.label || 'Kayitli Adres',
            address: entry.addressLine,
            lat: entry.lat,
            lng: entry.lng,
            icon: entry.isFavorite ? 'star-outline' : 'bookmark-outline'
          }));
      })
      .catch(() => {
        this.savedAddresses = [];
      });
  }

  private normalize(value: string): string {
    return value.toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();
  }

  private isAllowedPrediction(prediction: any): boolean {
    const haystack = this.normalize([
      prediction.description,
      prediction.structured_formatting?.main_text,
      prediction.structured_formatting?.secondary_text
    ]
      .filter(Boolean)
      .join(' '));

    return this.allowedCities.some((city) => haystack.includes(city));
  }

  private isAllowedGeocodePlace(place: any): boolean {
    const fromComponents = (place.address_components ?? [])
      .filter((component: any) => component.types.includes('administrative_area_level_1') || component.types.includes('locality'))
      .map((component: any) => this.normalize(component.long_name));
    const formatted = this.normalize(place.formatted_address || place.name || '');

    return [...fromComponents, formatted].some((value) =>
      this.allowedCities.some((city) => value.includes(city))
    );
  }

  private isAllowedAddressText(address: string): boolean {
    const normalized = this.normalize(address);
    return this.allowedCities.some((city) => normalized.includes(city));
  }
}


