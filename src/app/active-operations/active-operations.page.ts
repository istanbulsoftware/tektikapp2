import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { LoadingController } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { ActiveOperationItem } from '../core/models/operation.models';
import { ActiveOperationsService } from '../core/services/active-operations.service';
import { AlertService } from '../core/services/alert.service';
import { ShipmentService } from '../core/services/shipment.service';
import { TaxiService } from '../core/services/taxi.service';
import { TowService } from '../core/services/tow.service';

@Component({
  selector: 'app-active-operations',
  templateUrl: './active-operations.page.html',
  styleUrls: ['./active-operations.page.scss'],
  standalone: false,
})
export class ActiveOperationsPage {
  items: ActiveOperationItem[] = [];
  isLoading = false;

  constructor(
    private readonly activeOperationsService: ActiveOperationsService,
    private readonly shipmentService: ShipmentService,
    private readonly taxiService: TaxiService,
    private readonly towService: TowService,
    private readonly loadingController: LoadingController,
    private readonly alertService: AlertService,
    private readonly router: Router
  ) {}

  async ionViewWillEnter(): Promise<void> {
    this.isLoading = true;
    this.items = await this.activeOperationsService.getActiveOperations();
    this.isLoading = false;

    if (this.items.length === 1) {
      await this.router.navigateByUrl(this.items[0].route, { replaceUrl: true });
    }
  }

  openItem(item: ActiveOperationItem): void {
    void this.router.navigateByUrl(item.route);
  }

  goModeSelect(): void {
    void this.router.navigateByUrl('/mode-select');
  }

  getPrimaryActionLabel(item: ActiveOperationItem): string {
    return item.dispatchState === 'searching' ? 'Aramaya Don' : 'Canli Takibe Git';
  }

  async cancelItem(item: ActiveOperationItem, event: Event): Promise<void> {
    event.preventDefault();
    event.stopPropagation();

    const loading = await this.loadingController.create({ message: 'Iptal ediliyor...' });
    await loading.present();

    try {
      if (item.operationType === 'shipment') {
        await firstValueFrom(this.shipmentService.updateShipmentStatus(item.operationId, 'cancelled'));
      } else if (item.operationType === 'taxi_ride') {
        await firstValueFrom(this.taxiService.updateRideStatus(item.operationId, 'cancelled'));
      } else {
        await firstValueFrom(this.towService.updateTowRequestStatus(item.operationId, 'cancelled'));
      }

      this.items = this.items.filter((entry) => entry.operationId !== item.operationId);
      await this.alertService.success('Aktif işlem iptal edildi.');

      if (!this.items.length) {
        await this.router.navigateByUrl('/mode-select', { replaceUrl: true });
      }
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'İşlem iptal edilemedi.');
    } finally {
      await loading.dismiss();
    }
  }
}

