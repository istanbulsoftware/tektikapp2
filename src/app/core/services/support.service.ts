import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from 'src/environments/environment';
import {
  AddSupportMessagePayload,
  CreateSupportTicketPayload,
  SupportStatus,
  SupportTicket,
  SupportTicketListResponse,
} from '../models/support.models';

@Injectable({ providedIn: 'root' })
export class SupportService {
  private readonly apiBaseUrl = environment.apiBaseUrl;

  constructor(private readonly http: HttpClient) {}

  listTickets(query?: {
    status?: SupportStatus;
    mode?: 'courier' | 'taxi' | 'tow';
    category?: 'general' | 'payment' | 'technical' | 'account' | 'operation';
    priority?: 'low' | 'normal' | 'high' | 'urgent';
    q?: string;
    page?: number;
    limit?: number;
  }) {
    let params = new HttpParams();
    if (query) {
      Object.entries(query).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          params = params.set(key, String(value));
        }
      });
    }

    return this.http.get<SupportTicketListResponse>(`${this.apiBaseUrl}/support/tickets`, { params });
  }

  getTicket(ticketId: string) {
    return this.http.get<SupportTicket>(`${this.apiBaseUrl}/support/tickets/${ticketId}`);
  }

  createTicket(payload: CreateSupportTicketPayload) {
    return this.http.post<SupportTicket>(`${this.apiBaseUrl}/support/tickets`, payload);
  }

  addMessage(ticketId: string, payload: AddSupportMessagePayload) {
    return this.http.post<SupportTicket>(`${this.apiBaseUrl}/support/tickets/${ticketId}/messages`, payload);
  }

  updateStatus(ticketId: string, status: SupportStatus) {
    return this.http.patch<SupportTicket>(`${this.apiBaseUrl}/support/tickets/${ticketId}/status`, { status });
  }
}
