import { Component } from '@angular/core';
import { CarrierAvailabilityStatus, CarrierPresenceResponse } from '../core/models/auth.models';
import { AlertService } from '../core/services/alert.service';
import { AuthService } from '../core/services/auth.service';
import { CarrierPresenceService } from '../core/services/carrier-presence.service';
import { ModeService } from '../core/services/mode.service';

@Component({
  selector: 'app-account-settings',
  templateUrl: './account-settings.page.html',
  styleUrls: ['./account-settings.page.scss'],
  standalone: false,
})
export class AccountSettingsPage {
  isLoading = false;
  isSaving = false;
  availabilityStatus: CarrierAvailabilityStatus = 'offline';
  presence: CarrierPresenceResponse | null = null;

  constructor(
    private readonly authService: AuthService,
    private readonly carrierPresenceService: CarrierPresenceService,
    private readonly modeService: ModeService,
    private readonly alertService: AlertService
  ) {}

  get currentModeLabel(): string {
    const mode = this.presence?.activeCarrierMode ?? this.modeService.currentMode;
    return this.authService.getCarrierRoleLabel(mode) || (mode === 'taxi' ? 'Taksi' : mode === 'tow' ? 'Cekici' : 'Kurye');
  }

  get availabilityLabel(): string {
    if (this.availabilityStatus === 'available') return 'Müsait';
    if (this.availabilityStatus === 'busy') return 'Mesgul';
    return 'Çevrimdışı';
  }

  async ionViewWillEnter(): Promise<void> {
    this.isLoading = true;
    try {
      this.presence = await this.carrierPresenceService.loadPresence();
      this.availabilityStatus = this.presence?.availabilityStatus ?? 'offline';
    } catch {
      this.presence = null;
      this.availabilityStatus = 'offline';
    } finally {
      this.isLoading = false;
    }
  }

  async updateAvailability(status: CarrierAvailabilityStatus): Promise<void> {
    this.isSaving = true;
    try {
      this.presence = await this.carrierPresenceService.setAvailabilityStatus(status);
      this.availabilityStatus = this.presence.availabilityStatus;
      await this.alertService.success(`Taşıyıcı durumu ${this.availabilityLabel.toLowerCase()} olarak guncellendi.`);
    } catch (error: any) {
      await this.alertService.error(error?.error?.message || 'Taşıyıcı durumu guncellenemedi.');
    } finally {
      this.isSaving = false;
    }
  }

  async refreshLocation(): Promise<void> {
    this.isSaving = true;
    try {
      await this.carrierPresenceService.syncLiveLocation();
      this.presence = this.carrierPresenceService.currentPresence;
      await this.alertService.success('Canli konum bilgisi guncellendi.');
    } catch {
      await this.alertService.error('Canli konum guncellenemedi.');
    } finally {
      this.isSaving = false;
    }
  }
}


