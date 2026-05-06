import { Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ShipmentRecord } from '../core/models/shipment.models';
import { ShipmentPricingPreview, ShipmentService } from '../core/services/shipment.service';
import { ShipmentCheckoutDraftService } from '../core/services/shipment-checkout-draft.service';
import { AddressBookService } from '../core/services/address-book.service';
import { AlertService } from '../core/services/alert.service';

type PaymentMethod = {
  id: string;
  label: string;
  detail: string;
  icon: string;
};

@Component({
  selector: 'app-payment',
  templateUrl: './payment.page.html',
  styleUrls: ['./payment.page.scss'],
  standalone: false,
})
export class PaymentPage {
  methods: PaymentMethod[] = [
    { id: 'card', label: 'Kredi/Banka Karti', detail: '3D secure ile guvenli ödeme', icon: 'card-outline' },
    { id: 'wallet', label: 'Kurye Cuzdan', detail: 'Bakiyeniz: 428.50 TL', icon: 'wallet-outline' },
    { id: 'cash', label: 'Kapida Nakit', detail: 'Teslimatta ödeme yap', icon: 'cash-outline' },
  ];

  selectedMethod = 'card';
  useInvoiceAddress = true;
  private shipmentId: string | null = null;
  shipment: ShipmentRecord | null = null;
  pricingPreview: ShipmentPricingPreview | null = null;
  pendingDraft = this.shipmentCheckoutDraftService.getDraft();
  isLoading = false;
  isCompleting = false;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly shipmentService: ShipmentService,
    private readonly shipmentCheckoutDraftService: ShipmentCheckoutDraftService,
    private readonly addressBookService: AddressBookService,
    private readonly alertService: AlertService
  ) {}

  async ionViewWillEnter(): Promise<void> {
    this.shipmentId = this.route.snapshot.queryParamMap.get('shipmentId');
    await this.loadShipment();
  }

  selectMethod(id: string): void {
    this.selectedMethod = id;
  }

  async completePayment(): Promise<void> {
    if (this.isCompleting) {
      return;
    }

    this.isCompleting = true;
    try {
      if (this.pendingDraft?.payload) {
        const created = await firstValueFrom(this.shipmentService.createShipment(this.pendingDraft.payload));
        void firstValueFrom(
          this.addressBookService.trackFavoriteRoute({
            mode: 'courier',
            originLabel: this.pendingDraft.payload.pickup.label,
            originAddressLine: this.pendingDraft.payload.pickup.addressLine,
            originLat: this.pendingDraft.payload.pickup.lat,
            originLng: this.pendingDraft.payload.pickup.lng,
            destinationLabel: this.pendingDraft.payload.dropoffs[0].label,
            destinationAddressLine: this.pendingDraft.payload.dropoffs[0].addressLine,
            destinationLat: this.pendingDraft.payload.dropoffs[0].lat,
            destinationLng: this.pendingDraft.payload.dropoffs[0].lng,
          })
        ).catch(() => undefined);
        this.shipmentCheckoutDraftService.clearDraft();
        await this.router.navigate(['/operation-search'], { queryParams: { type: 'shipment', id: created._id } });
        return;
      }

      if (!this.shipmentId) {
        await this.router.navigateByUrl('/tabs/shipments');
        return;
      }

      await this.router.navigate(['/operation-search'], { queryParams: { type: 'shipment', id: this.shipmentId } });
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Ödeme tamamlanirken bir hata olustu.');
    } finally {
      this.isCompleting = false;
    }
  }

  get vehicleLabel(): string {
    const vehicleType = this.shipment?.vehicleType ?? this.pendingDraft?.payload?.vehicleType;
    return vehicleType === 'araba' ? 'Araba' : 'Motor';
  }

  get distanceLabel(): string {
    const distanceKm = this.shipment?.distanceKm ?? this.pendingDraft?.payload?.distanceKm ?? 0;
    return `${distanceKm.toFixed(1)} km`;
  }

  get baseFee(): number {
    return this.pricingPreview?.basePrice ?? this.pendingDraft?.pricingPreview?.basePrice ?? 0;
  }

  get kmFee(): number {
    return this.pricingPreview?.kmFee ?? this.pendingDraft?.pricingPreview?.kmFee ?? 0;
  }

  get totalPrice(): number {
    return this.shipment?.totalPrice ?? this.pendingDraft?.pricingPreview?.totalPrice ?? 0;
  }

  private async loadShipment(): Promise<void> {
    this.pendingDraft = this.shipmentCheckoutDraftService.getDraft();

    if (this.pendingDraft?.payload) {
      this.shipment = null;
      this.pricingPreview = this.pendingDraft.pricingPreview;
      return;
    }

    if (!this.shipmentId) {
      this.shipment = null;
      this.pricingPreview = null;
      return;
    }

    this.isLoading = true;
    try {
      this.shipment = await firstValueFrom(this.shipmentService.getShipmentById(this.shipmentId));
      this.pricingPreview = await firstValueFrom(
        this.shipmentService.getPricingPreview({
          vehicleType: this.shipment.vehicleType,
          distanceKm: this.shipment.distanceKm
        })
      );
    } catch {
      this.shipment = null;
      this.pricingPreview = null;
    } finally {
      this.isLoading = false;
    }
  }
}

