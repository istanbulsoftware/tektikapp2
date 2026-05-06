import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoadingController, ModalController } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { environment } from 'src/environments/environment';
import { AddressBookService } from '../core/services/address-book.service';
import { CreateShipmentPayload, PackageType, WeightTier } from '../core/models/shipment.models';
import { ShipmentPricingPreview, ShipmentService } from '../core/services/shipment.service';
import { AlertService } from '../core/services/alert.service';
import { DispatchInsights, DispatchService } from '../core/services/dispatch.service';
import { GoogleMapsLoaderService } from '../shared/google-maps-loader.service';
import { AddressPayload, AddressPickerModalComponent } from './address-picker-modal.component';
import { ShipmentLocationDraftService } from './shipment-location-draft.service';
import { ShipmentCheckoutDraftService } from '../core/services/shipment-checkout-draft.service';

type VehicleType = {
  id: string;
  label: string;
  capacity: string;
  icon: string;
};

type ShipmentMode = {
  id: string;
  label: string;
  icon: string;
};

@Component({
  selector: 'app-shipment-create',
  templateUrl: './shipment-create.page.html',
  styleUrls: ['./shipment-create.page.scss'],
  standalone: false,
})
export class ShipmentCreatePage {
  vehicleTypes: VehicleType[] = [
    { id: 'motor', label: 'Motor', capacity: '20 kg', icon: 'navigate-outline' },
    { id: 'car', label: 'Araba', capacity: '200 kg', icon: 'car-sport-outline' },
  ];

