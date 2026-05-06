export type TowVehicleType = 'binek' | 'suv' | 'minibus';
export type TowVehicleCondition = 'running' | 'not_running';
export type TowRequestStatus = 'created' | 'accepted' | 'on_way' | 'loading' | 'towed' | 'completed' | 'cancelled';
import { AssignedCarrierSummary, CustomerReview } from './operation.models';

export interface TowAddress {
  label: string;
  addressLine: string;
  lat: number;
  lng: number;
}

export interface CreateTowRequestPayload {
  pickup: TowAddress;
  destination: TowAddress;
  vehicleType: TowVehicleType;
  vehicleCondition: TowVehicleCondition;
  note?: string;
  distanceKm: number;
  estimatedPrice: number;
}

export interface TowRequestRecord extends CreateTowRequestPayload {
  _id: string;
  customerId: string;
  driverId?: string;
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
  status: TowRequestStatus;
  dispatchStatus: 'searching' | 'unavailable' | 'assigned';
  createdAt: string;
  updatedAt: string;
}
