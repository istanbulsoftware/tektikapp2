import { Component, ElementRef, Input, OnInit, ViewChild } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { environment } from 'src/environments/environment';
import { AddressCreatePayload, UserAddress } from '../core/models/address.models';
import { AddressBookService } from '../core/services/address-book.service';
import { GoogleMapsLoaderService } from '../shared/google-maps-loader.service';

export type AddressPayload = {
  address: string;
  lat: number | null;
  lng: number | null;
  personName: string;
  phone: string;
  apartmentNo: string;
  floorNo: string;
  flatNo: string;
  note: string;
};

type AddressSearchPrediction = {
  placeId: string;
  mainText: string;
  secondaryText: string;
};

@Component({
  selector: 'app-address-picker-modal',
  templateUrl: './address-picker-modal.component.html',
  styleUrls: ['./address-picker-modal.component.scss'],
  standalone: false,
})
export class AddressPickerModalComponent implements OnInit {
  private readonly addressBookKey = 'kurye_saved_addresses';
  private readonly allowedCities = ['istanbul', 'bursa'];
  private autocompleteService?: any;
  private searchDebounceTimer?: ReturnType<typeof setTimeout>;

  @Input() title = 'Adres Sec';
  @Input() initialData: AddressPayload | null = null;
  @ViewChild('searchInput', { static: true }) searchInput!: ElementRef<HTMLInputElement>;

  model: AddressPayload = {
    address: '',
    lat: null,
    lng: null,
    personName: '',
    phone: '',
    apartmentNo: '',
    floorNo: '',
    flatNo: '',
    note: '',
  };

  loadingMaps = false;
  savedAddresses: AddressPayload[] = [];
  showDetailsForm = false;
  searchText = '';
  cityError = '';
  searchLoading = false;
  predictions: AddressSearchPrediction[] = [];
  addressBookLoading = false;

  constructor(
    private readonly modalController: ModalController,
    private readonly googleMapsLoader: GoogleMapsLoaderService,
    private readonly addressBookService: AddressBookService,
  ) {}

  async ngOnInit(): Promise<void> {
    await this.loadSavedAddresses();
    if (this.initialData) {
      this.model = { ...this.initialData };
    }
  }

  async ionViewDidEnter(): Promise<void> {
    await this.initializeAutocompleteService();
  }

  close(): Promise<boolean> {
    this.resetSearchUi();
    return this.modalController.dismiss(null, 'cancel');
  }

  async save(): Promise<boolean> {
    const resolved = await this.ensureAddressCoordinates(this.model);
    if (!resolved) {
      this.cityError = 'Adres konumu alinmadi. Lutfen listeden secin veya aramayi tekrar deneyin.';
      return false;
    }

    this.model = resolved;
    this.persistAddress(this.model);
    await this.syncAddressToBackend(this.model);
    this.resetSearchUi();
    return this.modalController.dismiss(this.model, 'confirm');
  }

  async selectSavedAddress(address: AddressPayload): Promise<boolean> {
    const resolved = await this.ensureAddressCoordinates(address);
    if (!resolved) {
      this.cityError = 'Kayitli adresin konumu guncellenemedi. Lutfen adresi tekrar secin.';
      return false;
    }

    this.model = { ...resolved };
    this.resetSearchUi();
    await this.syncAddressToBackend(this.model);
    return this.modalController.dismiss(this.model, 'confirm');
  }

  tryUseTypedAddress(): void {
    const candidate = this.searchText.trim();
    if (!candidate) {
      return;
    }

    const existing = this.findSavedAddress(candidate);
    if (existing) {
      void this.selectSavedAddress(existing);
      return;
    }

    this.model = this.createEmptyDetailModel(candidate, null, null);
    this.showDetailsForm = true;
    this.resetSearchUi();
  }

  onSearchInput(value: string): void {
    this.searchText = value;
    this.cityError = '';

    const query = value.trim();
    if (!query || query.length < 2 || !this.autocompleteService) {
      this.predictions = [];
      this.searchLoading = false;
      return;
    }

    if (this.searchDebounceTimer) {
      clearTimeout(this.searchDebounceTimer);
    }

    this.searchLoading = true;
    this.searchDebounceTimer = setTimeout(() => {
      this.fetchPredictions(query);
    }, 220);
  }

