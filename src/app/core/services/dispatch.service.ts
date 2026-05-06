import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from 'src/environments/environment';

export type DispatchMode = 'courier' | 'taxi' | 'tow';

export interface DispatchOfferItem {
  id: string;
  mode: DispatchMode;
  operationType: 'shipment' | 'taxi_ride' | 'tow_request' | 'restaurant_order';
  operationId: string;
  title: string;
  pickupAddress: string;
  destinationAddress: string;
  destinationAddresses?: string[];
  amount: number;
  distanceKm: number;
  status: string;
  dispatchStatus: 'searching' | 'unavailable' | 'assigned';
  sentAt: string;
  expiresAt: string;
}

export interface NearbyPoolJobItem {
  id: string;
  operationType: 'shipment' | 'restaurant_order';
  title: string;
  serviceType: 'fast' | 'same-day' | 'scheduled';
  packageType: 'yemek' | 'hediye' | 'cicek' | 'evrak' | 'diger';
  customPackageLabel?: string | null;
  vehicleType: 'motor' | 'araba';
  pickupAddress: string;
  destinationAddress: string;
  amount: number;
  distanceKm: number | null;
  status: string;
  dispatchStatus: 'searching' | 'unavailable' | 'assigned';
  createdAt: string;
}

export interface PoolJobDetailItem {
  id: string;
  title: string;
  status: string;
  dispatchStatus: 'searching' | 'unavailable' | 'assigned';
  serviceType: 'fast' | 'same-day' | 'scheduled';
  packageType: 'yemek' | 'hediye' | 'cicek' | 'evrak' | 'diger';
  customPackageLabel?: string | null;
  vehicleType: 'motor' | 'araba';
  weightTier: '5' | '10' | '15' | '20' | null;
  amount: number;
  routeDistanceKm: number;
  distanceFromCourierKm: number | null;
  createdAt: string;
  pickup: { label: string; addressLine: string; lat: number; lng: number };
  dropoffs: Array<{ label: string; addressLine: string; lat: number; lng: number }>;
  customer: { fullName: string; phone: string } | null;
  courierContext: {
    fullName: string;
    availabilityStatus: 'available' | 'busy' | 'offline';
    activeCarrierMode: 'courier' | 'taxi' | 'tow' | null;
    hasLiveLocation: boolean;
  };
}

export interface DispatchInsights {
  dispatchRetrySec: number;
  dispatchWindowSec: number;
  dispatchRadiusKm: number;
  candidateWindowCount: number;
  availableCandidates: number;
  estimatedWaitMinutes: number;
  demandLevel: 'low' | 'medium' | 'high';
}

export interface CarrierJobItem {
  id: string;
  mode: DispatchMode;
  operationType: 'shipment' | 'taxi_ride' | 'tow_request' | 'restaurant_order';
  customerUserId?: string | null;
  title: string;
  customerName: string;
  customerPhone: string;
  pickupAddress: string;
  destinationAddress: string;
  destinationAddresses?: string[];
  amount: number;
  distanceKm: number;
  totalDropoffCount?: number;
  completedDropoffCount?: number;
  nextDropoffAddress?: string | null;
  dropoffSteps?: Array<{
    index: number;
    label: string;
    address: string;
    isCompleted: boolean;
    isNext: boolean;
  }>;
  handover?: {
    isActive: boolean;
    fromCourierId: string | null;
    fromCourierName: string | null;
    toCourierId: string | null;
    toCourierName: string | null;
    handoverLocation?: {
      label: string;
      addressLine: string;
      lat: number;
      lng: number;
    } | null;
    note?: string | null;
    sourceStatus?: 'pickup_received' | 'at_delivery_point' | 'transferred' | null;
    fromCourierConfirmedAt?: string | null;
    toCourierConfirmedAt?: string | null;
  } | null;
  status: string;
  statusLabel: string;
  dispatchStatus: 'searching' | 'unavailable' | 'assigned';
  payment?: string;
  cashSettlementStatus?: 'none' | 'courier_holds_cash' | 'restaurant_received';
  createdAt: string;
  updatedAt: string;
}

export interface CarrierOverview {
  mode: DispatchMode;
  availabilityStatus: 'available' | 'busy' | 'offline';
  activeCarrierMode: DispatchMode | null;
  pendingOfferCount: number;
  activeOperation: CarrierJobItem | null;
  stats: {
    activeCount: number;
    completedToday: number;
    todayEarnings: number;
  };
}

export interface NearbyCarrierPreviewItem {
  fullName: string;
  vehiclePlate: string;
  distanceKm: number;
}

export interface OfferTraceItem {
  id: string;
  carrierName: string;
  status: 'pending' | 'accepted' | 'rejected' | 'expired';
  distanceKm: number | null;
  sentAt: string;
  expiresAt: string;
  respondedAt: string | null;
  sequence: number;
  offsetSec: number;
  isActive: boolean;
}

export type ShipmentActionType =
  | 'cancel_before_pickup'
  | 'cancel_after_pickup'
  | 'delegate_packaged'
  | 'delegate_emergency'
  | 'partial_delegate'
  | 'report_breakdown'
  | 'security_risk'
  | 'handover_confirm_from'
  | 'handover_confirm_to'
  | 'unreachable_customer'
  | 'address_issue'
  | 'restaurant_delay'
  | 'customer_rejected';

