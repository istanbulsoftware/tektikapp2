import { Component, OnDestroy, OnInit } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { AppMode } from '../core/models/app-mode.models';
import { AuthService } from '../core/services/auth.service';
import { ChatService } from '../core/services/chat.service';
import { ModeService } from '../core/services/mode.service';

@Component({
  selector: 'app-tabs',
  templateUrl: 'tabs.page.html',
  styleUrls: ['tabs.page.scss'],
  standalone: false,
})
export class TabsPage implements OnInit, OnDestroy {
  currentMode: AppMode = 'courier';
  isCarrierMode = false;
  isSingleCarrierUser = false;
  chatUnreadCount = 0;
  private subscriptions: Subscription[] = [];

  constructor(
    private readonly authService: AuthService,
    private readonly chatService: ChatService,
    private readonly modeService: ModeService,
    private readonly router: Router
  ) {}

  ngOnInit(): void {
    this.subscriptions.push(
      this.authService.meChanges.subscribe(() => this.refreshViewState()),
      this.modeService.modeChanges.subscribe((mode) => {
        this.currentMode = mode;
        this.refreshViewState();
      }),
      this.router.events.pipe(filter((event) => event instanceof NavigationEnd)).subscribe(() => this.refreshViewState()),
      this.chatService.unreadCountChanges.subscribe((count) => {
        this.chatUnreadCount = count;
      })
    );

    this.refreshViewState();
    void this.refreshChatUnreadCount();
    this.chatService.connect();
  }

  async ionViewWillEnter(): Promise<void> {
    await this.authService.loadMe();
    this.refreshViewState();
    await this.refreshChatUnreadCount();
  }

  ngOnDestroy(): void {
    this.subscriptions.forEach((subscription) => subscription.unsubscribe());
    this.subscriptions = [];
    this.chatService.disconnect();
  }

  openModeSelect(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.isSingleCarrierUser) {
      void this.router.navigateByUrl('/tabs/carrier-workbench');
      return;
    }
    void this.router.navigate(['/mode-select'], {
      queryParams: { force: '1' }
    });
  }

  get showCustomerHeader(): boolean {
    return !this.showCarrierHeader && !this.hideGlobalHeader;
  }

  get showCarrierHeader(): boolean {
    return (this.hasCarrierContext || this.isCarrierRoute) && !this.hideGlobalHeader;
  }

  get hideGlobalHeader(): boolean {
    return this.router.url.startsWith('/tabs/courier-create/locations') || this.router.url.startsWith('/tabs/chat-thread/');
  }

  get currentModeLabel(): string {
    if (this.isCarrierMode) {
      const roleLabel = this.authService.getCarrierRoleLabel(this.currentMode);
      if (roleLabel) {
        return roleLabel;
      }
    }

    if (this.currentMode === 'taxi') {
      return 'Taksi';
    }
    if (this.currentMode === 'tow') {
      return 'Cekici';
    }
    return 'Kurye';
  }

  get carrierHeaderTitle(): string {
    return this.authService.getCarrierRoleLabel(this.currentMode) || 'Taşıyıcı Paneli';
  }

  get headerListRoute(): string {
    return this.showCarrierHeader
      ? this.modeService.getCarrierSecondaryTabRoute(this.currentMode)
      : this.modeService.getCustomerSecondaryTabRoute(this.currentMode);
  }

  get headerListIcon(): string {
    if (this.showCarrierHeader) {
      return 'trail-sign-outline';
    }
    if (this.currentMode === 'taxi') {
      return 'car-sport-outline';
    }
    if (this.currentMode === 'tow') {
      return 'construct-outline';
    }
    return 'albums-outline';
  }

  get isHeaderListActive(): boolean {
    return this.router.url.startsWith(this.headerListRoute);
  }

  get isNotificationsActive(): boolean {
    return this.router.url.startsWith('/tabs/customer-notifications') || this.router.url.startsWith('/tabs/carrier-pool');
  }

  get useCarrierNotifications(): boolean {
    return this.hasCarrierContext || this.isCarrierRoute || this.authService.isSingleCarrierUser();
  }

  get notificationsRoute(): string {
    return this.useCarrierNotifications ? '/tabs/carrier-pool' : '/tabs/customer-notifications';
  }

  get isAccountActive(): boolean {
    return this.router.url.startsWith('/tabs/account');
  }

  get isCarrierJobsActive(): boolean {
    return this.router.url.startsWith('/tabs/carrier-jobs');
  }

  get showBottomTabBar(): boolean {
    return false;
  }

  get isCarrierRoute(): boolean {
    return (
      this.router.url.startsWith('/tabs/carrier-workbench') ||
      this.router.url.startsWith('/tabs/carrier-jobs') ||
      (this.router.url.startsWith('/tabs/account') && this.hasCarrierContext) ||
      (this.router.url.startsWith('/tabs/carrier-pool') && this.hasCarrierContext)
    );
  }

  get hasCarrierContext(): boolean {
    return this.authService.isCarrierAccountUser();
  }

  get firstTab(): { tab: string; href: string; icon: string } {
    if (this.isCarrierMode) {
      return { tab: 'carrier-workbench', href: '/tabs/carrier-workbench', icon: 'speedometer-outline' };
    }
    if (this.currentMode === 'taxi') {
      return { tab: 'taxi-call', href: '/tabs/taxi-call', icon: 'car-sport-outline' };
    }
    if (this.currentMode === 'tow') {
      return { tab: 'tow-call', href: '/tabs/tow-call', icon: 'car-outline' };
    }
    return { tab: 'courier-create', href: '/tabs/courier-create', icon: 'add-circle-outline' };
  }

  get secondTab(): { tab: string; href: string; icon: string } {
    if (this.isCarrierMode) {
      return { tab: 'carrier-jobs', href: '/tabs/carrier-jobs', icon: 'trail-sign-outline' };
    }
    if (this.currentMode === 'taxi') {
      return { tab: 'taxi-rides', href: '/tabs/taxi-rides', icon: 'time-outline' };
    }
    if (this.currentMode === 'tow') {
      return { tab: 'tow-requests', href: '/tabs/tow-requests', icon: 'list-outline' };
    }
    return { tab: 'courier-shipments', href: '/tabs/courier-shipments', icon: 'albums-outline' };
  }

  private refreshViewState(): void {
    this.isSingleCarrierUser = this.authService.isSingleCarrierUser();
    const primaryCarrierMode = this.authService.getPrimaryCarrierMode();
    if (this.isSingleCarrierUser && primaryCarrierMode && this.modeService.currentMode !== primaryCarrierMode) {
      this.modeService.setMode(primaryCarrierMode);
    }
    this.currentMode = this.modeService.currentMode;
    this.isCarrierMode = this.hasCarrierContext;
  }

  private async refreshChatUnreadCount(): Promise<void> {
    if (!this.authService.getAccessToken()) {
      this.chatUnreadCount = 0;
      return;
    }
    try {
      this.chatUnreadCount = await this.chatService.getUnreadCount();
    } catch {
      this.chatUnreadCount = 0;
    }
  }
}