  async selectPrediction(prediction: AddressSearchPrediction): Promise<void> {
    const resolved = await this.resolvePlaceId(prediction.placeId);
    if (!resolved) {
      return;
    }

    const existing = this.findSavedAddress(resolved.address);
    if (existing) {
      await this.selectSavedAddress(existing);
      return;
    }

    this.model = this.createEmptyDetailModel(resolved.address, resolved.lat, resolved.lng);
    this.showDetailsForm = true;
    this.resetSearchUi();
  }

  get showSavedAddressesSection(): boolean {
    return !this.showDetailsForm && !this.searchText.trim() && !this.searchLoading && this.predictions.length === 0;
  }

  get filteredSavedAddresses(): AddressPayload[] {
    const query = this.normalizeAddress(this.searchText);
    if (!query) {
      return this.savedAddresses;
    }

    return this.savedAddresses.filter((entry) => {
      const haystack = [
        entry.personName,
        entry.phone,
        entry.address
      ]
        .filter(Boolean)
        .map((item) => this.normalizeAddress(item))
        .join(' ');

      return haystack.includes(query);
    });
  }

  private async initializeAutocompleteService(): Promise<void> {
    const apiKey = environment.googleMapsApiKey;
    if (!apiKey) {
      return;
    }

    this.loadingMaps = true;
    try {
      await this.googleMapsLoader.load(apiKey);
      this.autocompleteService = new window.google.maps.places.AutocompleteService();
    } catch {
      // Maps not loaded, modal will continue with manual address entry.
    } finally {
      this.loadingMaps = false;
    }
  }

  private async loadSavedAddresses(): Promise<void> {
    this.addressBookLoading = true;
    try {
      const localItems = this.loadLocalSavedAddresses();
      const backendItems = await this.loadBackendSavedAddresses();
      const merged = [...backendItems, ...localItems];
      const unique = new Map<string, AddressPayload>();
      for (const entry of merged) {
        const normalized = this.normalizeAddress(entry.address);
        if (!normalized || unique.has(normalized)) {
          continue;
        }
        unique.set(normalized, entry);
      }
      this.savedAddresses = Array.from(unique.values());
    } catch {
      this.savedAddresses = [];
    } finally {
      this.addressBookLoading = false;
    }
  }

  private loadLocalSavedAddresses(): AddressPayload[] {
    try {
      const raw = localStorage.getItem(this.addressBookKey);
      if (!raw) {
        return [];
      }

      return (JSON.parse(raw) as Array<Record<string, unknown>>)
        .map((entry) => this.normalizeSavedAddressEntry(entry))
        .filter((entry): entry is AddressPayload => !!entry);
    } catch {
      return [];
    }
  }

  private async loadBackendSavedAddresses(): Promise<AddressPayload[]> {
    try {
      const addresses = await firstValueFrom(this.addressBookService.getSharedAddresses());
      return addresses.map((entry) => ({
        address: entry.addressLine,
        lat: this.normalizeCoordinate(entry.lat, entry.lng, 'lat'),
        lng: this.normalizeCoordinate(entry.lat, entry.lng, 'lng'),
        personName: entry.contactName || entry.label || '',
        phone: entry.contactPhone || '',
        apartmentNo: entry.buildingNo || '',
        floorNo: entry.floor || '',
        flatNo: entry.apartmentNo || '',
        note: entry.note || ''
      }));
    } catch {
      return [];
    }
  }

  private persistAddress(address: AddressPayload): void {
    const normalized = this.normalizeAddress(address.address);
    if (!normalized) {
      return;
    }

    const existingIndex = this.savedAddresses.findIndex(
      (entry) => this.normalizeAddress(entry.address) === normalized
    );

    if (existingIndex >= 0) {
      this.savedAddresses[existingIndex] = { ...address };
    } else {
      this.savedAddresses.unshift({ ...address });
    }

    localStorage.setItem(this.addressBookKey, JSON.stringify(this.savedAddresses));
  }

