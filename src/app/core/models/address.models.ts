export interface UserAddress {
  _id: string;
  label: string;
  addressLine: string;
  isFavorite?: boolean;
  locationInfo?: string;
  lat: number;
  lng: number;
  contactName?: string;
  contactPhone?: string;
  buildingNo?: string;
  floor?: string;
  apartmentNo?: string;
  directions?: string;
  note?: string;
}

export interface AddressCreatePayload {
  label: string;
  addressLine: string;
  isFavorite?: boolean;
  locationInfo?: string;
  lat: number;
  lng: number;
  contactName?: string;
  contactPhone?: string;
  buildingNo?: string;
  floor?: string;
  apartmentNo?: string;
  directions?: string;
  note?: string;
}

export type AddressUpdatePayload = Partial<AddressCreatePayload>;

export type FavoriteRouteMode = 'courier' | 'taxi' | 'tow';

export interface FavoriteRoute {
  _id: string;
  mode: FavoriteRouteMode;
  originLabel: string;
  originAddressLine: string;
  originLat: number;
  originLng: number;
  destinationLabel: string;
  destinationAddressLine: string;
  destinationLat: number;
  destinationLng: number;
  useCount: number;
  lastUsedAt: string;
}

export interface FavoriteRouteTrackPayload {
  mode: FavoriteRouteMode;
  originLabel: string;
  originAddressLine: string;
  originLat: number;
  originLng: number;
  destinationLabel: string;
  destinationAddressLine: string;
  destinationLat: number;
  destinationLng: number;
}
