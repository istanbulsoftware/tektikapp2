import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { AppMode } from '../models/app-mode.models';

@Injectable({ providedIn: 'root' })
export class ModeService {
  private readonly storageKey = 'kurye_app_mode';
  private readonly mode$ = new BehaviorSubject<AppMode>(this.loadInitialMode());

  get currentMode(): AppMode {
    return this.mode$.value;
  }

  get modeChanges() {
    return this.mode$.asObservable();
  }

  setMode(mode: AppMode): void {
    localStorage.setItem(this.storageKey, mode);
    this.mode$.next(mode);
  }

  getCustomerPrimaryTabRoute(mode: AppMode = this.currentMode): string {
    if (mode === 'taxi') {
      return '/tabs/taxi-call';
    }
    if (mode === 'tow') {
      return '/tabs/tow-call';
    }
    return '/tabs/courier-create';
  }

  getCustomerSecondaryTabRoute(mode: AppMode = this.currentMode): string {
    if (mode === 'taxi') {
      return '/tabs/taxi-rides';
    }
    if (mode === 'tow') {
      return '/tabs/tow-requests';
    }
    return '/tabs/courier-shipments';
  }

  getCarrierPrimaryTabRoute(_mode: AppMode = this.currentMode): string {
    return '/tabs/carrier-workbench';
  }

  getCarrierSecondaryTabRoute(_mode: AppMode = this.currentMode): string {
    return '/tabs/carrier-jobs';
  }

  getPrimaryTabRoute(mode: AppMode = this.currentMode, options?: { isCarrier?: boolean }): string {
    return options?.isCarrier ? this.getCarrierPrimaryTabRoute(mode) : this.getCustomerPrimaryTabRoute(mode);
  }

  getSecondaryTabRoute(mode: AppMode = this.currentMode, options?: { isCarrier?: boolean }): string {
    return options?.isCarrier ? this.getCarrierSecondaryTabRoute(mode) : this.getCustomerSecondaryTabRoute(mode);
  }

  private loadInitialMode(): AppMode {
    const mode = localStorage.getItem(this.storageKey) as AppMode | null;
    if (mode === 'courier' || mode === 'taxi' || mode === 'tow') {
      return mode;
    }
    return 'courier';
  }
}