@Injectable({ providedIn: 'root' })
export class DispatchService {
  private readonly apiBaseUrl = environment.apiBaseUrl;

  constructor(private readonly http: HttpClient) {}

  getOffers(mode: DispatchMode) {
    return this.http.get<{ items: DispatchOfferItem[] }>(`${this.apiBaseUrl}/dispatch/offers?mode=${mode}`);
  }

  getNearbyPoolJobs(mode: DispatchMode) {
    return this.http.get<{ items: NearbyPoolJobItem[] }>(`${this.apiBaseUrl}/dispatch/nearby-pool-jobs?mode=${mode}`);
  }

  getPoolJobDetail(id: string) {
    return this.http.get<{ item: PoolJobDetailItem }>(`${this.apiBaseUrl}/dispatch/pool-jobs/${id}`);
  }

  respondPoolJob(id: string, action: 'accept' | 'reject') {
    return this.http.patch<{ ok: boolean; item?: CarrierJobItem }>(
      `${this.apiBaseUrl}/dispatch/pool-jobs/${id}`,
      { action }
    );
  }

  getInsights(params: {
    mode: DispatchMode;
    distanceKm?: number;
    variant?: string;
    condition?: string;
  }) {
    const query = new URLSearchParams({
      mode: params.mode,
      ...(params.distanceKm !== undefined ? { distanceKm: String(params.distanceKm) } : {}),
      ...(params.variant ? { variant: params.variant } : {}),
      ...(params.condition ? { condition: params.condition } : {})
    });
    return this.http.get<DispatchInsights>(`${this.apiBaseUrl}/dispatch/insights?${query.toString()}`);
  }

  getNearbyCarriersPreview(params: {
    lat: number;
    lng: number;
    variant: 'motor' | 'araba';
    mode?: DispatchMode;
    limit?: number;
  }) {
    const query = new URLSearchParams({
      mode: params.mode ?? 'courier',
      lat: String(params.lat),
      lng: String(params.lng),
      variant: params.variant,
      ...(params.limit ? { limit: String(params.limit) } : {})
    });
    return this.http.get<{ radiusKm: number; items: NearbyCarrierPreviewItem[] }>(
      `${this.apiBaseUrl}/dispatch/nearby-carriers-preview?${query.toString()}`
    );
  }

  getEligibleCarriersPreview(params: {
    lat: number;
    lng: number;
    variant: 'motor' | 'araba';
    mode?: DispatchMode;
    limit?: number;
  }) {
    const query = new URLSearchParams({
      mode: params.mode ?? 'courier',
      lat: String(params.lat),
      lng: String(params.lng),
      variant: params.variant,
      ...(params.limit ? { limit: String(params.limit) } : {})
    });
    return this.http.get<{ radiusKm: number; items: NearbyCarrierPreviewItem[] }>(
      `${this.apiBaseUrl}/dispatch/eligible-carriers-preview?${query.toString()}`
    );
  }

  getOfferTrace(params: { operationType: 'shipment' | 'taxi_ride' | 'tow_request'; operationId: string }) {
    const query = new URLSearchParams({
      operationType: params.operationType,
      operationId: params.operationId
    });
    return this.http.get<{ items: OfferTraceItem[] }>(`${this.apiBaseUrl}/dispatch/offer-trace?${query.toString()}`);
  }

  acceptOffer(id: string) {
    return this.http.patch(`${this.apiBaseUrl}/dispatch/offers/${id}/accept`, {});
  }

  rejectOffer(id: string) {
    return this.http.patch(`${this.apiBaseUrl}/dispatch/offers/${id}/reject`, {});
  }

  getCarrierOverview(mode: DispatchMode) {
    return this.http.get<CarrierOverview>(`${this.apiBaseUrl}/dispatch/carrier-overview?mode=${mode}`);
  }

  getCarrierJobs(mode: DispatchMode, scope: 'active' | 'completed' | 'all' = 'active') {
    return this.http.get<{ items: CarrierJobItem[] }>(
      `${this.apiBaseUrl}/dispatch/carrier-jobs?mode=${mode}&scope=${scope}`
    );
  }

  updateCarrierJobStatus(
    operationType: CarrierJobItem['operationType'],
    id: string,
    status: string
  ) {
    return this.http.patch<{ ok: boolean; item: CarrierJobItem }>(
      `${this.apiBaseUrl}/dispatch/carrier-jobs/${operationType}/${id}/status`,
      { status }
    );
  }

  runShipmentAction(
    id: string,
    payload: {
      action: ShipmentActionType;
      note?: string;
      delegateStepIndex?: number;
      handoverLocation?: {
        label: string;
        addressLine: string;
        lat: number;
        lng: number;
      };
      restartDispatch?: boolean;
    }
  ) {
    return this.http.patch<{ ok: boolean; item?: CarrierJobItem }>(
      `${this.apiBaseUrl}/dispatch/carrier-jobs/shipment/${id}/action`,
      payload
    );
  }
}