  private async syncAddressToBackend(address: AddressPayload): Promise<void> {
    const normalized = this.normalizeAddress(address.address);
    if (!normalized) {
      return;
    }

    const payload: AddressCreatePayload = {
      label: (address.personName || 'Kayitli Adres').trim(),
      addressLine: address.address.trim(),
      lat: address.lat ?? 0,
      lng: address.lng ?? 0,
      contactName: address.personName.trim() || undefined,
      contactPhone: address.phone.trim() || undefined,
      buildingNo: address.apartmentNo.trim() || undefined,
      floor: address.floorNo.trim() || undefined,
      apartmentNo: address.flatNo.trim() || undefined,
      note: address.note.trim() || undefined,
    };

    try {
      const existing = await firstValueFrom(this.addressBookService.getSharedAddresses());
      const matched = this.findMatchingBackendAddress(existing, address.address);
      if (matched) {
        await firstValueFrom(this.addressBookService.updateAddress(matched._id, payload));
      } else {
        await firstValueFrom(this.addressBookService.createAddress(payload));
      }
    } catch {
      // Backend sync basarisizsa modal akisinin bozulmamasi icin sessizce devam edilir.
    }
  }

  private findMatchingBackendAddress(addresses: UserAddress[], addressLine: string): UserAddress | undefined {
    const normalized = this.normalizeAddress(addressLine);
    return addresses.find((entry) => {
      const candidate = this.normalizeAddress(entry.addressLine);
      return candidate === normalized || candidate.includes(normalized) || normalized.includes(candidate);
    });
  }

  private findSavedAddress(address: string): AddressPayload | undefined {
    const normalized = this.normalizeAddress(address);
    return this.savedAddresses.find((entry) => {
      const candidate = this.normalizeAddress(entry.address);
      return candidate === normalized || candidate.includes(normalized) || normalized.includes(candidate);
    });
  }

  private normalizeAddress(value: string): string {
    return value
      .toLocaleLowerCase('tr-TR')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private normalizeSavedAddressEntry(entry: Record<string, unknown>): AddressPayload | null {
    const address =
      typeof entry['address'] === 'string'
        ? entry['address']
        : typeof entry['addressLine'] === 'string'
          ? entry['addressLine']
          : '';

    if (!address.trim()) {
      return null;
    }

    return {
      address,
      lat: this.normalizeCoordinate(entry['lat'], entry['lng'], 'lat'),
      lng: this.normalizeCoordinate(entry['lat'], entry['lng'], 'lng'),
      personName:
        typeof entry['personName'] === 'string'
          ? entry['personName']
          : typeof entry['contactName'] === 'string'
            ? entry['contactName']
            : typeof entry['label'] === 'string'
              ? entry['label']
              : '',
      phone:
        typeof entry['phone'] === 'string'
          ? entry['phone']
          : typeof entry['contactPhone'] === 'string'
            ? entry['contactPhone']
            : '',
      apartmentNo:
        typeof entry['apartmentNo'] === 'string'
          ? entry['apartmentNo']
          : typeof entry['buildingNo'] === 'string'
            ? entry['buildingNo']
            : '',
      floorNo:
        typeof entry['floorNo'] === 'string'
          ? entry['floorNo']
          : typeof entry['floor'] === 'string'
            ? entry['floor']
            : '',
      flatNo:
        typeof entry['flatNo'] === 'string'
          ? entry['flatNo']
          : typeof entry['apartmentNo'] === 'string'
            ? entry['apartmentNo']
            : '',
      note: typeof entry['note'] === 'string' ? entry['note'] : ''
    };
  }

  private isAllowedCity(place: any): boolean {
    const fromComponents = (place.address_components ?? [])
      .filter((component: any) => component.types.includes('administrative_area_level_1') || component.types.includes('locality'))
      .map((component: any) => this.normalizeAddress(component.long_name));

    const fromFormatted = this.normalizeAddress(place.formatted_address || place.name || '');
    const candidates = [...fromComponents, fromFormatted];

    return candidates.some((value) =>
      this.allowedCities.some((city) => value.includes(city))
    );
  }

  private fetchPredictions(query: string): void {
    if (!this.autocompleteService) {
      this.searchLoading = false;
      return;
    }

    this.autocompleteService.getPlacePredictions(
      {
        input: query,
        componentRestrictions: { country: 'tr' }
      },
      (predictions: any[] = [], status: string) => {
        this.searchLoading = false;
        if (status !== 'OK' || !predictions.length) {
          this.predictions = [];
          return;
        }

        const allowedPredictions = predictions.filter((item) => this.isPredictionAllowed(item));
        this.predictions = allowedPredictions.slice(0, 6).map((item) => ({
          placeId: item.place_id,
          mainText: item.structured_formatting?.main_text || item.description,
          secondaryText: item.structured_formatting?.secondary_text || ''
        }));

        if (!this.predictions.length) {
          this.cityError = 'Sadece Istanbul ve Bursa içindeki adresler listelenir.';
        }
      }
    );
  }

  private async resolvePlaceId(placeId: string): Promise<{ address: string; lat: number; lng: number } | null> {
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

      if (!place || !this.isAllowedCity(place)) {
        this.cityError = 'Sadece Istanbul ve Bursa adresleri secilebilir.';
        return null;
      }

      const lat = place.geometry?.location?.lat?.();
      const lng = place.geometry?.location?.lng?.();
      if (typeof lat !== 'number' || typeof lng !== 'number') {
        return null;
      }

      return {
        address: place.formatted_address || place.name || '',
        lat,
        lng
      };
    } catch {
      return null;
    }
  }

