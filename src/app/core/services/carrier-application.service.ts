import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';

export type CarrierApplyType = 'moto-courier' | 'car-courier' | 'taxi' | 'tow';

export type CarrierApplyPayload = {
  type: CarrierApplyType;
  fullName: string;
  identityNumber: string;
  birthDate: string;
  phone: string;
  email?: string;
  cityDistrict: string;
  vehiclePlate?: string;
  licenseClass: string;
  dailyHours?: number | null;
  hasExperience?: boolean;
  notes?: string;
  taxiLicenseNumber?: string;
  drivingShift?: 'day' | 'night' | 'flexible' | '';
  towVehicleType?: 'flatbed' | 'hook' | 'multi' | '';
  serviceRadiusKm?: number | null;
  roadsideSupportTypes?: Array<'car' | 'motorcycle' | 'commercial' | 'heavy'>;
  kvkkAccepted: boolean;
  files: {
    licensePhoto: File;
    identityFront: File;
    identityBack: File;
    criminalRecord: File;
  };
};

type CarrierApplicationResponse = {
  message: string;
  id: string;
};

@Injectable({ providedIn: 'root' })
export class CarrierApplicationService {
  private readonly apiBaseUrl = environment.apiBaseUrl;

  constructor(private readonly http: HttpClient) {}

  submitApplication(payload: CarrierApplyPayload): Observable<CarrierApplicationResponse> {
    const formData = new FormData();

    formData.append('fullName', payload.fullName.trim());
    formData.append('identityNumber', payload.identityNumber.trim());
    formData.append('birthDate', payload.birthDate);
    formData.append('phone', payload.phone.trim());
    formData.append('email', payload.email?.trim() ?? '');
    formData.append('cityDistrict', payload.cityDistrict.trim());
    formData.append('licenseClass', payload.licenseClass.trim());
    formData.append('kvkkAccepted', String(payload.kvkkAccepted));

    if (payload.vehiclePlate?.trim()) {
      formData.append('vehiclePlate', payload.vehiclePlate.trim());
    }

    if (typeof payload.dailyHours === 'number') {
      formData.append('dailyHours', String(payload.dailyHours));
    }

    if (typeof payload.hasExperience === 'boolean') {
      formData.append('hasExperience', String(payload.hasExperience));
    }

    if (payload.notes?.trim()) {
      formData.append('notes', payload.notes.trim());
    }

    if (payload.type === 'moto-courier' || payload.type === 'car-courier') {
      formData.append('workTypes', 'courier');
      formData.append('courierVehicleTypes', payload.type === 'moto-courier' ? 'motorcycle' : 'car');
    }

    if (payload.type === 'taxi') {
      formData.append('workTypes', 'taxi');
      formData.append('taxiLicenseNumber', payload.taxiLicenseNumber?.trim() ?? '');
      if (payload.drivingShift) {
        formData.append('drivingShift', payload.drivingShift);
      }
    }

    if (payload.type === 'tow') {
      formData.append('workTypes', 'tow');
      formData.append('towVehicleType', payload.towVehicleType ?? 'flatbed');
      if (typeof payload.serviceRadiusKm === 'number') {
        formData.append('serviceRadiusKm', String(payload.serviceRadiusKm));
      }
      for (const supportType of payload.roadsideSupportTypes ?? []) {
        formData.append('roadsideSupportTypes', supportType);
      }
    }

    formData.append('licensePhoto', payload.files.licensePhoto);
    formData.append('identityFront', payload.files.identityFront);
    formData.append('identityBack', payload.files.identityBack);
    formData.append('criminalRecord', payload.files.criminalRecord);

    return this.http.post<CarrierApplicationResponse>(this.getEndpoint(payload.type), formData);
  }

  private getEndpoint(type: CarrierApplyType): string {
    if (type === 'taxi') {
      return `${this.apiBaseUrl}/public-sync/taxi-application`;
    }
    if (type === 'tow') {
      return `${this.apiBaseUrl}/public-sync/tow-application`;
    }
    return `${this.apiBaseUrl}/public-sync/courier-application`;
  }
}
