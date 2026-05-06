export type UserRole = 'normal' | 'business' | 'restaurant' | 'motor-courier' | 'car-courier';
export type CarrierAvailabilityStatus = 'available' | 'busy' | 'offline';
export type CarrierMode = 'courier' | 'taxi' | 'tow';
export type CourierVehicleType = 'motorcycle' | 'car' | 'bicycle';

export interface CarrierProfile {
  applicationId: string;
  mode: CarrierMode;
  roleLabel: string;
  courierVehicleTypes?: CourierVehicleType[];
  courierSubtype?: CourierVehicleType | null;
}

export interface CarrierApplicationSummary {
  id: string;
  applicationKind: CarrierMode;
  status: 'pending' | 'approved' | 'rejected';
  roleLabel: string;
  createdAt: string;
  reviewNote?: string | null;
}

export interface UserLiveLocation {
  lat: number;
  lng: number;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  carrierModes?: CarrierMode[];
  carrierProfiles?: CarrierProfile[];
  hasCarrierAccess?: boolean;
  latestCarrierApplication?: CarrierApplicationSummary | null;
  favoriteAddressCount?: number;
  frequentRouteCount?: number;
  carrierAvailabilityStatus?: CarrierAvailabilityStatus;
  activeCarrierMode?: CarrierMode | null;
  liveLocation?: UserLiveLocation | null;
  pushToken?: string | null;
  pushPlatform?: 'android' | 'ios' | 'web' | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse {
  user: AuthUser;
  tokens: AuthTokens;
}

export interface RegisterPayload {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  role: UserRole;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RefreshResponse {
  accessToken: string;
}

export interface MeResponse {
  user: AuthUser;
  stats: {
    totalShipments: number;
    activeShipments: number;
    rating: number;
  };
}

export interface CarrierPresenceResponse {
  availabilityStatus: CarrierAvailabilityStatus;
  activeCarrierMode: CarrierMode | null;
  liveLocation: UserLiveLocation | null;
  pushToken: string | null;
  pushPlatform: 'android' | 'ios' | 'web' | null;
}

export interface UpdateProfilePayload {
  fullName: string;
  email: string;
  phone: string;
}
