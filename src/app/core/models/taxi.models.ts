export type TaxiType = 'sari' | 'buyuk' | 'luks';
export type TaxiRideStatus = 'created' | 'accepted' | 'arrived' | 'ongoing' | 'completed' | 'cancelled';
import { AssignedCarrierSummary, CustomerReview } from './operation.models';

export interface TaxiAddress {
  label: string;
  addressLine: string;
  lat: number;
  lng: number;
}

export interface CreateTaxiRidePayload {
  pickup: TaxiAddress;
  destination: TaxiAddress;
  taxiType: TaxiType;
  paymentType: 'card' | 'cash';
  meterOn: boolean;
  tipCall: boolean;
  distanceKm: number;
  estimatedFare: number;
}

export interface TaxiRideRecord extends CreateTaxiRidePayload {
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
  status: TaxiRideStatus;
  dispatchStatus: 'searching' | 'unavailable' | 'assigned';
  createdAt: string;
  updatedAt: string;
}
