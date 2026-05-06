import { Component, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription, firstValueFrom } from 'rxjs';
import {
  CustomerNotificationFeedItem,
  CustomerOperationAlertsService
} from '../core/services/customer-operation-alerts.service';
import { ShipmentRecord } from '../core/models/shipment.models';
import { TaxiRideRecord } from '../core/models/taxi.models';
import { TowRequestRecord } from '../core/models/tow.models';
import { RealtimeDispatchService } from '../core/services/realtime-dispatch.service';
import { ShipmentService } from '../core/services/shipment.service';
import { TaxiService } from '../core/services/taxi.service';
import { TowService } from '../core/services/tow.service';

type CustomerNotificationItem = {
  id: string;
  mode: 'courier' | 'taxi' | 'tow';
  modeLabel: string;
  stateLabel: string;
  stateTone: 'info' | 'success' | 'warning';
  title: string;
  body: string;
  time: string;
  route: string;
  queryParams: Record<string, string>;
};

@Component({
  selector: 'app-customer-notifications',
  templateUrl: './customer-notifications.page.html',
  styleUrls: ['./customer-notifications.page.scss'],
  standalone: false
})
export class CustomerNotificationsPage implements OnDestroy {
  isLoading = false;
  items: CustomerNotificationItem[] = [];
  private realtimeSubscription?: Subscription;
  private feedSubscription?: Subscription;
  private lastRealtimeRefreshAt = 0;
  private pendingRealtimeRefresh?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly shipmentService: ShipmentService,
    private readonly taxiService: TaxiService,
    private readonly towService: TowService,
    private readonly realtimeDispatchService: RealtimeDispatchService,
    private readonly customerOperationAlertsService: CustomerOperationAlertsService,
    private readonly router: Router
  ) {}

  async ionViewWillEnter(): Promise<void> {
    this.clearRealtime();
    await this.loadItems();
    this.feedSubscription = this.customerOperationAlertsService.notificationFeedChanges.subscribe(() => {
      void this.loadItems();
    });
    this.realtimeSubscription = this.realtimeDispatchService.eventStream.subscribe((event) => {
      if (
        this.router.url.startsWith('/tabs/customer-notifications') &&
        event.type === 'operation-update'
      ) {
        this.scheduleRefresh();
      }
    });
  }

  ionViewDidLeave(): void {
    this.clearRealtime();
  }

  ngOnDestroy(): void {
    this.clearRealtime();
  }

  get latestItems(): CustomerNotificationItem[] {
    return this.items.slice(0, 2);
  }

  get recentCount(): number {
    return this.items.length;
  }

  trackById(_index: number, item: CustomerNotificationItem): string {
    return item.id;
  }

  private async loadItems(): Promise<void> {
    this.isLoading = true;
    try {
      const [shipments, rides, tows] = await Promise.all([
        firstValueFrom(this.shipmentService.getShipments()),
        firstValueFrom(this.taxiService.getRides()),
        firstValueFrom(this.towService.getTowRequests())
      ]);

      const liveItems = [
        ...shipments.map((item) => this.mapShipment(item)),
        ...rides.map((item) => this.mapRide(item)),
        ...tows.map((item) => this.mapTow(item))
      ];
      const feedItems = this.customerOperationAlertsService.currentNotificationFeed.map((item) =>
        this.mapFeedItem(item)
      );

      this.items = [...feedItems, ...liveItems]
        .filter((item, index, source) =>
          source.findIndex((candidate) => candidate.id === item.id) === index
        )
        .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
    } catch {
      this.items = [];
    } finally {
      this.isLoading = false;
    }
  }

  private mapFeedItem(item: CustomerNotificationFeedItem): CustomerNotificationItem {
    return {
      id: item.id,
      mode: item.mode,
      modeLabel: item.mode === 'taxi' ? 'Taksi' : item.mode === 'tow' ? 'Cekici' : 'Kurye',
      stateLabel: item.tone === 'success' ? 'Tamamlandi' : item.tone === 'warning' ? 'Beklemede' : 'Guncel',
      stateTone: item.tone,
      title: item.title,
      body: item.body,
      time: item.createdAt,
      route: item.route,
      queryParams: item.queryParams
    };
  }

  private mapShipment(item: ShipmentRecord): CustomerNotificationItem {
    const state = this.getShipmentState(item);
    return {
      id: `shipment:${item._id}`,
      mode: 'courier',
      modeLabel: 'Kurye',
      stateLabel: state.label,
      stateTone: state.tone,
      title: this.getShipmentTitle(item),
      body: this.getShipmentBody(item),
      time: item.updatedAt,
      route: item.dispatchStatus === 'searching' ? '/operation-search' : '/shipment-detail',
      queryParams: item.dispatchStatus === 'searching' ? { type: 'shipment', id: item._id } : { id: item._id }
    };
  }

  private mapRide(item: TaxiRideRecord): CustomerNotificationItem {
    const state = this.getRideState(item);
    return {
      id: `taxi:${item._id}`,
      mode: 'taxi',
      modeLabel: 'Taksi',
      stateLabel: state.label,
      stateTone: state.tone,
      title: this.getRideTitle(item),
      body: this.getRideBody(item),
      time: item.updatedAt,
      route: item.dispatchStatus === 'searching' ? '/operation-search' : '/taxi-ride-detail',
      queryParams: item.dispatchStatus === 'searching' ? { type: 'taxi', id: item._id } : { id: item._id }
    };
  }

  private mapTow(item: TowRequestRecord): CustomerNotificationItem {
    const state = this.getTowState(item);
    return {
      id: `tow:${item._id}`,
      mode: 'tow',
      modeLabel: 'Cekici',
      stateLabel: state.label,
      stateTone: state.tone,
      title: this.getTowTitle(item),
      body: this.getTowBody(item),
      time: item.updatedAt,
      route: item.dispatchStatus === 'searching' ? '/operation-search' : '/tow-request-detail',
      queryParams: item.dispatchStatus === 'searching' ? { type: 'tow', id: item._id } : { id: item._id }
    };
  }

  private getShipmentTitle(item: ShipmentRecord): string {
    if (item.dispatchStatus === 'assigned' && item.status === 'created') {
      return 'Kurye atandi';
    }
    if (item.status === 'pickup_received') {
      return 'Kurye paketi teslim aldi';
    }
    if (item.status === 'at_delivery_point') {
      return 'Kurye teslimat noktasina geldi';
    }
    if (item.status === 'completed') {
      return 'Gönderi teslim edildi';
    }
    if (item.dispatchStatus === 'unavailable') {
      return 'Kurye havuzda araniyor';
    }
    return 'Kurye gönderiniz guncellendi';
  }

  private getShipmentBody(item: ShipmentRecord): string {
    if (item.status === 'completed') {
      return item.dropoffs[0]?.addressLine ?? item.pickup.addressLine;
    }
    return item.trackingTargetLabel || item.assignedCarrierName || item.pickup.addressLine;
  }

  private getShipmentState(item: ShipmentRecord): { label: string; tone: 'info' | 'success' | 'warning' } {
    if (item.status === 'completed') return { label: 'Tamamlandi', tone: 'success' };
    if (item.dispatchStatus === 'assigned') return { label: 'Atandi', tone: 'info' };
    if (item.dispatchStatus === 'unavailable') return { label: 'Havuzda', tone: 'warning' };
    return { label: 'Guncel', tone: 'info' };
  }

  private getRideTitle(item: TaxiRideRecord): string {
    if (item.dispatchStatus === 'assigned' && item.status === 'created') return 'Taksi atandi';
    if (item.status === 'arrived') return 'Surucu alis noktasina geldi';
    if (item.status === 'ongoing') return 'Yolculuk basladi';
    if (item.status === 'completed') return 'Yolculuk tamamlandi';
    if (item.dispatchStatus === 'unavailable') return 'Taksi aramasi suruyor';
    return 'Taksi talebiniz guncellendi';
  }

  private getRideBody(item: TaxiRideRecord): string {
    return item.trackingTargetLabel || item.assignedCarrierName || item.pickup.addressLine;
  }

  private getRideState(item: TaxiRideRecord): { label: string; tone: 'info' | 'success' | 'warning' } {
    if (item.status === 'completed') return { label: 'Tamamlandi', tone: 'success' };
    if (item.dispatchStatus === 'assigned') return { label: 'Atandi', tone: 'info' };
    if (item.dispatchStatus === 'unavailable') return { label: 'Araniyor', tone: 'warning' };
    return { label: 'Guncel', tone: 'info' };
  }

  private getTowTitle(item: TowRequestRecord): string {
    if (item.dispatchStatus === 'assigned' && item.status === 'created') return 'Cekici atandi';
    if (item.status === 'on_way') return 'Ekip yolda';
    if (item.status === 'loading') return 'Araç yükleniyor';
    if (item.status === 'completed') return 'Yol yardim tamamlandi';
    if (item.dispatchStatus === 'unavailable') return 'Cekici aramasi suruyor';
    return 'Yol yardim talebiniz guncellendi';
  }

  private getTowBody(item: TowRequestRecord): string {
    return item.trackingTargetLabel || item.assignedCarrierName || item.pickup.addressLine;
  }

  private getTowState(item: TowRequestRecord): { label: string; tone: 'info' | 'success' | 'warning' } {
    if (item.status === 'completed') return { label: 'Tamamlandi', tone: 'success' };
    if (item.dispatchStatus === 'assigned') return { label: 'Atandi', tone: 'info' };
    if (item.dispatchStatus === 'unavailable') return { label: 'Araniyor', tone: 'warning' };
    return { label: 'Guncel', tone: 'info' };
  }

  private scheduleRefresh(): void {
    const now = Date.now();
    const throttleMs = 4000;
    const elapsed = now - this.lastRealtimeRefreshAt;

    if (elapsed >= throttleMs && !this.pendingRealtimeRefresh) {
      this.lastRealtimeRefreshAt = now;
      void this.loadItems();
      return;
    }

    if (this.pendingRealtimeRefresh) {
      return;
    }

    this.pendingRealtimeRefresh = setTimeout(() => {
      this.pendingRealtimeRefresh = undefined;
      this.lastRealtimeRefreshAt = Date.now();
      void this.loadItems();
    }, Math.max(800, throttleMs - elapsed));
  }

  private clearRealtime(): void {
    if (this.pendingRealtimeRefresh) {
      clearTimeout(this.pendingRealtimeRefresh);
      this.pendingRealtimeRefresh = undefined;
    }
    this.realtimeSubscription?.unsubscribe();
    this.realtimeSubscription = undefined;
    this.feedSubscription?.unsubscribe();
    this.feedSubscription = undefined;
  }
}

