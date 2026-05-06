import { Component, ElementRef, ViewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from 'src/environments/environment';
import { UserAddress } from '../core/models/address.models';
import { AddressBookService } from '../core/services/address-book.service';
import { AlertService } from '../core/services/alert.service';
import { GoogleMapsLoaderService } from '../shared/google-maps-loader.service';

@Component({
  selector: 'app-account-addresses',
  templateUrl: './account-addresses.page.html',
  styleUrls: ['./account-addresses.page.scss'],
  standalone: false,
})
export class AccountAddressesPage {
  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;

  private readonly allowedCities = ['istanbul', 'bursa'];
  readonly quickLabelOptions = ['Ev', 'Is', 'Diger'];
  private autocompleteInitialized = false;

  addresses: UserAddress[] = [];
  isLoading = false;
  isSaving = false;
  mapsLoading = false;
  cityError = '';
  searchText = '';
  isFormOpen = false;
  editingAddressId: string | null = null;

  form = this.createEmptyForm();

  constructor(
    private readonly addressBookService: AddressBookService,
    private readonly alertService: AlertService,
    private readonly googleMapsLoader: GoogleMapsLoaderService
  ) {}

  async ionViewWillEnter(): Promise<void> {
    await this.loadAddresses();
  }

  startCreate(): void {
    this.editingAddressId = null;
    this.isFormOpen = true;
    this.searchText = '';
    this.cityError = '';
    this.form = this.createEmptyForm();
    this.initializeAutocompleteSoon();
  }

  startEdit(address: UserAddress): void {
    this.editingAddressId = address._id;
    this.isFormOpen = true;
    this.searchText = address.addressLine;
    this.cityError = '';
    this.form = {
      label: address.label,
      addressLine: address.addressLine,
      locationInfo: address.locationInfo ?? '',
      lat: address.lat,
      lng: address.lng,
      contactName: address.contactName ?? '',
      contactPhone: address.contactPhone ?? '',
      buildingNo: address.buildingNo ?? '',
      floor: address.floor ?? '',
      apartmentNo: address.apartmentNo ?? '',
      directions: address.directions ?? '',
      note: address.note ?? '',
    };
    this.initializeAutocompleteSoon();
  }

  cancelEdit(): void {
    this.isFormOpen = false;
    this.resetFormState();
  }

  tryUseTypedAddress(): void {
    const candidate = this.searchText.trim();
    if (!candidate) {
      return;
    }

    const existing = this.findExistingAddress(candidate);
    if (existing) {
      this.startEdit(existing);
      void this.alertService.success('Bu adres kayitli, duzenleme moduna gecildi.');
      return;
    }

    this.form.addressLine = candidate;
    this.form.lat = 0;
    this.form.lng = 0;
  }

  async saveAddress(): Promise<void> {
    if (!this.form.label.trim() || !this.form.addressLine.trim()) {
      await this.alertService.warning('Adres basligi ve konum bilgisi zorunludur.');
      return;
    }

    this.isSaving = true;
    try {
      const payload = {
        ...this.form,
        label: this.form.label.trim(),
        addressLine: this.form.addressLine.trim(),
        locationInfo: this.form.locationInfo.trim() || undefined,
        contactName: this.form.contactName.trim() || undefined,
        contactPhone: this.form.contactPhone.trim() || undefined,
        buildingNo: this.form.buildingNo.trim() || undefined,
        floor: this.form.floor.trim() || undefined,
        apartmentNo: this.form.apartmentNo.trim() || undefined,
        directions: this.form.directions.trim() || undefined,
        note: this.form.note.trim() || undefined,
      };

      if (this.editingAddressId) {
        await firstValueFrom(this.addressBookService.updateAddress(this.editingAddressId, payload));
        await this.alertService.success('Adres guncellendi.');
      } else {
        await firstValueFrom(this.addressBookService.createAddress(payload));
        await this.alertService.success('Adres eklendi.');
      }

      this.resetFormState();
      this.isFormOpen = false;
      await this.loadAddresses();
    } catch (error: any) {
      const message = error?.error?.message || 'Adres kaydedilemedi.';
      await this.alertService.error(message);
    } finally {
      this.isSaving = false;
    }
  }

  openCreateForm(): void {
    this.startCreate();
  }

  async deleteAddress(address: UserAddress): Promise<void> {
    const ok = window.confirm(`"${address.label}" adresi silinsin mi?`);
    if (!ok) {
      return;
    }

    try {
      await firstValueFrom(this.addressBookService.deleteAddress(address._id));
      await this.alertService.success('Adres silindi.');
      await this.loadAddresses();
    } catch (error: any) {
      const message = error?.error?.message || 'Adres silinemedi.';
      await this.alertService.error(message);
    }
  }

  async toggleFavorite(address: UserAddress, event: Event): Promise<void> {
    event.stopPropagation();
    try {
      const updated = await firstValueFrom(
        this.addressBookService.updateAddress(address._id, { isFavorite: !address.isFavorite })
      );
      this.addresses = this.addresses.map((item) => item._id === address._id ? updated : item);
    } catch (error: any) {
      const message = error?.error?.message || 'Favori adres guncellenemedi.';
      await this.alertService.error(message);
    }
  }

  applyQuickLabel(label: string): void {
    this.form.label = label;
  }

  isQuickLabelSelected(label: string): boolean {
    return this.normalize(this.form.label) === this.normalize(label);
  }

  private async loadAddresses(): Promise<void> {
    this.isLoading = true;
    try {
      this.addresses = await firstValueFrom(this.addressBookService.getAddresses());
    } catch (error: any) {
      const message = error?.error?.message || 'Adresler alinamadi.';
      await this.alertService.error(message);
      this.addresses = [];
    } finally {
      this.isLoading = false;
    }
  }

  private async initializeAutocomplete(): Promise<void> {
    if (this.autocompleteInitialized || !this.searchInput?.nativeElement) {
      return;
    }

    const apiKey = environment.googleMapsApiKey;
    if (!apiKey) {
      return;
    }

    this.mapsLoading = true;
    try {
      await this.googleMapsLoader.load(apiKey);

      const autocomplete = new window.google.maps.places.Autocomplete(this.searchInput.nativeElement, {
        fields: ['formatted_address', 'geometry', 'name', 'address_components'],
      });

      autocomplete.addListener('place_changed', () => {
        const place = autocomplete.getPlace();
        const formatted = place?.formatted_address || place?.name || '';
        this.searchText = formatted;
        this.cityError = '';

        if (!this.isAllowedCity(place)) {
          this.cityError = 'Sadece Istanbul ve Bursa adresleri secilebilir.';
          return;
        }

        const existing = this.findExistingAddress(formatted);
        if (existing) {
          this.startEdit(existing);
          return;
        }

        this.form.addressLine = formatted;
        this.form.lat = place?.geometry?.location?.lat?.() ?? 0;
        this.form.lng = place?.geometry?.location?.lng?.() ?? 0;
      });

      this.autocompleteInitialized = true;
    } catch {
      // Google Maps yuklenemezse manuel giris ile devam edilir.
    } finally {
      this.mapsLoading = false;
    }
  }

  private initializeAutocompleteSoon(): void {
    setTimeout(() => {
      void this.initializeAutocomplete();
    }, 0);
  }

  private resetFormState(): void {
    this.editingAddressId = null;
    this.searchText = '';
    this.cityError = '';
    this.form = this.createEmptyForm();
  }

  private findExistingAddress(addressLine: string): UserAddress | undefined {
    const normalized = this.normalize(addressLine);
    return this.addresses.find((entry) => {
      const candidate = this.normalize(entry.addressLine);
      return candidate === normalized || candidate.includes(normalized) || normalized.includes(candidate);
    });
  }

  private normalize(value: string): string {
    return value.toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();
  }

  private isAllowedCity(place: any): boolean {
    const fromComponents = (place?.address_components ?? [])
      .filter((component: any) => component.types.includes('administrative_area_level_1') || component.types.includes('locality'))
      .map((component: any) => this.normalize(component.long_name));

    const fromFormatted = this.normalize(place?.formatted_address || place?.name || '');
    const candidates = [...fromComponents, fromFormatted];

    return candidates.some((value) => this.allowedCities.some((city) => value.includes(city)));
  }

  private createEmptyForm() {
    return {
      label: '',
      addressLine: '',
      locationInfo: '',
      lat: 41.0082,
      lng: 28.9784,
      contactName: '',
      contactPhone: '',
      buildingNo: '',
      floor: '',
      apartmentNo: '',
      directions: '',
      note: '',
    };
  }
}
