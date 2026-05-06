import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { ModeService } from './mode.service';
import { AppMode } from '../models/app-mode.models';
import { OperationType } from '../models/operation.models';

type NotificationPayload = Partial<{
  mode: string;
  offerId: string;
  operationType: string;
  operationId: string;
  dispatchStatus: string;
  status: string;
}>;

@Injectable({ providedIn: 'root' })
export class NotificationDeeplinkService {
  constructor(
    private readonly router: Router,
    private readonly modeService: ModeService
  ) {}

  async handlePayload(payload: NotificationPayload | null | undefined): Promise<boolean> {
    if (!payload) {
      return false;
    }

    const mode = this.normalizeMode(payload.mode);
    const operationType = this.normalizeOperationType(payload.operationType);
    const operationId = payload.operationId?.trim();
    const offerId = payload.offerId?.trim();
    const dispatchStatus = payload.dispatchStatus?.trim();

    if (offerId) {
      if (mode) {
        this.modeService.setMode(mode);
      }
      await this.router.navigateByUrl('/tabs/carrier-pool');
      return true;
    }

    if (!operationType || !operationId) {
      return false;
    }

    const resolvedMode = mode ?? this.getModeFromOperation(operationType);
    this.modeService.setMode(resolvedMode);

    if (dispatchStatus === 'searching') {
      await this.router.navigate(['/operation-search'], {
        queryParams: {
          type: this.getSearchType(operationType),
          id: operationId
        }
      });
      return true;
    }

    await this.router.navigate([this.getDetailRoute(operationType)], {
      queryParams: { id: operationId }
    });
    return true;
  }

  private normalizeMode(value?: string | null): AppMode | null {
    if (value === 'courier' || value === 'taxi' || value === 'tow') {
      return value;
    }
    return null;
  }

  private normalizeOperationType(value?: string | null): OperationType | null {
    if (value === 'shipment' || value === 'taxi_ride' || value === 'tow_request') {
      return value;
    }
    return null;
  }

  private getModeFromOperation(operationType: OperationType): AppMode {
    if (operationType === 'taxi_ride') {
      return 'taxi';
    }
    if (operationType === 'tow_request') {
      return 'tow';
    }
    return 'courier';
  }

  private getSearchType(operationType: OperationType): 'shipment' | 'taxi' | 'tow' {
    if (operationType === 'taxi_ride') {
      return 'taxi';
    }
    if (operationType === 'tow_request') {
      return 'tow';
    }
    return 'shipment';
  }

  private getDetailRoute(operationType: OperationType): string {
    if (operationType === 'taxi_ride') {
      return '/taxi-ride-detail';
    }
    if (operationType === 'tow_request') {
      return '/tow-request-detail';
    }
    return '/shipment-detail';
  }
}
