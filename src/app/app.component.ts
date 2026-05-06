import { Component } from '@angular/core';
import { Subscription } from 'rxjs';
import { AuthService } from './core/services/auth.service';
import { ActiveOperationsService } from './core/services/active-operations.service';
import { CarrierPresenceService } from './core/services/carrier-presence.service';
import { CustomerOperationAlertsService } from './core/services/customer-operation-alerts.service';
import { RealtimeDispatchService } from './core/services/realtime-dispatch.service';
import { Router } from '@angular/router';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  standalone: false,
})
export class AppComponent {
  private authSubscription?: Subscription;

  constructor(
    private readonly router: Router,
    private readonly authService: AuthService,
    private readonly activeOperationsService: ActiveOperationsService,
    private readonly carrierPresenceService: CarrierPresenceService,
    private readonly realtimeDispatchService: RealtimeDispatchService,
    private readonly customerOperationAlertsService: CustomerOperationAlertsService
  ) {
    this.bootstrapAuth();
  }

  private async bootstrapAuth(): Promise<void> {
    const isAuthenticated = await this.authService.initializeAuth();
    if (isAuthenticated) {
      await this.carrierPresenceService.initialize();
      this.realtimeDispatchService.initialize();
      await this.customerOperationAlertsService.initialize();
      await this.redirectToActiveOperationIfNeeded();
    }

    this.authSubscription = this.authService.getAuthState().subscribe(async (authenticated) => {
      if (authenticated) {
        await this.carrierPresenceService.initialize();
        this.realtimeDispatchService.initialize();
        await this.customerOperationAlertsService.initialize();
        await this.redirectToActiveOperationIfNeeded();
        return;
      }

      this.realtimeDispatchService.disconnect();
      this.customerOperationAlertsService.stop();
    });

    const currentPath = window.location.pathname;
    if (currentPath === '/' || currentPath === '/welcome' || currentPath === '/shipments') {
      window.location.replace('/mode-select');
    }
  }

  private async redirectToActiveOperationIfNeeded(): Promise<void> {
    const currentUrl = new URL(window.location.href);
    const currentPath = currentUrl.pathname;
    if (currentUrl.searchParams.get('force') === '1') {
      return;
    }
    if (currentPath !== '/' && currentPath !== '/welcome') {
      return;
    }

    const activeOperations = await this.activeOperationsService.getActiveOperations();
    if (!activeOperations.length) {
      return;
    }

    if (activeOperations.length === 1) {
      await this.router.navigateByUrl(activeOperations[0].route, { replaceUrl: true });
      return;
    }

    await this.router.navigateByUrl('/active-operations', { replaceUrl: true });
  }
}
