import { Component } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CustomerReview } from '../core/models/operation.models';
import { AlertService } from '../core/services/alert.service';
import { CustomerReviewService } from '../core/services/customer-review.service';

@Component({
  selector: 'app-account-reviews',
  templateUrl: './account-reviews.page.html',
  styleUrls: ['./account-reviews.page.scss'],
  standalone: false
})
export class AccountReviewsPage {
  scope: 'given' | 'received' = 'given';
  isLoading = false;
  items: CustomerReview[] = [];

  constructor(
    private readonly route: ActivatedRoute,
    private readonly reviewService: CustomerReviewService,
    private readonly alertService: AlertService
  ) {}

  async ionViewWillEnter(): Promise<void> {
    const tab = (this.route.snapshot.queryParamMap.get('tab') || '').toLowerCase();
    this.scope = tab === 'received' ? 'received' : 'given';
    await this.load();
  }

  async onScopeChange(value: string | number | boolean | null | undefined): Promise<void> {
    this.scope = value === 'received' ? 'received' : 'given';
    await this.load();
  }

  getScopeTitle(): string {
    return this.scope === 'given' ? 'Yaptigim Yorumlar' : 'Aldigim Yorumlar';
  }

  getOperationLabel(item: CustomerReview): string {
    if (item.operationType === 'shipment') return 'Kurye Teslimat';
    if (item.operationType === 'taxi_ride') return 'Taksi Yolculuk';
    if (item.operationType === 'tow_request') return 'Cekici Hizmeti';
    return 'Islem';
  }

  private async load(): Promise<void> {
    this.isLoading = true;
    try {
      const response = await firstValueFrom(this.reviewService.listReviews(this.scope, 100));
      this.items = response.items ?? [];
    } catch (error: any) {
      this.items = [];
      await this.alertService.error(error?.error?.message || 'Yorumlar alinamadi.');
    } finally {
      this.isLoading = false;
    }
  }
}

