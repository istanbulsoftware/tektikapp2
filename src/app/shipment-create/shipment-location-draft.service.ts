import { Injectable } from '@angular/core';
import { AddressPayload } from './address-picker-modal.component';

type ShipmentLocationDraft = {
  pickupAddress: AddressPayload;
  deliveryAddresses: AddressPayload[];
};

@Injectable({
  providedIn: 'root',
})
export class ShipmentLocationDraftService {
  private readonly storageKey = 'kurye_shipment_location_draft';

  save(draft: ShipmentLocationDraft): void {
    sessionStorage.setItem(this.storageKey, JSON.stringify(draft));
  }

  consume(): ShipmentLocationDraft | null {
    try {
      const raw = sessionStorage.getItem(this.storageKey);
      if (!raw) {
        return null;
      }

      sessionStorage.removeItem(this.storageKey);
      const parsed = JSON.parse(raw) as ShipmentLocationDraft;
      if (!parsed?.pickupAddress || !Array.isArray(parsed?.deliveryAddresses)) {
        return null;
      }

      return parsed;
    } catch {
      sessionStorage.removeItem(this.storageKey);
      return null;
    }
  }
}
