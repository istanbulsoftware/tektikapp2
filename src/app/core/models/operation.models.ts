export type OperationType = 'shipment' | 'taxi_ride' | 'tow_request';

export interface AssignedCarrierSummary {
  id: string;
  fullName: string;
  phone: string;
  roleLabel: string;
  vehicleLabel?: string;
  rating?: number;
  totalReviews?: number;
}

export interface CustomerReview {
  _id?: string;
  operationType?: OperationType;
  operationId?: string;
  rating: number;
  comment?: string;
  reviewerRole?: 'customer' | 'carrier';
  revieweeRole?: 'customer' | 'carrier';
  counterpart?: {
    id: string;
    fullName: string;
    phone?: string;
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface ActiveOperationTarget {
  operationType: OperationType;
  operationId: string;
  route: string;
}

export interface ActiveOperationItem extends ActiveOperationTarget {
  createdAt: string;
  modeLabel: string;
  statusLabel: string;
  title: string;
  subtitle: string;
  dispatchState: 'searching' | 'assigned';
  etaText?: string;
  carrierName?: string;
  liveHint?: string;
  originLabel?: string;
  destinationLabel?: string;
}
