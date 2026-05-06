import { Component, OnDestroy } from '@angular/core';
import { LoadingController } from '@ionic/angular';
import { Subscription, firstValueFrom } from 'rxjs';
import { AlertService } from '../core/services/alert.service';
import { TowRequestRecord } from '../core/models/tow.models';
import { TowService } from '../core/services/tow.service';
import { RealtimeDispatchService } from '../core/services/realtime-dispatch.service';

type TowItem = {
  rawId: string;
  id: string;
  title: string;
  origin: string;
  destination: string;
  date: string;
  eta: string;
  liveSummary: string;
  carrierName?: string;
  dispatchState: 'searching' | 'assigned' | 'passive';
  price: string;
  status: string;
  period: 'future' | 'past';
  reviewLabel?: string;
  reviewPending?: boolean;
};

@Component({
  selector: 'app-tow-requests',
  templateUrl: './tow-requests.page.html',
  styleUrls: ['./tow-requests.page.scss'],
  standalone: false,
})
export class TowRequestsPage implements OnDestroy {
  filter: 'future' | 'past' = 'future';
  requests: TowItem[] = [];
  private realtimeSubscription?: Subscription;

  constructor(
    private readonly towService: TowService,
    private readonly loadingController: LoadingController,
    private readonly alertService: AlertService,
    private readonly realtimeDispatchService: RealtimeDispatchService
  ) {}

  async ionViewWillEnter(): Promise<void> {
    await this.loadRequests();
    this.realtimeSubscription = this.realtimeDispatchService.eventStream.subscribe((event) => {
      if (event.type === 'operation-update' && event.payload.operationType === 'tow_request') {
        void this.loadRequests(true);
      }
    });
  }

  ionViewDidLeave(): void {
    this.clearSubscriptions();
  }

  ngOnDestroy(): void {
    this.clearSubscriptions();
  }

  get filteredRequests(): TowItem[] {
    return this.requests.filter((item) => item.period === this.filter);
  }

  getPrimaryActionLabel(item: TowItem): string {
    if (item.period === 'past') {
      return 'Tekrar Cagir';
    }
    if (item.dispatchState === 'searching') {
      return 'Aramaya Don';
    }
    if (item.dispatchState === 'assigned') {
      return 'Canli Takip';
    }
    return 'Detay';
  }

  getDetailActionLabel(item: TowItem): string {
    return item.status === 'Tamamlandi' ? 'Fatura / Detay' : 'Detay';
  }

  async cancelRequest(item: TowItem): Promise<void> {
    try {
      await firstValueFrom(this.towService.updateTowRequestStatus(item.rawId, 'cancelled'));
      this.requests = this.requests.filter((entry) => entry.rawId !== item.rawId);
      await this.alertService.success('Talep iptal edildi.');
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Talep iptal edilemedi.');
    }
  }

  private async loadRequests(silent = false): Promise<void> {
    const loading = silent
      ? null
      : await this.loadingController.create({ message: 'Yol Yardim talepleri yükleniyor...' });

    if (loading) {
      await loading.present();
    }

    try {
      const records = await firstValueFrom(this.towService.getTowRequests());
      this.requests = records
        .filter((item) => !(item.dispatchStatus === 'unavailable' && item.status === 'created'))
        .map((item) => this.mapItem(item));
    } catch (error: any) {
      this.requests = [];
      const message = error?.error?.message || 'Yol Yardim talepleri alinamadi.';
      await this.alertService.error(message);
    } finally {
      if (loading) {
        await loading.dismiss();
      }
    }
  }

  private mapItem(item: TowRequestRecord): TowItem {
    const statusMap: Record<TowRequestRecord['status'], string> = {
      created: 'Talep acildi',
      accepted: 'Ekip atandi',
      on_way: 'Ekip geliyor',
      loading: 'Araç yükleniyor',
      towed: 'Cekim işlemi yapildi',
      completed: 'Tamamlandi',
      cancelled: 'Iptal edildi'
    };

    const isPast = item.status === 'completed' || item.status === 'cancelled';
    const statusLabel =
      item.dispatchStatus === 'searching' && item.status === 'created'
        ? 'Ekip araniyor'
        : item.dispatchStatus === 'unavailable' && item.status === 'created'
          ? 'Uygun ekip bulunamadi'
          : item.dispatchStatus === 'assigned' && item.status === 'created'
            ? `${item.assignedCarrierName || 'Yol yardim ekibi'} kabul etti`
            : statusMap[item.status];

    return {
      rawId: item._id,
      id: `TOW-${item._id.slice(-6).toUpperCase()}`,
      title: item.assignedCarrierName || 'Yol yardim talebi',
      origin: item.pickup.addressLine,
      destination: item.destination.addressLine,
      date: new Date(item.createdAt).toLocaleString('tr-TR'),
      eta: item.etaMinutes ? `${item.etaMinutes} dk` : '-',
      liveSummary: item.trackingTargetLabel || (item.assignedCarrierName ? `${item.assignedCarrierName} aktif` : 'Canli takip bekleniyor'),
      carrierName: item.assignedCarrier?.fullName || item.assignedCarrierName,
      dispatchState:
        item.dispatchStatus === 'searching'
          ? 'searching'
          : item.dispatchStatus === 'assigned'
            ? 'assigned'
            : 'passive',
      price: `${item.estimatedPrice.toFixed(2)} TL`,
      status: statusLabel,
      period: isPast ? 'past' : 'future',
      reviewLabel: item.customerReview ? `${item.customerReview.rating.toFixed(1)} / 5` : undefined,
      reviewPending: item.status === 'completed' && !item.customerReview
    };
  }

  private clearSubscriptions(): void {
    if (this.realtimeSubscription) {
      this.realtimeSubscription.unsubscribe();
      this.realtimeSubscription = undefined;
    }
  }
}

