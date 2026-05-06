import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from 'src/environments/environment';
import { CreateTaxiRidePayload, TaxiRideRecord, TaxiRideStatus } from '../models/taxi.models';

@Injectable({ providedIn: 'root' })
export class TaxiService {
  private readonly apiBaseUrl = environment.apiBaseUrl;

  constructor(private readonly http: HttpClient) {}

  createRide(payload: CreateTaxiRidePayload) {
    return this.http.post<TaxiRideRecord>(`${this.apiBaseUrl}/taxi-rides`, payload);
  }

  getRides() {
    return this.http.get<TaxiRideRecord[]>(`${this.apiBaseUrl}/taxi-rides`);
  }

  getRideById(id: string) {
    return this.http.get<TaxiRideRecord>(`${this.apiBaseUrl}/taxi-rides/${id}`);
  }

  updateRideStatus(id: string, status: TaxiRideStatus) {
    return this.http.patch<TaxiRideRecord>(`${this.apiBaseUrl}/taxi-rides/${id}/status`, { status });
  }
}
