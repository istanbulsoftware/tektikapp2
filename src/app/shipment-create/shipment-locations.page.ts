import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ModalController } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { DispatchService, NearbyCarrierPreviewItem } from '../core/services/dispatch.service';
import { AddressPayload, AddressPickerModalComponent } from './address-picker-modal.component';
import { ShipmentLocationDraftService } from './shipment-location-draft.service';

@Component({
  selector: 'app-shipment-locations',
  templateUrl: './shipment-locations.page.html',
  styleUrls: ['./shipment-locations.page.scss'],
  standalone: false,
})
export class ShipmentLocationsPage {
  pickupAddress: AddressPayload = this.createEmptyAddress();
  deliveryAddresses: AddressPayload[] = [this.createEmptyAddress()];
  isReorderMode = false;
  reachableCarrierCount: number | null = null;
  isCheckingReachableCarriers = false;
  private selectedVehicleVariant: 'motor' | 'araba' = 'motor';
  nearbyCarriers: NearbyCarrierPreviewItem[] = [];
  previewRadiusKm = 0;

  constructor(
    private readonly location: Location,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly modalController: ModalController,
    private readonly draftService: ShipmentLocationDraftService,
    private readonly dispatchService: DispatchService,
  ) {}

  ionViewWillEnter(): void {
    const vehicleParam = this.route.snapshot.queryParamMap.get('vehicle');
    this.selectedVehicleVariant = vehicleParam === 'car' ? 'araba' : 'motor';

    const draft = this.draftService.consume();
    if (!draft) {
      return;
    }

    this.pickupAddress = { ...draft.pickupAddress };
    this.deliveryAddresses = draft.deliveryAddresses.length
      ? draft.deliveryAddresses.map((item) => ({ ...item }))
      : [this.createEmptyAddress()];

    if (this.pickupAddress.lat !== null && this.pickupAddress.lng !== null) {
      void this.refreshReachableCarrierCount();
    }
  }

  get locationCount(): number {
    const pickupCount = this.pickupAddress.address ? 1 : 0;
    const deliveryCount = this.deliveryAddresses.filter((item) => item.address).length;
    return pickupCount + deliveryCount;
  }

  get deliveryCount(): number {
    return this.deliveryAddresses.filter((item) => item.address).length;
  }

  goBack(): void {
    this.location.back();
  }

  async saveAndClose(): Promise<void> {
    this.draftService.save({
      pickupAddress: this.pickupAddress,
      deliveryAddresses: this.deliveryAddresses,
    });
    await this.router.navigate(['../'], { relativeTo: this.route });
  }

  addDeliveryAddress(): void {
    this.deliveryAddresses = [...this.deliveryAddresses, this.createEmptyAddress()];
  }

  removeDeliveryAddress(index: number): void {
    if (this.deliveryAddresses.length <= 1) {
      return;
    }

    this.deliveryAddresses = this.deliveryAddresses.filter((_, currentIndex) => currentIndex !== index);
  }

  toggleReorderMode(): void {
    this.isReorderMode = !this.isReorderMode;
  }

  moveDeliveryAddress(index: number, direction: 'up' | 'down'): void {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= this.deliveryAddresses.length) {
      return;
    }

    const next = [...this.deliveryAddresses];
    [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
    this.deliveryAddresses = next;
  }

  async openPickupModal(): Promise<void> {
    const result = await this.openAddressModal(this.pickupAddress, 'Cikis Adresi');
    if (!result) {
      return;
    }

    this.pickupAddress = { ...result };
    await this.refreshReachableCarrierCount();
  }

  async openDeliveryModal(index: number): Promise<void> {
    const result = await this.openAddressModal(this.deliveryAddresses[index], `Teslimat Adresi ${index + 1}`);
    if (!result) {
      return;
    }

    const next = [...this.deliveryAddresses];
    next[index] = { ...result };
    this.deliveryAddresses = next;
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

  private async refreshReachableCarrierCount(): Promise<void> {
    if (this.pickupAddress.lat === null || this.pickupAddress.lng === null) {
      this.reachableCarrierCount = null;
      this.nearbyCarriers = [];
      return;
    }

    this.isCheckingReachableCarriers = true;
    try {
      const preview = await firstValueFrom(
        this.dispatchService.getNearbyCarriersPreview({
          lat: this.pickupAddress.lat,
          lng: this.pickupAddress.lng,
          variant: this.selectedVehicleVariant,
          mode: 'courier',
          limit: 12
        })
      );
      this.nearbyCarriers = preview.items ?? [];
      this.reachableCarrierCount = this.nearbyCarriers.length;
      this.previewRadiusKm = preview.radiusKm ?? 0;
    } catch {
      this.reachableCarrierCount = null;
      this.nearbyCarriers = [];
      this.previewRadiusKm = 0;
    } finally {
      this.isCheckingReachableCarriers = false;
    }
  }
}
