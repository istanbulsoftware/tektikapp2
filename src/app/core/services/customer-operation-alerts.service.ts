import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor, PluginListenerHandle } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { ToastController } from '@ionic/angular';
import { Subscription } from 'rxjs';
import { Router } from '@angular/router';
import { RealtimeDispatchService } from './realtime-dispatch.service';
import { NotificationDeeplinkService } from './notification-deeplink.service';

type OperationType = 'shipment' | 'taxi_ride' | 'tow_request';

type OperationSnapshot = {
  status: string;
  dispatchStatus?: 'searching' | 'unavailable' | 'assigned';
  etaMinutes?: number;
  assignedCarrierName?: string | null;
};

type OperationDetails = {
  operationType: OperationType;
  operationId: string;
  status: string;
  dispatchStatus?: 'searching' | 'unavailable' | 'assigned';
  etaMinutes?: number;
  assignedCarrierName?: string | null;
};

export type CustomerNotificationFeedItem = {
  id: string;
  operationType: OperationType;
  operationId: string;
  mode: 'courier' | 'taxi' | 'tow';
  title: string;
  body: string;
  createdAt: string;
  route: string;
  queryParams: Record<string, string>;
  tone: 'info' | 'success' | 'warning';
};

@Injectable({ providedIn: 'root' })
export class CustomerOperationAlertsService {
  private static readonly storageKey = 'customer_operation_notifications_v1';
  private initialized = false;
  private appIsActive = true;
  private realtimeSubscription?: Subscription;
  private appStateListener?: PluginListenerHandle;
  private localNotificationActionListener?: PluginListenerHandle;
  private readonly snapshots = new Map<string, OperationSnapshot>();
  private readonly inflightKeys = new Set<string>();
  private readonly notificationFeed$ = new BehaviorSubject<CustomerNotificationFeedItem[]>([]);
  private localNotificationPermissionGranted = false;

  constructor(
    private readonly realtimeDispatchService: RealtimeDispatchService,
    private readonly toastController: ToastController,
    private readonly notificationDeeplinkService: NotificationDeeplinkService,
    private readonly router: Router
  ) {}

  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    this.initialized = true;
    this.loadNotificationFeed();
    await this.prepareLocalNotifications();

