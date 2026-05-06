import { Component } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AlertService } from '../core/services/alert.service';
import { AuthService } from '../core/services/auth.service';

@Component({
  selector: 'app-account-profile-edit',
  templateUrl: './account-profile-edit.page.html',
  styleUrls: ['./account-profile-edit.page.scss'],
  standalone: false,
})
export class AccountProfileEditPage {
  fullName = '';
  phone = '';
  email = '';
  isLoading = false;
  isSaving = false;

  constructor(
    private readonly authService: AuthService,
    private readonly alertService: AlertService
  ) {}

  async ionViewWillEnter(): Promise<void> {
    await this.loadProfile();
  }

  async save(): Promise<void> {
    if (!this.fullName.trim() || !this.email.trim() || !this.phone.trim()) {
      await this.alertService.warning('Tum alanlari doldurun.');
      return;
    }

    this.isSaving = true;
    try {
      const updated = await firstValueFrom(
        this.authService.updateProfile({
          fullName: this.fullName.trim(),
          email: this.email.trim().toLowerCase(),
          phone: this.phone.trim(),
        })
      );

      this.fullName = updated.fullName;
      this.email = updated.email;
      this.phone = updated.phone;

      await this.alertService.success('Profil bilgileri guncellendi.');
    } catch (error: any) {
      const message = error?.error?.message || 'Profil guncellenemedi.';
      await this.alertService.error(message);
    } finally {
      this.isSaving = false;
    }
  }

  private async loadProfile(): Promise<void> {
    this.isLoading = true;
    try {
      const response = await firstValueFrom(this.authService.getMe());
      this.fullName = response.user.fullName;
      this.email = response.user.email;
      this.phone = response.user.phone;
    } catch (error: any) {
      const message = error?.error?.message || 'Profil bilgileri alinamadi.';
      await this.alertService.error(message);
    } finally {
      this.isLoading = false;
    }
  }
}
