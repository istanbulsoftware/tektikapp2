import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ShipmentRecord } from '../models/shipment.models';
import { TaxiRideRecord } from '../models/taxi.models';
import { TowRequestRecord } from '../models/tow.models';
import { ActiveOperationItem, ActiveOperationTarget } from '../models/operation.models';
import { ShipmentService } from './shipment.service';
import { TaxiService } from './taxi.service';
import { TowService } from './tow.service';

@Injectable({ providedIn: 'root' })
export class ActiveOperationsService {
  constructor(
    private readonly shipmentService: ShipmentService,
    private readonly taxiService: TaxiService,
    private readonly towService: TowService
  ) {}

  async getActiveOperations(): Promise<ActiveOperationItem[]> {
    const [shipments, rides, towRequests] = await Promise.all([
      firstValueFrom(this.shipmentService.getShipments()).catch(() => [] as ShipmentRecord[]),
      firstValueFrom(this.taxiService.getRides()).catch(() => [] as TaxiRideRecord[]),
      firstValueFrom(this.towService.getTowRequests()).catch(() => [] as TowRequestRecord[])
    ]);

    const candidates: ActiveOperationItem[] = [];

    shipments
      .filter((item) => this.isActiveShipment(item))
      .forEach((item) => {
        candidates.push({
          operationType: 'shipment',
          operationId: item._id,
          route: item.dispatchStatus === 'searching'
            ? `/operation-search?type=shipment&id=${item._id}`
            : `/shipment-detail?id=${item._id}`,
          createdAt: item.createdAt,
          modeLabel: 'Kurye',
          statusLabel: this.getShipmentStatusLabel(item),
          title: item.assignedCarrierName || 'Kurye gönderisi',
          subtitle: item.dropoffs[0]?.addressLine || item.pickup.addressLine,
          dispatchState: item.dispatchStatus === 'assigned' ? 'assigned' : 'searching',
          etaText: item.etaMinutes ? `${item.etaMinutes} dk` : undefined,
          carrierName: item.assignedCarrier?.fullName || item.assignedCarrierName,
          liveHint: item.trackingTargetLabel,
          originLabel: item.pickup.addressLine,
          destinationLabel: item.dropoffs[0]?.addressLine || item.pickup.addressLine
        });
      });

    rides
      .filter((item) => this.isActiveRide(item))
      .forEach((item) => {
        candidates.push({
          operationType: 'taxi_ride',
          operationId: item._id,
          route: item.dispatchStatus === 'searching'
            ? `/operation-search?type=taxi&id=${item._id}`
            : `/taxi-ride-detail?id=${item._id}`,
          createdAt: item.createdAt,
          modeLabel: 'Taksi',
          statusLabel: this.getTaxiStatusLabel(item),
          title: item.assignedCarrierName || 'Aktif yolculuk',
          subtitle: item.destination.addressLine,
          dispatchState: item.dispatchStatus === 'assigned' ? 'assigned' : 'searching',
          etaText: item.etaMinutes ? `${item.etaMinutes} dk` : undefined,
          carrierName: item.assignedCarrier?.fullName || item.assignedCarrierName,
          liveHint: item.trackingTargetLabel,
          originLabel: item.pickup.addressLine,
          destinationLabel: item.destination.addressLine
        });
      });

    towRequests
      .filter((item) => this.isActiveTow(item))
      .forEach((item) => {
        candidates.push({
          operationType: 'tow_request',
          operationId: item._id,
          route: item.dispatchStatus === 'searching'
            ? `/operation-search?type=tow&id=${item._id}`
            : `/tow-request-detail?id=${item._id}`,
          createdAt: item.createdAt,
          modeLabel: 'Cekici',
          statusLabel: this.getTowStatusLabel(item),
          title: item.assignedCarrierName || 'Yol yardim talebi',
          subtitle: item.destination.addressLine,
          dispatchState: item.dispatchStatus === 'assigned' ? 'assigned' : 'searching',
          etaText: item.etaMinutes ? `${item.etaMinutes} dk` : undefined,
          carrierName: item.assignedCarrier?.fullName || item.assignedCarrierName,
          liveHint: item.trackingTargetLabel,
          originLabel: item.pickup.addressLine,
          destinationLabel: item.destination.addressLine
        });
      });

    return candidates.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async findLatestActiveOperation(): Promise<ActiveOperationTarget | null> {
    const candidates = await this.getActiveOperations();
    if (!candidates.length) {
      return null;
    }

    const { createdAt: _createdAt, modeLabel: _modeLabel, statusLabel: _statusLabel, title: _title, subtitle: _subtitle, dispatchState: _dispatchState, ...target } = candidates[0];
    return target;
  }

  private isActiveShipment(item: ShipmentRecord): boolean {
    return item.status !== 'completed' && item.status !== 'cancelled' && item.dispatchStatus !== 'unavailable';
  }

  private isActiveRide(item: TaxiRideRecord): boolean {
    return item.status !== 'completed' && item.status !== 'cancelled' && item.dispatchStatus !== 'unavailable';
  }

  private isActiveTow(item: TowRequestRecord): boolean {
    return item.status !== 'completed' && item.status !== 'cancelled' && item.dispatchStatus !== 'unavailable';
  }

  private getShipmentStatusLabel(item: ShipmentRecord): string {
    if (item.dispatchStatus === 'searching') return 'Kurye araniyor';
    const labels: Record<ShipmentRecord['status'], string> = {
      created: 'Olusturuldu',
      assigned: 'Kurye atandi',
      pickup_received: 'Teslim alindi',
      at_delivery_point: 'Teslimat noktasinda',
      transferred: 'Devredildi',
      cancelled: 'Iptal edildi',
      completed: 'Tamamlandi'
    };
    return labels[item.status];
  }

  private getTaxiStatusLabel(item: TaxiRideRecord): string {
    if (item.dispatchStatus === 'searching') return 'Taksi araniyor';
    const labels: Record<TaxiRideRecord['status'], string> = {
      created: 'Olusturuldu',
      accepted: 'Surucu kabul etti',
      arrived: 'Surucu geldi',
      ongoing: 'Yolculuk basladi',
      completed: 'Tamamlandi',
      cancelled: 'Iptal edildi'
    };
    return labels[item.status];
  }

  private getTowStatusLabel(item: TowRequestRecord): string {
    if (item.dispatchStatus === 'searching') return 'Cekici araniyor';
    const labels: Record<TowRequestRecord['status'], string> = {
      created: 'Olusturuldu',
      accepted: 'Ekip kabul etti',
      on_way: 'Ekip geliyor',
      loading: 'Yukleme yapiliyor',
      towed: 'Cekim suruyor',
      completed: 'Tamamlandi',
      cancelled: 'Iptal edildi'
    };
    return labels[item.status];
  }
}