    this.appStateListener = await CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      this.appIsActive = isActive;
    });

    this.realtimeSubscription = this.realtimeDispatchService.eventStream.subscribe((event) => {
      if (event.type !== 'operation-update') {
        return;
      }
      void this.handleOperationUpdate({
        operationType: event.payload.operationType,
        operationId: event.payload.operationId,
        status: event.payload.status,
        dispatchStatus: event.payload.dispatchStatus,
        assignedCarrierName: event.payload.assignedCarrierName ?? null
      }).catch(() => undefined);
    });
  }

  stop(): void {
    this.realtimeSubscription?.unsubscribe();
    this.realtimeSubscription = undefined;
    void this.appStateListener?.remove();
    this.appStateListener = undefined;
    void this.localNotificationActionListener?.remove();
    this.localNotificationActionListener = undefined;
    this.snapshots.clear();
    this.inflightKeys.clear();
    this.initialized = false;
  }

  get notificationFeedChanges() {
    return this.notificationFeed$.asObservable();
  }

  get currentNotificationFeed(): CustomerNotificationFeedItem[] {
    return this.notificationFeed$.value;
  }

  private async prepareLocalNotifications(): Promise<void> {
    if (!this.isNativeMobile()) {
      return;
    }

    try {
      const permission = await LocalNotifications.checkPermissions();
      const response =
        permission.display === 'granted' ? permission : await LocalNotifications.requestPermissions();
      this.localNotificationPermissionGranted = response.display === 'granted';
    } catch {
      this.localNotificationPermissionGranted = false;
    }

    if (!this.localNotificationActionListener) {
      this.localNotificationActionListener = await LocalNotifications.addListener(
        'localNotificationActionPerformed',
        (event) => {
        void this.notificationDeeplinkService.handlePayload(event.notification.extra as Record<string, unknown>);
        }
      );
    }
  }

  private async handleOperationUpdate(details: OperationDetails): Promise<void> {
    const snapshotKey = `${details.operationType}:${details.operationId}`;
    if (this.inflightKeys.has(snapshotKey)) {
      return;
    }

    this.inflightKeys.add(snapshotKey);
    try {
      if (this.shouldSuppressInAppToast()) {
        this.snapshots.set(snapshotKey, {
          status: details.status,
          dispatchStatus: details.dispatchStatus,
          etaMinutes: details.etaMinutes,
          assignedCarrierName: details.assignedCarrierName ?? null
        });
        return;
      }

      const previous = this.snapshots.get(snapshotKey);
      const nextSnapshot: OperationSnapshot = {
        status: details.status,
        dispatchStatus: details.dispatchStatus,
        etaMinutes: details.etaMinutes,
        assignedCarrierName: details.assignedCarrierName ?? null
      };

      const message = this.buildNotificationMessage(details, previous);
      this.snapshots.set(snapshotKey, nextSnapshot);

      if (!message) {
        return;
      }

      this.pushNotificationFeed(this.createFeedItem(details, message.title, message.body));
      await this.notify(message.title, message.body, snapshotKey);
    } finally {
      this.inflightKeys.delete(snapshotKey);
    }
  }

  private buildNotificationMessage(
    details: OperationDetails,
    previous?: OperationSnapshot
  ): { title: string; body: string } | null {
    const title = this.getOperationTitle(details.operationType);
    const carrierLabel = details.assignedCarrierName || this.getCarrierLabel(details.operationType);

    if (details.dispatchStatus === 'unavailable' && previous?.dispatchStatus !== 'unavailable') {
      return {
        title,
        body: `Uygun ${this.getCarrierLabel(details.operationType).toLowerCase()} bulunamadi. Isterseniz biraz sonra tekrar deneyin.`
      };
    }

    if (details.dispatchStatus === 'assigned' && previous?.dispatchStatus !== 'assigned') {
      return {
        title,
        body: `${carrierLabel} talebinizi kabul etti. Canli takip basladi.`
      };
    }

    if (previous && details.status !== previous.status) {
      const statusMessage = this.mapStatusMessage(details.operationType, details.status, carrierLabel);
      if (statusMessage) {
        return {
          title,
          body: statusMessage
        };
      }
    }

    if (
      typeof details.etaMinutes === 'number' &&
      (previous?.etaMinutes === undefined || previous.etaMinutes === null)
    ) {
      return null;
    }

    if (
      typeof details.etaMinutes === 'number' &&
      typeof previous?.etaMinutes === 'number' &&
      details.etaMinutes <= 3 &&
      previous.etaMinutes > 3
    ) {
      return {
        title,
        body: `${carrierLabel} size yaklasti. Tahmini varis süresi ${details.etaMinutes} dakika.`
      };
    }

    if (
      typeof details.etaMinutes === 'number' &&
      typeof previous?.etaMinutes === 'number' &&
      Math.abs(details.etaMinutes - previous.etaMinutes) >= 5
    ) {
      return {
        title,
        body: `Tahmini varis süresi guncellendi. Yeni ETA: ${details.etaMinutes} dakika.`
      };
    }

    return null;
  }

  private mapStatusMessage(operationType: OperationType, status: string, carrierLabel: string): string | null {
    if (operationType === 'shipment') {
      if (status === 'pickup_received') {
        return `${carrierLabel} paketi teslim aldi.`;
      }
      if (status === 'at_delivery_point') {
        return `${carrierLabel} teslimat noktasina ulasti.`;
      }
      if (status === 'transferred') {
        return `${carrierLabel} teslimat için yola cikti.`;
      }
      if (status === 'completed') {
        return 'Gönderiniz basariyla tamamlandi.';
      }
    }

    if (operationType === 'taxi_ride') {
      if (status === 'arrived') {
        return `${carrierLabel} alis noktasina geldi.`;
      }
      if (status === 'ongoing') {
        return 'Yolculugunuz basladi.';
      }
      if (status === 'completed') {
        return 'Yolculugunuz tamamlandi.';
      }
    }

    if (operationType === 'tow_request') {
      if (status === 'on_way') {
        return `${carrierLabel} araç konumuna dogru ilerliyor.`;
      }
      if (status === 'loading') {
        return 'Araçiniz cekiciye yükleniyor.';
      }
      if (status === 'towed') {
        return 'Araçiniz hedef noktaya tasiniyor.';
      }
      if (status === 'completed') {
        return 'Yol yardim talebiniz tamamlandi.';
      }
    }

    return null;
  }

  private getOperationTitle(operationType: OperationType): string {
    if (operationType === 'shipment') {
      return 'Gönderi Takibi';
    }
    if (operationType === 'taxi_ride') {
      return 'Taksi Takibi';
    }
    return 'Yol Yardim Takibi';
  }

  private getCarrierLabel(operationType: OperationType): string {
    if (operationType === 'shipment') {
      return 'Kurye';
    }
    if (operationType === 'taxi_ride') {
      return 'Taksi';
    }
    return 'Ekip';
  }

  private createFeedItem(
    details: OperationDetails,
    title: string,
    body: string
  ): CustomerNotificationFeedItem {
    const mode =
      details.operationType === 'taxi_ride'
        ? 'taxi'
        : details.operationType === 'tow_request'
          ? 'tow'
          : 'courier';

    const isSearching = details.dispatchStatus === 'searching';
    return {
      id: `${details.operationType}:${details.operationId}:${Date.now()}`,
      operationType: details.operationType,
      operationId: details.operationId,
      mode,
      title,
      body,
      createdAt: new Date().toISOString(),
      route:
        details.operationType === 'shipment'
          ? (isSearching ? '/operation-search' : '/shipment-detail')
          : details.operationType === 'taxi_ride'
            ? (isSearching ? '/operation-search' : '/taxi-ride-detail')
            : (isSearching ? '/operation-search' : '/tow-request-detail'),
      queryParams:
        details.operationType === 'shipment'
          ? (isSearching ? { type: 'shipment', id: details.operationId } : { id: details.operationId })
          : details.operationType === 'taxi_ride'
            ? (isSearching ? { type: 'taxi', id: details.operationId } : { id: details.operationId })
            : (isSearching ? { type: 'tow', id: details.operationId } : { id: details.operationId }),
      tone: this.mapTone(details)
    };
  }

  private mapTone(details: OperationDetails): 'info' | 'success' | 'warning' {
    if (details.dispatchStatus === 'unavailable') {
      return 'warning';
    }
    if (details.status === 'completed') {
      return 'success';
    }
    return 'info';
  }

  private pushNotificationFeed(item: CustomerNotificationFeedItem): void {
    const next = [item, ...this.notificationFeed$.value]
      .filter((entry, index, source) =>
        source.findIndex((candidate) => candidate.id === entry.id) === index
      )
      .slice(0, 60);
    this.notificationFeed$.next(next);
    this.persistNotificationFeed(next);
  }

  private loadNotificationFeed(): void {
    try {
      const raw = localStorage.getItem(CustomerOperationAlertsService.storageKey);
      if (!raw) {
        this.notificationFeed$.next([]);
        return;
      }
      const parsed = JSON.parse(raw) as CustomerNotificationFeedItem[];
      this.notificationFeed$.next(Array.isArray(parsed) ? parsed.slice(0, 60) : []);
    } catch {
      this.notificationFeed$.next([]);
    }
  }

  private persistNotificationFeed(items: CustomerNotificationFeedItem[]): void {
    try {
      localStorage.setItem(CustomerOperationAlertsService.storageKey, JSON.stringify(items));
    } catch {
      // ignore storage write failures
    }
  }

  private async notify(title: string, body: string, operationKey: string): Promise<void> {
    if (this.appIsActive) {
      if (this.shouldSuppressInAppToast()) {
        return;
      }
      const toast = await this.toastController.create({
        header: title,
        message: body,
        duration: 3500,
        position: 'top',
        color: 'dark',
        buttons: [{ text: 'Tamam', role: 'cancel' }]
      });
      await toast.present();
      return;
    }

    if (!this.localNotificationPermissionGranted || !this.isNativeMobile()) {
      return;
    }

    const notificationId = this.hashString(`${operationKey}:${Date.now()}`);
    const [operationType, operationId] = operationKey.split(':');
    const snapshot = this.snapshots.get(operationKey);
    await LocalNotifications.schedule({
      notifications: [
        {
          id: notificationId,
          title,
          body,
          schedule: { at: new Date(Date.now() + 200) },
          extra: {
            operationType,
            operationId,
            dispatchStatus: snapshot?.dispatchStatus ?? '',
            status: snapshot?.status ?? '',
            mode:
              operationType === 'taxi_ride'
                ? 'taxi'
                : operationType === 'tow_request'
                  ? 'tow'
                  : 'courier'
          }
        }
      ]
    });
  }

  private isNativeMobile(): boolean {
    const platform = Capacitor.getPlatform();
    return platform === 'android' || platform === 'ios';
  }

  private shouldSuppressInAppToast(): boolean {
    const url = (this.router.url || '').toLowerCase();
    return (
      url.includes('/payment') ||
      url.includes('/operation-search') ||
      url.includes('/tabs/courier-shipments') ||
      url.includes('/tabs/customer-notifications')
    );
  }

  private hashString(value: string): number {
    let hash = 0;
    for (let index = 0; index < value.length; index += 1) {
      hash = (hash << 5) - hash + value.charCodeAt(index);
      hash |= 0;
    }
    return Math.abs(hash);
  }
}


