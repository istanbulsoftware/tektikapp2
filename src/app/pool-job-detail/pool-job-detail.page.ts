import { Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AlertService } from '../core/services/alert.service';
import { DispatchService, PoolJobDetailItem } from '../core/services/dispatch.service';

@Component({
  selector: 'app-pool-job-detail',
  templateUrl: './pool-job-detail.page.html',
  styleUrls: ['./pool-job-detail.page.scss'],
  standalone: false
})
export class PoolJobDetailPage {
  item: PoolJobDetailItem | null = null;
  isLoading = false;
  isSubmitting = false;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly dispatchService: DispatchService,
    private readonly alertService: AlertService
  ) {}

  async ionViewWillEnter(): Promise<void> {
    const id = this.route.snapshot.queryParamMap.get('id');
    if (!id) {
      await this.router.navigateByUrl('/tabs/carrier-pool');
      return;
    }
    await this.loadItem(id);
  }

  get packageTypeLabel(): string {
    if (!this.item) return '-';
    if (this.item.packageType === 'diger' && this.item.customPackageLabel) {
      return this.item.customPackageLabel;
    }
    const labels: Record<PoolJobDetailItem['packageType'], string> = {
      yemek: 'Yemek',
      hediye: 'Hediye',
      cicek: 'Cicek',
      evrak: 'Evrak',
      diger: 'Diger'
    };
    return labels[this.item.packageType];
  }

  get serviceTypeLabel(): string {
    if (!this.item) {
      return '-';
    }
    const labels: Record<PoolJobDetailItem['serviceType'], string> = {
      fast: 'Hızlı gönderi',
      'same-day': 'Gun içinde',
      scheduled: 'Ileri tarihli'
    };
    return labels[this.item.serviceType];
  }

  get vehicleTypeLabel(): string {
    if (!this.item) {
      return '-';
    }
    return this.item.vehicleType === 'araba' ? 'Araba' : 'Motor';
  }

  get weightTierLabel(): string {
    if (!this.item) {
      return '-';
    }
    if (!this.item.weightTier) {
      return '-';
    }
    return `${this.item.weightTier} kg`;
  }

  get createdAgoLabel(): string {
    const value = this.item?.createdAt;
    if (!value) {
      return '-';
    }
    const createdAt = new Date(value).getTime();
    if (Number.isNaN(createdAt)) {
      return '-';
    }
    const diffMs = Math.max(0, Date.now() - createdAt);
    const diffMinutes = Math.floor(diffMs / 60000);
    if (diffMinutes < 1) {
      return 'Az once';
    }
    if (diffMinutes < 60) {
      return `${diffMinutes} dk once`;
    }
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) {
      return `${diffHours} sa once`;
    }
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays} gun once`;
  }

  get maskedCustomerName(): string {
    const fullName = this.item?.customer?.fullName?.trim();
    if (!fullName) {
      return 'Musteri';
    }

    const parts = fullName.split(/\s+/).filter(Boolean);
    if (parts.length === 1) {
      return this.maskWord(parts[0]);
    }

    const firstName = parts.slice(0, -1).join(' ');
    const lastName = parts[parts.length - 1];
    return `${firstName} ${this.maskWord(lastName)}`;
  }

  async accept(): Promise<void> {
    if (!this.item || this.isSubmitting) {
      return;
    }
    this.isSubmitting = true;
    try {
      await firstValueFrom(this.dispatchService.respondPoolJob(this.item.id, 'accept'));
      await this.alertService.success('Görev ustlenildi.');
      await this.router.navigateByUrl('/tabs/carrier-jobs');
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Görev kabul edilemedi.');
    } finally {
      this.isSubmitting = false;
    }
  }

  async reject(): Promise<void> {
    if (!this.item || this.isSubmitting) {
      return;
    }
    this.isSubmitting = true;
    try {
      await firstValueFrom(this.dispatchService.respondPoolJob(this.item.id, 'reject'));
      await this.alertService.success('Görev size bir daha gosterilmeyecek.');
      await this.router.navigateByUrl('/tabs/carrier-pool');
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Görev reddedilemedi.');
    } finally {
      this.isSubmitting = false;
    }
  }

  callCustomer(): void {
    const phone = this.item?.customer?.phone;
    if (!phone) {
      return;
    }
    window.location.href = `tel:${phone}`;
  }

  private async loadItem(id: string): Promise<void> {
    this.isLoading = true;
    try {
      const response = await firstValueFrom(this.dispatchService.getPoolJobDetail(id));
      this.item = response.item;
    } catch (error: any) {
      this.item = null;
      await this.alertService.error(error?.error?.message || 'Havuz gönderisi yüklenemedi.');
      await this.router.navigateByUrl('/tabs/carrier-pool');
    } finally {
      this.isLoading = false;
    }
  }

  private maskWord(value: string): string {
    if (!value) {
      return '';
    }
    const firstChar = value.charAt(0);
    const hiddenPart = '*'.repeat(Math.max(1, value.length - 1));
    return `${firstChar}${hiddenPart}`;
  }
}

