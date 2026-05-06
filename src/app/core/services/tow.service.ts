import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from 'src/environments/environment';
import { CreateTowRequestPayload, TowRequestRecord, TowRequestStatus } from '../models/tow.models';

@Injectable({ providedIn: 'root' })
export class TowService {
  private readonly apiBaseUrl = environment.apiBaseUrl;

  constructor(private readonly http: HttpClient) {}

  createTowRequest(payload: CreateTowRequestPayload) {
    return this.http.post<TowRequestRecord>(`${this.apiBaseUrl}/tow-requests`, payload);
  }

  getTowRequests() {
    return this.http.get<TowRequestRecord[]>(`${this.apiBaseUrl}/tow-requests`);
  }

  getTowRequestById(id: string) {
    return this.http.get<TowRequestRecord>(`${this.apiBaseUrl}/tow-requests/${id}`);
  }

  updateTowRequestStatus(id: string, status: TowRequestStatus) {
    return this.http.patch<TowRequestRecord>(`${this.apiBaseUrl}/tow-requests/${id}/status`, { status });
  }
}
