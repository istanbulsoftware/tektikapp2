import { Injectable } from '@angular/core';
import { CreateShipmentPayload } from '../models/shipment.models';
import { ShipmentPricingPreview } from './shipment.service';

export type ShipmentCheckoutDraft = {
  payload: CreateShipmentPayload;
  pricingPreview: ShipmentPricingPreview | null;
};

@Injectable({ providedIn: 'root' })
export class ShipmentCheckoutDraftService {
  private static readonly storageKey = 'shipment_checkout_draft_v1';
  private draft: ShipmentCheckoutDraft | null = null;

  setDraft(draft: ShipmentCheckoutDraft): void {
    this.draft = draft;
    this.persistDraft(draft);
  }

  getDraft(): ShipmentCheckoutDraft | null {
    if (!this.draft) {
      this.draft = this.loadDraft();
    }
    return this.draft;
  }

  clearDraft(): void {
    this.draft = null;
    this.clearPersistedDraft();
  }

  private persistDraft(draft: ShipmentCheckoutDraft): void {
    try {
      sessionStorage.setItem(ShipmentCheckoutDraftService.storageKey, JSON.stringify(draft));
    } catch {
      // ignore storage write failures
    }
  }

  private loadDraft(): ShipmentCheckoutDraft | null {
    try {
      const raw = sessionStorage.getItem(ShipmentCheckoutDraftService.storageKey);
      if (!raw) {
        return null;
      }
      const parsed = JSON.parse(raw) as ShipmentCheckoutDraft;
      if (!parsed?.payload?.pickup || !Array.isArray(parsed?.payload?.dropoffs)) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  private clearPersistedDraft(): void {
    try {
      sessionStorage.removeItem(ShipmentCheckoutDraftService.storageKey);
    } catch {
      // ignore storage remove failures
    }
  }
}
