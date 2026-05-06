import { Component, OnDestroy } from '@angular/core';
import { LoadingController } from '@ionic/angular';
import { Subscription, firstValueFrom } from 'rxjs';
import { AlertService } from '../core/services/alert.service';
import { TaxiRideRecord } from '../core/models/taxi.models';
import { TaxiService } from '../core/services/taxi.service';
import { RealtimeDispatchService } from '../core/services/realtime-dispatch.service';

type RideItem = {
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
  amount: string;
  status: string;
  period: 'future' | 'past';
  reviewLabel?: string;
  reviewPending?: boolean;
};

@Component({
  selector: 'app-taxi-rides',
  templateUrl: './taxi-rides.page.html',
  styleUrls: ['./taxi-rides.page.scss'],
  standalone: false,
})
export class TaxiRidesPage implements OnDestroy {
  filter: 'future' | 'past' = 'future';
  rides: RideItem[] = [];
  private realtimeSubscription?: Subscription;

  constructor(
    private readonly taxiService: TaxiService,
    private readonly loadingController: LoadingController,
    private readonly alertService: AlertService,
    private readonly realtimeDispatchService: RealtimeDispatchService
  ) {}

  async ionViewWillEnter(): Promise<void> {
    await this.loadRides();
    this.realtimeSubscription = this.realtimeDispatchService.eventStream.subscribe((event) => {
      if (event.type === 'operation-update' && event.payload.operationType === 'taxi_ride') {
        void this.loadRides(true);
      }
    });
  }

  ionViewDidLeave(): void {
    this.clearSubscriptions();
  }

  ngOnDestroy(): void {
    this.clearSubscriptions();
  }

  get filteredRides(): RideItem[] {
    return this.rides.filter((item) => item.period === this.filter);
  }

  getPrimaryActionLabel(item: RideItem): string {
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

  getDetailActionLabel(item: RideItem): string {
    return item.status === 'Tamamlandi' ? 'Fatura / Detay' : 'Detay';
  }

  async cancelRide(item: RideItem): Promise<void> {
    try {
      await firstValueFrom(this.taxiService.updateRideStatus(item.rawId, 'cancelled'));
      this.rides = this.rides.filter((entry) => entry.rawId !== item.rawId);
      await this.alertService.success('Yolculuk iptal edildi.');
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Yolculuk iptal edilemedi.');
    }
  }

  private async loadRides(silent = false): Promise<void> {
    const loading = silent
      ? null
      : await this.loadingController.create({ message: 'Yolculuklar yükleniyor...' });
    if (loading) {
      await loading.present();
    }
    try {
      const rides = await firstValueFrom(this.taxiService.getRides());
      this.rides = rides
        .filter((item) => !(item.dispatchStatus === 'unavailable' && item.status === 'created'))
        .map((item) => this.mapRide(item));
    } catch (error: any) {
      this.rides = [];
      const message = error?.error?.message || 'Yolculuklar alinamadi.';
      await this.alertService.error(message);
    } finally {
      if (loading) {
        await loading.dismiss();
      }
    }
  }

  private mapRide(item: TaxiRideRecord): RideItem {
    const statusMap: Record<TaxiRideRecord['status'], string> = {
      created: 'Olusturuldu',
      accepted: 'Surucu atandi',
      arrived: 'Surucu geldi',
      ongoing: 'Yolculuk basladi',
      completed: 'Tamamlandi',
      cancelled: 'Iptal edildi'
    };
    const isPast = item.status === 'completed' || item.status === 'cancelled';
    const statusLabel =
      item.dispatchStatus === 'searching' && item.status === 'created'
        ? 'Taksi araniyor'
        : item.dispatchStatus === 'unavailable' && item.status === 'created'
          ? 'Uygun taksi bulunamadi'
          : item.dispatchStatus === 'assigned' && item.status === 'created'
            ? `${item.assignedCarrierName || 'Taksi'} kabul etti`
            : statusMap[item.status];
    return {
      rawId: item._id,
      id: `TRP-${item._id.slice(-6).toUpperCase()}`,
      title: item.assignedCarrierName || 'Taksi yolculugu',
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
      amount: `${item.estimatedFare.toFixed(2)} TL`,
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

