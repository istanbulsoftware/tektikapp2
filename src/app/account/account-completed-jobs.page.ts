import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AppMode } from '../core/models/app-mode.models';
import { AlertService } from '../core/services/alert.service';
import { CarrierJobItem, DispatchService } from '../core/services/dispatch.service';
import { ModeService } from '../core/services/mode.service';

@Component({
  selector: 'app-account-completed-jobs',
  templateUrl: './account-completed-jobs.page.html',
  styleUrls: ['./account-completed-jobs.page.scss'],
  standalone: false
})
export class AccountCompletedJobsPage {
  currentMode: AppMode = 'courier';
  isLoading = false;
  items: CarrierJobItem[] = [];

  constructor(
    private readonly dispatchService: DispatchService,
    private readonly modeService: ModeService,
    private readonly alertService: AlertService,
    private readonly router: Router
  ) {}

  async ionViewWillEnter(): Promise<void> {
    this.currentMode = this.modeService.currentMode;
    await this.load();
  }

  async openDetail(item: CarrierJobItem): Promise<void> {
    if (item.operationType === 'shipment') {
      await this.router.navigate(['/shipment-detail'], { queryParams: { id: item.id } });
      return;
    }
    if (item.operationType === 'taxi_ride') {
      await this.router.navigate(['/taxi-ride-detail'], { queryParams: { id: item.id } });
      return;
    }
    if (item.operationType === 'tow_request') {
      await this.router.navigate(['/tow-request-detail'], { queryParams: { id: item.id } });
      return;
    }
  }

  private async load(): Promise<void> {
    this.isLoading = true;
    try {
      const response = await firstValueFrom(this.dispatchService.getCarrierJobs(this.currentMode, 'completed'));
      this.items = response.items ?? [];
    } catch {
      this.items = [];
      await this.alertService.error('Tamamlanan gorevler alinamadi.');
    } finally {
      this.isLoading = false;
    }
  }
}