  private async ensureAddressCoordinates(address: AddressPayload): Promise<AddressPayload | null> {
    if (this.hasValidCoordinates(address.lat, address.lng)) {
      return { ...address };
    }

    const resolved = await this.resolveAddressText(address.address);
    if (!resolved) {
      return null;
    }

    return {
      ...address,
      address: resolved.address,
      lat: resolved.lat,
      lng: resolved.lng
    };
  }

  private async resolveAddressText(address: string): Promise<{ address: string; lat: number; lng: number } | null> {
    const query = address.trim();
    if (!query) {
      return null;
    }

    try {
      await this.googleMapsLoader.load(environment.googleMapsApiKey);
      const geocoder = new window.google.maps.Geocoder();
      const place = await new Promise<any>((resolve) => {
        geocoder.geocode({ address: query, componentRestrictions: { country: 'TR' } }, (responses: any[], status: string) => {
          if (status === 'OK' && responses?.length) {
            resolve(responses[0]);
            return;
          }

          resolve(null);
        });
      });

      if (!place || !this.isAllowedCity(place)) {
        return null;
      }

      const lat = place.geometry?.location?.lat?.();
      const lng = place.geometry?.location?.lng?.();
      if (typeof lat !== 'number' || typeof lng !== 'number') {
        return null;
      }

      return {
        address: place.formatted_address || query,
        lat,
        lng
      };
    } catch {
      return null;
    }
  }

  private hasValidCoordinates(lat: number | null, lng: number | null): boolean {
    return typeof lat === 'number' && typeof lng === 'number' && !(lat === 0 && lng === 0);
  }

  private normalizeCoordinate(rawLat: unknown, rawLng: unknown, axis: 'lat' | 'lng'): number | null {
    const lat = typeof rawLat === 'number' ? rawLat : null;
    const lng = typeof rawLng === 'number' ? rawLng : null;
    if (lat === 0 && lng === 0) {
      return null;
    }
    return axis === 'lat' ? lat : lng;
  }

  private createEmptyDetailModel(address: string, lat: number | null, lng: number | null): AddressPayload {
    return {
      address,
      lat,
      lng,
      personName: '',
      phone: '',
      apartmentNo: '',
      floorNo: '',
      flatNo: '',
      note: '',
    };
  }

  private isPredictionAllowed(prediction: any): boolean {
    const haystack = this.normalizeAddress([
      prediction.description,
      prediction.structured_formatting?.main_text,
      prediction.structured_formatting?.secondary_text
    ]
      .filter(Boolean)
      .join(' '));

    return this.allowedCities.some((city) => haystack.includes(city));
  }

  private resetSearchUi(): void {
    this.searchText = '';
    this.predictions = [];
    this.searchLoading = false;
    this.cityError = '';
    if (this.searchDebounceTimer) {
      clearTimeout(this.searchDebounceTimer);
      this.searchDebounceTimer = undefined;
    }
  }
}

