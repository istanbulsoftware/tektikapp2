export type ServiceType = 'fast' | 'same-day' | 'scheduled';
export type PackageType = 'yemek' | 'hediye' | 'cicek' | 'evrak' | 'diger';
export type WeightTier = '5' | '10' | '15' | '20';
export type VehicleType = 'motor' | 'araba';
import { AssignedCarrierSummary, CustomerReview } from './operation.models';

export interface ShipmentAddress {
  label: string;
  addressLine: string;
  lat: number;
  lng: number;
}

export interface ShipmentStatusHistoryEntry {
  key: string;
  title: string;
  description?: string;
  actorType: 'system' | 'customer' | 'carrier' | 'admin';
  createdAt: string;
}

export interface CreateShipmentPayload {
  serviceType: ServiceType;
  packageType: PackageType;
  customPackageLabel?: string;
  weightTier: WeightTier;
  vehicleType: VehicleType;
  pickup: ShipmentAddress;
  dropoffs: ShipmentAddress[];
  distanceKm: number;
  scheduledAt?: string;
}

export interface ShipmentRecord extends CreateShipmentPayload {
  _id: string;
  customerId: string;
  totalPrice: number;
  courierId?: string;
  assignedCarrierName?: string;
  carrierLiveLocation?: {
    lat: number;
    lng: number;
    updatedAt: string;
  };
  assignedCarrier?: AssignedCarrierSummary;
  customerReview?: CustomerReview | null;
  etaMinutes?: number;
  trackingTargetLabel?: string;
  status: 'created' | 'assigned' | 'pickup_received' | 'at_delivery_point' | 'transferred' | 'cancelled' | 'completed';
  dispatchStatus: 'searching' | 'unavailable' | 'assigned';
  statusHistory?: ShipmentStatusHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}
