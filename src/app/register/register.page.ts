import { Component, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonContent, LoadingController } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../core/services/auth.service';
import { AlertService } from '../core/services/alert.service';
import { ModeService } from '../core/services/mode.service';

@Component({
  selector: 'app-register',
  templateUrl: './register.page.html',
  styleUrls: ['./register.page.scss'],
  standalone: false,
})
export class RegisterPage {
  @ViewChild(IonContent) content?: IonContent;

  fullName = '';
  email = '';
  phone = '';
  password = '';
  isContractAccepted = false;
  isSubmitting = false;
  carrierApplyType = '';

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly authService: AuthService,
    private readonly modeService: ModeService,
    private readonly loadingController: LoadingController,
    private readonly alertService: AlertService
  ) {}

  async ionViewWillEnter(): Promise<void> {
    this.carrierApplyType = this.route.snapshot.queryParamMap.get('carrierApplyType') ?? '';
    setTimeout(() => this.content?.scrollToTop(0), 0);
  }

  async submitRegister(): Promise<void> {
    if (!this.fullName || !this.email || !this.phone || !this.password || !this.isContractAccepted) {
      await this.alertService.warningToast('Lütfen tüm alanları doldurup sözleşmeyi onaylayın.');
      return;
    }

    this.isSubmitting = true;
    const loading = await this.loadingController.create({ message: 'Kayıt oluşturuluyor...' });
    await loading.present();

    try {
      const response = await firstValueFrom(
        this.authService.register({
          fullName: this.fullName.trim(),
          email: this.email.trim(),
          phone: this.phone.trim(),
          password: this.password,
          role: this.authService.getSelectedRole()
        })
      );

      this.authService.persistSession(response);
      await this.authService.loadMe(true);
      await this.alertService.successToast('Kayıt başarılı. Devam ediliyor.');
      if (this.authService.isCarrierAccountUser()) {
        this.modeService.setMode(this.authService.getPrimaryCarrierMode() ?? 'courier');
        await this.router.navigateByUrl('/tabs/carrier-workbench');
        return;
      }

      if (this.carrierApplyType) {
        await this.router.navigate(['/carrier-application', this.carrierApplyType], { replaceUrl: true });
        return;
      }

      await this.router.navigateByUrl('/mode-select');
    } catch (error: any) {
      await this.alertService.errorToast(this.toTurkishAuthError(error, 'Kayıt sırasında bir hata oluştu.'));
    } finally {
      this.isSubmitting = false;
      await loading.dismiss();
    }
  }

  private toTurkishAuthError(error: any, fallback: string): string {
    const status = Number(error?.status ?? 0);
    const raw = String(error?.error?.message || error?.message || '').toLowerCase();

    if (status === 409 || raw.includes('already exists') || raw.includes('duplicate') || raw.includes('already registered')) {
      return 'Bu e-posta veya telefon ile zaten kayıt var.';
    }
    if (status === 400 && (raw.includes('password') || raw.includes('weak'))) {
      return 'Şifre kurallara uygun değil.';
    }
    if (status === 400 && raw.includes('email')) {
      return 'E-posta formatı geçersiz.';
    }
    if (status === 429 || raw.includes('too many requests')) {
      return 'Çok fazla deneme yapıldı. Lütfen biraz sonra tekrar deneyin.';
    }
    if (status >= 500 || raw.includes('internal server error')) {
      return 'Sunucu hatası oluştu. Lütfen daha sonra tekrar deneyin.';
    }
    if (raw.includes('network') || raw.includes('failed to fetch') || status === 0) {
      return 'Bağlantı hatası. İnternetinizi kontrol edip tekrar deneyin.';
    }

    return (error?.error?.message as string) || fallback;
  }
}
