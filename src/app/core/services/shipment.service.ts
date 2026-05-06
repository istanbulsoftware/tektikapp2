import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from 'src/environments/environment';
import { CreateShipmentPayload, ShipmentRecord } from '../models/shipment.models';

export interface ShipmentPricingPreview {
  basePrice: number;
  perKmFee: number;
  kmFee: number;
  totalPrice: number;
  distanceKm: number;
}

@Injectable({ providedIn: 'root' })
export class ShipmentService {
  private readonly apiBaseUrl = environment.apiBaseUrl;

  constructor(private readonly http: HttpClient) {}

  createShipment(payload: CreateShipmentPayload) {
    return this.http.post<ShipmentRecord>(`${this.apiBaseUrl}/shipments`, payload);
  }

  getPricingPreview(params: { vehicleType: 'motor' | 'araba'; distanceKm: number }) {
    return this.http.get<ShipmentPricingPreview>(
      `${this.apiBaseUrl}/shipments/priçing/preview?vehicleType=${params.vehicleType}&distanceKm=${params.distanceKm}`
    );
  }

  getShipments() {
    return this.http.get<ShipmentRecord[]>(`${this.apiBaseUrl}/shipments`);
  }

  getShipmentById(id: string) {
    return this.http.get<ShipmentRecord>(`${this.apiBaseUrl}/shipments/${id}`);
  }

  updateShipmentStatus(id: string, status: ShipmentRecord['status']) {
    return this.http.patch<ShipmentRecord>(`${this.apiBaseUrl}/shipments/${id}/status`, { status });
  }
}

