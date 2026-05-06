import { Component, OnDestroy } from '@angular/core';
import { LoadingController } from '@ionic/angular';
import { Subscription, firstValueFrom } from 'rxjs';
import { Router } from '@angular/router';
import { ShipmentRecord } from '../core/models/shipment.models';
import { ShipmentService } from '../core/services/shipment.service';
import { AlertService } from '../core/services/alert.service';
import { AuthService } from '../core/services/auth.service';
import { RealtimeDispatchService } from '../core/services/realtime-dispatch.service';

type Shipment = {
  rawId: string;
  id: string;
  title: string;
  origin: string;
  destination: string;
  status: string;
  statusTone: 'info' | 'success' | 'warning' | 'muted';
  eta: string;
  liveSummary: string;
  carrierName?: string;
  dispatchState: 'searching' | 'assigned' | 'passive';
  price: string;
  progress: number;
  period: 'active' | 'upcoming' | 'past';
  reviewLabel?: string;
  reviewPending?: boolean;
  dropoffCount: number;
  createdLabel: string;
};

@Component({
  selector: 'app-shipments',
  templateUrl: './shipments.page.html',
  styleUrls: ['./shipments.page.scss'],
  standalone: false,
})
export class ShipmentsPage implements OnDestroy {
  filter: 'active' | 'upcoming' | 'past' = 'active';
  isLoading = false;

  shipments: Shipment[] = [];
  private realtimeSubscription?: Subscription;
  private isViewActive = false;
  private lastRealtimeRefreshAt = 0;
  private pendingRealtimeRefresh?: ReturnType<typeof setTimeout>;
  private silentRefreshInFlight = false;
  private redirectedToPoolForShipmentId?: string;

  constructor(
    private readonly router: Router,
    private readonly authService: AuthService,
    private readonly shipmentService: ShipmentService,
    private readonly loadingController: LoadingController,
    private readonly alertService: AlertService,
    private readonly realtimeDispatchService: RealtimeDispatchService
  ) {}

  async ionViewWillEnter(): Promise<void> {
    this.isViewActive = true;
    this.clearSubscriptions();
    await this.authService.loadMe();
    if (this.authService.shouldUseCarrierExperience('courier')) {
      await this.router.navigateByUrl('/tabs/carrier-jobs', { replaceUrl: true });
      return;
    }

    await this.loadShipments();
    this.realtimeSubscription = this.realtimeDispatchService.eventStream.subscribe((event) => {
      if (
        this.isViewActive &&
        this.router.url.startsWith('/tabs/courier-shipments') &&
        event.type === 'operation-update' &&
        event.payload.operationType === 'shipment'
      ) {
        this.scheduleRealtimeRefresh();
      }
    });
  }

  ionViewWillLeave(): void {
    this.isViewActive = false;
    this.clearSubscriptions();
  }

  ionViewDidLeave(): void {
    this.isViewActive = false;
    this.clearSubscriptions();
  }

  ngOnDestroy(): void {
    this.isViewActive = false;
    this.clearSubscriptions();
  }

  get filteredShipments(): Shipment[] {
    return this.shipments.filter((item) => item.period === this.filter);
  }

  getPrimaryActionLabel(item: Shipment): string {
    if (item.period === 'past') {
      return 'Tekrar Cagir';
    }
    if (item.period === 'upcoming') {
      return 'Detay';
    }
    if (item.dispatchState === 'searching') {
      return 'Aramaya Don';
    }
    if (item.dispatchState === 'assigned') {
      return 'Canli Takip';
    }
    return 'Detay';
  }

  getDetailActionLabel(item: Shipment): string {
    return item.status === 'Tamamlandi' ? 'Fatura / Detay' : 'Detay';
  }

  async cancelShipment(item: Shipment): Promise<void> {
    try {
      await firstValueFrom(this.shipmentService.updateShipmentStatus(item.rawId, 'cancelled'));
      this.shipments = this.shipments.filter((entry) => entry.rawId !== item.rawId);
      await this.alertService.success('Gönderi iptal edildi.');
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Gönderi iptal edilemedi.');
    }
  }

  private async loadShipments(silent = false): Promise<void> {
    if (silent) {
      if (this.silentRefreshInFlight || !this.isViewActive || !this.router.url.startsWith('/tabs/courier-shipments')) {
        return;
      }
      this.silentRefreshInFlight = true;
    }

    this.isLoading = true;
    const loading = silent
      ? null
      : await this.loadingController.create({ message: 'Gönderiler yükleniyor...' });
    if (loading) {
      await loading.present();
    }

    try {
      const shipments = await firstValueFrom(this.shipmentService.getShipments());
      this.shipments = shipments.map((item) => this.mapShipment(item));
      await this.redirectToPoolIfDispatchExpired();
    } catch (error: any) {
      if (!silent) {
        this.shipments = [];
        const message = error?.error?.message || 'Gönderiler alinamadi.';
        await this.alertService.error(message);
      }
    } finally {
      this.isLoading = false;
      if (silent) {
        this.silentRefreshInFlight = false;
      }
      if (loading) {
        await loading.dismiss();
      }
    }
  }