  selectedVehicleId = 'motor';
  shipmentModes: ShipmentMode[] = [
    { id: 'fast', label: 'Hızlı Gönderi', icon: 'flash-outline' },
    { id: 'same-day', label: 'Gun İçinde', icon: 'time-outline' },
    { id: 'scheduled', label: 'Ileri Tarihli', icon: 'calendar-outline' },
  ];
  selectedShipmentMode = 'fast';
  scheduledDateTime: string | null = null;
  isScheduleModalOpen = false;
  minScheduleDateIso = new Date().toISOString();
  packageTypes: string[] = ['Yemek', 'Hediye', 'Cicek', 'Evrak', 'Diger'];
  selectedPackageType = 'Evrak';
  customPackageLabel = '';
  isPackageModalOpen = false;
  tempCustomPackageLabel = '';
  tempWeight = '20 kg';
  weightOptions: string[] = ['5 kg', '10 kg', '15 kg', '20 kg'];
  selectedWeight = '20 kg';
  totalKm: number | null = null;
  isReorderMode = false;
  isSubmitting = false;
  dispatchInsight: DispatchInsights | null = null;
  pricingPreview: ShipmentPricingPreview | null = null;
  pickupAddress: AddressPayload = this.createEmptyAddress();
  deliveryAddresses: AddressPayload[] = [this.createEmptyAddress()];
  private lastRepeatId: string | null = null;
  private hasLoadedInitialSources = false;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly modalController: ModalController,
    private readonly googleMapsLoader: GoogleMapsLoaderService,
    private readonly addressBookService: AddressBookService,
    private readonly shipmentService: ShipmentService,
    private readonly dispatchService: DispatchService,
    private readonly loadingController: LoadingController,
    private readonly alertService: AlertService,
    private readonly location: Location,
    private readonly locationDraftService: ShipmentLocationDraftService,
    private readonly shipmentCheckoutDraftService: ShipmentCheckoutDraftService
  ) {}

  async ionViewWillEnter(): Promise<void> {
    await this.applyLocationDraftIfExists();

    if (!this.hasLoadedInitialSources) {
      await this.loadRepeatPayloadIfNeeded();
      await this.loadFavoriteRouteIfNeeded();
      this.hasLoadedInitialSources = true;
    }

    await this.refreshPricingPreview();
    await this.refreshDispatchInsights();
  }

  goBack(): void {
    this.location.back();
  }

  selectVehicle(id: string): void {
    this.selectedVehicleId = id;
    void this.refreshPricingPreview();
    void this.refreshDispatchInsights();
  }

  get estimatedWaitMinutes(): number {
    if (this.dispatchInsight) {
      return this.dispatchInsight.estimatedWaitMinutes;
    }

    const distance = this.totalKm ?? 2.5;
    const modeFactor: Record<string, number> = {
      fast: 1,
      'same-day': 1.35,
      scheduled: 1.15,
    };
    const vehicleFactor = this.selectedVehicleId === 'car' ? 1.2 : 1;
    const hour = new Date().getHours();
    const peakFactor = hour >= 17 && hour <= 20 ? 1.3 : hour >= 11 && hour <= 14 ? 1.15 : 1;

    return Math.max(
      4,
      Math.round(distance * 1.6 * vehicleFactor * (modeFactor[this.selectedShipmentMode] || 1) * peakFactor)
    );
  }

  get densityLabel(): string {
    const wait = this.estimatedWaitMinutes;
    if (wait <= 6) {
      return 'Dusuk Yogunluk';
    }
    if (wait <= 10) {
      return 'Orta Yogunluk';
    }
    return 'Yuksek Yogunluk';
  }

  get densityTone(): 'low' | 'medium' | 'high' {
    if (this.dispatchInsight) {
      return this.dispatchInsight.demandLevel;
    }

    const wait = this.estimatedWaitMinutes;
    if (wait <= 6) {
      return 'low';
    }
    if (wait <= 10) {
      return 'medium';
    }
    return 'high';
  }

  get totalPrice(): number {
    return this.pricingPreview?.totalPrice ?? 0;
  }

  selectShipmentMode(mode: string): void {
    this.selectedShipmentMode = mode;
    void this.refreshDispatchInsights();
    if (mode === 'scheduled') {
      this.openScheduleModal();
    }
  }

  get dispatchHintText(): string {
    if (!this.dispatchInsight) {
      return `${this.selectedVehicleId === 'car' ? 'Araba' : 'Motor'} için yakin taşıyıcılar taraniyor`;
    }

    return `${this.dispatchInsight.availableCandidates} müsait taşıyıcı · ${this.dispatchInsight.dispatchRetrySec} sn araliklarla bilgilendiriliyor`;
  }

  get isScheduledMode(): boolean {
    return this.selectedShipmentMode === 'scheduled';
  }

  selectPackageType(type: string): void {
    if (type === 'Diger') {
      this.openOtherPackageModal();
      return;
    }

    this.selectedPackageType = type;
    this.customPackageLabel = '';
  }

  selectWeight(weight: string): void {
    this.selectedWeight = weight;
  }

  openScheduleModal(): void {
    this.isScheduleModalOpen = true;
  }

  closeScheduleModal(): void {
    this.isScheduleModalOpen = false;
  }

  confirmScheduleModal(): void {
    this.isScheduleModalOpen = false;
  }

  openOtherPackageModal(): void {
    this.tempCustomPackageLabel = this.customPackageLabel;
    this.tempWeight = this.selectedWeight;
    this.isPackageModalOpen = true;
  }

  closePackageModal(): void {
    this.isPackageModalOpen = false;
  }

  selectWeightInModal(weight: string): void {
    this.tempWeight = weight;
  }

  async confirmPackageModal(): Promise<void> {
    if (!this.tempCustomPackageLabel.trim()) {
      await this.alertService.warning('Diger paket turu için aciklama girin.');
      return;
    }

    this.selectedPackageType = 'Diger';
    this.customPackageLabel = this.tempCustomPackageLabel.trim();
    this.selectedWeight = this.tempWeight;
    this.isPackageModalOpen = false;
  }

  addDeliveryAddress(): void {
    this.deliveryAddresses.push(this.createEmptyAddress());
  }

  async removeDeliveryAddress(index: number): Promise<void> {
    if (this.deliveryAddresses.length <= 1) {
      return;
    }

    this.deliveryAddresses.splice(index, 1);
    await this.calculateTotalKm();
  }

  toggleReorderMode(): void {
    this.isReorderMode = !this.isReorderMode;
  }

  moveDeliveryAddress(index: number, direction: 'up' | 'down'): void {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= this.deliveryAddresses.length) {
      return;
    }

    const updated = [...this.deliveryAddresses];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;
    this.deliveryAddresses = updated;
    void this.calculateTotalKm();
  }

  async openPickupModal(): Promise<void> {
    const result = await this.openAddressModal(this.pickupAddress, 'Cikis Adresi');
    if (!result) {
      return;
    }

    this.pickupAddress = { ...result };
    await this.calculateTotalKm();
  }

  async openDeliveryModal(index: number): Promise<void> {
    const current = this.deliveryAddresses[index];
    const result = await this.openAddressModal(current, `Teslimat Adresi ${index + 1}`);
    if (!result) {
      return;
    }

    const updated = [...this.deliveryAddresses];
    updated[index] = { ...result };
    this.deliveryAddresses = updated;
    await this.calculateTotalKm();
  }

  async openLocationsEditor(): Promise<void> {
    this.locationDraftService.save({
      pickupAddress: this.pickupAddress,
      deliveryAddresses: this.deliveryAddresses,
    });
    await this.router.navigate(['locations'], {
      relativeTo: this.route,
      queryParams: {
        vehicle: this.selectedVehicleId,
      },
    });
  }

  get totalLocationCount(): number {
    const pickupCount = this.pickupAddress.address ? 1 : 0;
    const deliveryCount = this.deliveryAddresses.filter((entry) => !!entry.address).length;
    return pickupCount + deliveryCount;
  }

  get deliveryCount(): number {
    return this.deliveryAddresses.filter((entry) => !!entry.address).length;
  }

  async createShipment(): Promise<void> {
    if (!this.canSubmit) {
      await this.alertService.warning('Lutfen cikis ve teslimat adreslerini secin.');
      return;
    }

    if (this.isScheduledMode && !this.scheduledDateTime) {
      await this.alertService.warning('Ileri tarihli gönderi için tarih/saat secin.');
      return;
    }

    const payload = this.buildCreatePayload();
    if (!payload) {
      await this.alertService.error('Adres bilgileri eksik veya gecersiz.');
      return;
    }

    this.isSubmitting = true;
    const loading = await this.loadingController.create({ message: 'Ödeme adimina yönlendiriliyor...' });
    await loading.present();

    try {
      this.shipmentCheckoutDraftService.setDraft({
        payload,
        pricingPreview: this.pricingPreview
      });
      await this.router.navigate(['/payment']);
    } catch (error: any) {
      const message = error?.error?.message || 'Ödeme adimina gecilirken bir hata olustu.';
      await this.alertService.error(message);
    } finally {
      this.isSubmitting = false;
      await loading.dismiss();
    }
  }

  get canSubmit(): boolean {
    const pickupReady = this.pickupAddress.lat !== null && this.pickupAddress.lng !== null && !!this.pickupAddress.address;
    const hasDelivery = this.deliveryAddresses.length > 0;
    const allDeliveriesReady = this.deliveryAddresses.every((entry) => entry.lat !== null && entry.lng !== null && !!entry.address);
    const scheduleReady = !this.isScheduledMode || !!this.scheduledDateTime;
    const otherPackageReady = this.selectedPackageType !== 'Diger' || !!this.customPackageLabel.trim();
    return pickupReady && hasDelivery && allDeliveriesReady && scheduleReady && otherPackageReady;
  }

  private async openAddressModal(initialData: AddressPayload, title: string): Promise<AddressPayload | null> {
    const modal = await this.modalController.create({
      component: AddressPickerModalComponent,
      componentProps: {
        initialData,
        title,
      },
    });
    await modal.present();
    const { data, role } = await modal.onDidDismiss<AddressPayload>();
    if (role !== 'confirm' || !data) {
      return null;
    }
    return data;
  }

  private createEmptyAddress(): AddressPayload {
    return {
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
  }

  private buildCreatePayload(): CreateShipmentPayload | null {
    if (this.pickupAddress.lat === null || this.pickupAddress.lng === null) {
      return null;
    }

    const dropoffs = this.deliveryAddresses
      .filter((entry) => entry.lat !== null && entry.lng !== null && !!entry.address)
      .map((entry, index) => ({
        label: `Teslimat ${index + 1}`,
        addressLine: entry.address,
        lat: entry.lat as number,
        lng: entry.lng as number,
      }));

    if (dropoffs.length === 0) {
      return null;
    }

    return {
      serviceType: this.selectedShipmentMode as 'fast' | 'same-day' | 'scheduled',
      packageType: this.toApiPackageType(this.selectedPackageType),
      ...(this.selectedPackageType === 'Diger' && this.customPackageLabel
        ? { customPackageLabel: this.customPackageLabel }
        : {}),
      weightTier: this.toApiWeight(this.selectedWeight),
      vehicleType: this.selectedVehicleId === 'car' ? 'araba' : 'motor',
      pickup: {
        label: 'Cikis',
        addressLine: this.pickupAddress.address,
        lat: this.pickupAddress.lat,
        lng: this.pickupAddress.lng,
      },
      dropoffs,
      distanceKm: this.totalKm ?? 0,
      ...(this.scheduledDateTime ? { scheduledAt: new Date(this.scheduledDateTime).toISOString() } : {}),
    };
  }

  private toApiPackageType(value: string): PackageType {
    const normalized = value.toLocaleLowerCase('tr-TR');
    if (normalized.includes('yemek')) {
      return 'yemek';
    }
    if (normalized.includes('hediye')) {
      return 'hediye';
    }
    if (normalized.includes('cicek')) {
      return 'cicek';
    }
    if (normalized.includes('evrak')) {
      return 'evrak';
    }
    return 'diger';
  }

  private toApiWeight(value: string): WeightTier {
    const parsed = value.replace(/[^0-9]/g, '');
    if (parsed === '5' || parsed === '10' || parsed === '15' || parsed === '20') {
      return parsed;
    }
    return '20';
  }

  private async calculateTotalKm(): Promise<void> {
    const pickupReady = this.pickupAddress.lat !== null && this.pickupAddress.lng !== null;
    const destinations = this.deliveryAddresses.filter((entry) => entry.lat !== null && entry.lng !== null);
    if (!pickupReady || destinations.length === 0) {
      this.totalKm = null;
      await this.refreshPricingPreview();
      return;
    }

    try {
      await this.googleMapsLoader.load(environment.googleMapsApiKey);
      const maps = window.google.maps;
      const service = new maps.DistanceMatrixService();
      const points = [
        new maps.LatLng(this.pickupAddress.lat, this.pickupAddress.lng),
        ...destinations.map((entry) => new maps.LatLng(entry.lat, entry.lng)),
      ];

      const segmentOrigins = points.slice(0, -1);
      const segmentDestinations = points.slice(1);

      const rows = await new Promise<any[]>((resolve, reject) => {
        service.getDistanceMatrix(
          {
            origins: segmentOrigins,
            destinations: segmentDestinations,
            travelMode: maps.TravelMode.DRIVING,
            unitSystem: maps.UnitSystem.METRIC,
          },
          (response: any, status: string) => {
            if (status !== 'OK' || !response?.rows) {
              reject(new Error('Distance matrix error'));
              return;
            }
            resolve(response.rows);
          }
        );
      });

      const meters = rows.reduce((sum: number, row: any, idx: number) => {
        const element = row?.elements?.[idx];
        if (element?.status === 'OK' && element.distance?.value) {
          return sum + element.distance.value;
        }
        return sum;
      }, 0);

      this.totalKm = Math.round((meters / 1000) * 10) / 10;
      await this.refreshPricingPreview();
      await this.refreshDispatchInsights();
    } catch {
      this.totalKm = null;
      await this.refreshPricingPreview();
      await this.refreshDispatchInsights();
    }
  }

  private async refreshDispatchInsights(): Promise<void> {
    try {
      this.dispatchInsight = await firstValueFrom(
        this.dispatchService.getInsights({
          mode: 'courier',
          distanceKm: this.totalKm ?? 0,
          variant: this.selectedVehicleId,
        })
      );
    } catch {
      this.dispatchInsight = null;
    }
  }

  private async refreshPricingPreview(): Promise<void> {
    try {
      this.pricingPreview = await firstValueFrom(
        this.shipmentService.getPricingPreview({
          vehicleType: this.selectedVehicleId === 'car' ? 'araba' : 'motor',
          distanceKm: this.totalKm ?? 0,
        })
      );
    } catch {
      this.pricingPreview = null;
    }
  }

  private async applyLocationDraftIfExists(): Promise<void> {
    const draft = this.locationDraftService.consume();
    if (!draft) {
      return;
    }

    this.pickupAddress = { ...draft.pickupAddress };
    this.deliveryAddresses = draft.deliveryAddresses.length
      ? draft.deliveryAddresses.map((entry) => ({ ...entry }))
      : [this.createEmptyAddress()];
    await this.calculateTotalKm();
  }

  private async loadRepeatPayloadIfNeeded(): Promise<void> {
    const repeatId = this.route.snapshot.queryParamMap.get('repeatId');
    if (!repeatId || repeatId === this.lastRepeatId) {
      return;
    }

    try {
      const record = await firstValueFrom(this.shipmentService.getShipmentById(repeatId));
      this.lastRepeatId = repeatId;
      this.selectedShipmentMode = record.serviceType;
      this.selectedVehicleId = record.vehicleType === 'araba' ? 'car' : 'motor';
      this.selectedWeight = `${record.weightTier} kg`;
      this.selectedPackageType = this.fromApiPackageType(record.packageType);
      this.customPackageLabel = record.customPackageLabel || '';
      this.pickupAddress = this.mapRecordAddress(record.pickup);
      this.deliveryAddresses = record.dropoffs.map((dropoff) => this.mapRecordAddress(dropoff));
      this.scheduledDateTime = record.scheduledAt
        ? new Date(record.scheduledAt).toISOString().slice(0, 16)
        : null;
      await this.calculateTotalKm();
      await this.alertService.success('Geçmiş gönderi bilgileri forma yansitildi.');
    } catch {
      await this.alertService.warning('Geçmiş gönderi bilgileri yüklenemedi.');
    }
  }

  private async loadFavoriteRouteIfNeeded(): Promise<void> {
    const favoriteRouteId = this.route.snapshot.queryParamMap.get('favoriteRouteId');
    if (!favoriteRouteId) {
      return;
    }

    try {
      const routes = await firstValueFrom(this.addressBookService.getFavoriteRoutes());
      const match = routes.find((item) => item._id === favoriteRouteId && item.mode === 'courier');
      if (!match) {
        return;
      }

      this.pickupAddress = {
        address: match.originAddressLine,
        lat: match.originLat,
        lng: match.originLng,
        personName: '',
        phone: '',
        apartmentNo: '',
        floorNo: '',
        flatNo: '',
        note: '',
      };
      this.deliveryAddresses = [{
        address: match.destinationAddressLine,
        lat: match.destinationLat,
        lng: match.destinationLng,
        personName: '',
        phone: '',
        apartmentNo: '',
        floorNo: '',
        flatNo: '',
        note: '',
      }];
      await this.calculateTotalKm();
    } catch {
      // ignore
    }
  }

  private mapRecordAddress(address: { addressLine: string; lat: number; lng: number }): AddressPayload {
    return {
      address: address.addressLine,
      lat: address.lat,
      lng: address.lng,
      personName: '',
      phone: '',
      apartmentNo: '',
      floorNo: '',
      flatNo: '',
      note: '',
    };
  }

  private fromApiPackageType(value: PackageType): string {
    const map: Record<PackageType, string> = {
      yemek: 'Yemek',
      hediye: 'Hediye',
      cicek: 'Cicek',
      evrak: 'Evrak',
      diger: 'Diger',
    };
    return map[value];
  }
}


