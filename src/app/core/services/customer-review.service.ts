import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from 'src/environments/environment';
import { CustomerReview, OperationType } from '../models/operation.models';

@Injectable({ providedIn: 'root' })
export class CustomerReviewService {
  private readonly apiBaseUrl = environment.apiBaseUrl;

  constructor(private readonly http: HttpClient) {}

  getMyReview(operationType: OperationType, operationId: string) {
    return this.http.get<{ review: CustomerReview | null }>(`${this.apiBaseUrl}/customer-reviews/mine`, {
      params: {
        operationType,
        operationId
      }
    });
  }

  submitReview(payload: {
    operationType: OperationType;
    operationId: string;
    rating: number;
    comment?: string;
  }) {
    return this.http.post<CustomerReview>(`${this.apiBaseUrl}/customer-reviews`, payload);
  }

  listReviews(scope: 'given' | 'received', limit = 50) {
    return this.http.get<{ items: CustomerReview[] }>(`${this.apiBaseUrl}/customer-reviews/list`, {
      params: {
        scope,
        limit: String(limit)
      }
    });
  }
}