  private async redirectToPoolIfDispatchExpired(): Promise<void> {
    if (!this.isViewActive || !this.router.url.startsWith('/tabs/courier-shipments')) {
      return;
    }

    const poolReadyItem = this.shipments.find(
      (item) =>
        item.period === 'active' &&
        item.dispatchState === 'passive' &&
        item.status === 'Havuzda bekliyor'
    );

    if (!poolReadyItem || this.redirectedToPoolForShipmentId === poolReadyItem.rawId) {
      return;
    }

    this.redirectedToPoolForShipmentId = poolReadyItem.rawId;
    await this.router.navigateByUrl('/tabs/carrier-pool');
  }

  private scheduleRealtimeRefresh(): void {
    const now = Date.now();
    const throttleMs = 4000;
    const elapsed = now - this.lastRealtimeRefreshAt;

    if (elapsed >= throttleMs && !this.pendingRealtimeRefresh) {
      this.lastRealtimeRefreshAt = now;
      void this.loadShipments(true);
      return;
    }

    if (this.pendingRealtimeRefresh) {
      return;
    }

    this.pendingRealtimeRefresh = setTimeout(() => {
      this.pendingRealtimeRefresh = undefined;
      this.lastRealtimeRefreshAt = Date.now();
      void this.loadShipments(true);
    }, Math.max(800, throttleMs - elapsed));
  }

  private mapShipment(item: ShipmentRecord): Shipment {
    const isPast = item.status === 'completed' || item.status === 'cancelled';
    const isUpcoming =
      item.status === 'created' &&
      item.serviceType === 'scheduled' &&
      !!item.scheduledAt &&
      new Date(item.scheduledAt).getTime() > Date.now();
    const firstDropoff = item.dropoffs[0]?.addressLine ?? '-';

    const statusMap: Record<ShipmentRecord['status'], string> = {
      created: 'Olusturuldu',
      assigned: 'Atandi',
      pickup_received: 'Teslim alindi',
      at_delivery_point: 'Teslimat noktasinda',
      transferred: 'Devredildi',
      cancelled: 'Iptal edildi',
      completed: 'Tamamlandi'
    };

    const progressMap: Record<ShipmentRecord['status'], number> = {
      created: 15,
      assigned: 30,
      pickup_received: 50,
      at_delivery_point: 75,
      transferred: 85,
      cancelled: 100,
      completed: 100
    };

    const code = `GND-${item._id.slice(-6).toUpperCase()}`;
    const statusLabel =
      item.dispatchStatus === 'searching' && item.status === 'created'
        ? 'Kurye araniyor'
      : item.dispatchStatus === 'unavailable' && item.status === 'created'
          ? 'Havuzda bekliyor'
          : item.dispatchStatus === 'assigned' && item.status === 'created'
            ? `${item.assignedCarrierName || 'Kurye'} bulundu`
            : statusMap[item.status];

    return {
      rawId: item._id,
      id: code,
      title: item.assignedCarrierName || 'Kurye gönderisi',
      origin: item.pickup.addressLine,
      destination: firstDropoff,
      status: statusLabel,
      statusTone:
        item.dispatchStatus === 'unavailable'
          ? 'warning'
          : item.status === 'completed'
            ? 'success'
            : item.status === 'cancelled'
              ? 'muted'
              : 'info',
      eta: item.etaMinutes ? `${item.etaMinutes} dk` : item.scheduledAt ? new Date(item.scheduledAt).toLocaleString('tr-TR') : '-',
      liveSummary:
        item.dispatchStatus === 'unavailable' && item.status === 'created'
          ? 'Kurye aramasi havuzda devam ediyor'
          : item.trackingTargetLabel || (item.assignedCarrierName ? `${item.assignedCarrierName} aktif` : 'Canli takip bekleniyor'),
      carrierName: item.assignedCarrier?.fullName || item.assignedCarrierName,
      dispatchState:
        item.dispatchStatus === 'searching'
          ? 'searching'
          : item.dispatchStatus === 'assigned'
            ? 'assigned'
            : 'passive',
      price: `${item.totalPrice.toFixed(2)} TL`,
      progress: progressMap[item.status],
      period: isPast ? 'past' : isUpcoming ? 'upcoming' : 'active',
      reviewLabel: item.customerReview ? `${item.customerReview.rating.toFixed(1)} / 5` : undefined,
      reviewPending: item.status === 'completed' && !item.customerReview,
      dropoffCount: item.dropoffs.length,
      createdLabel: new Date(item.createdAt).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    };
  }

  private clearSubscriptions(): void {
    if (this.pendingRealtimeRefresh) {
      clearTimeout(this.pendingRealtimeRefresh);
      this.pendingRealtimeRefresh = undefined;
    }
    if (this.realtimeSubscription) {
      this.realtimeSubscription.unsubscribe();
      this.realtimeSubscription = undefined;
    }
  }
}

