import { Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoadingController } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../core/services/auth.service';
import { AlertService } from '../core/services/alert.service';
import { ModeService } from '../core/services/mode.service';

@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  standalone: false,
})
export class LoginPage {
  email = '';
  password = '';
  isSubmitting = false;

  constructor(
    private readonly router: Router,
    private readonly route: ActivatedRoute,
    private readonly authService: AuthService,
    private readonly modeService: ModeService,
    private readonly loadingController: LoadingController,
    private readonly alertService: AlertService
  ) {}

  async login(): Promise<void> {
    if (!this.email || !this.password) {
      await this.alertService.warningToast('E-posta ve şifre gerekli.');
      return;
    }

    this.isSubmitting = true;
    const loading = await this.loadingController.create({ message: 'Giriş yapılıyor...' });
    await loading.present();

    try {
      const response = await firstValueFrom(
        this.authService.login({ email: this.email.trim(), password: this.password })
      );
      this.authService.persistSession(response);
      await this.authService.loadMe(true);
      await this.alertService.successToast('Giriş başarılı.');
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
      if (returnUrl) {
        await this.router.navigateByUrl(returnUrl);
        return;
      }

      if (this.authService.isCarrierAccountUser()) {
        this.modeService.setMode(this.authService.getPrimaryCarrierMode() ?? 'courier');
        await this.router.navigateByUrl('/tabs/carrier-workbench');
        return;
      }

      await this.router.navigateByUrl('/mode-select');
    } catch (error: any) {
      await this.alertService.errorToast(this.toTurkishAuthError(error, 'Giriş sırasında bir hata oluştu.'));
    } finally {
      this.isSubmitting = false;
      await loading.dismiss();
    }
  }

  private toTurkishAuthError(error: any, fallback: string): string {
    const status = Number(error?.status ?? 0);
    const raw = String(error?.error?.message || error?.message || '').toLowerCase();

    if (status === 401 || raw.includes('invalid credentials') || raw.includes('wrong password')) {
      return 'E-posta veya şifre hatalı.';
    }
    if (status === 429 || raw.includes('too many requests')) {
      return 'Çok fazla deneme yapıldı. Lütfen biraz sonra tekrar deneyin.';
    }
    if (status >= 500 || raw.includes('internal server error')) {
      return 'Sunucu hatası oluştu. Lütfen daha sonra tekrar deneyin.';
    }
    if (raw.includes('user not found')) {
      return 'Bu e-posta ile kayıtlı kullanıcı bulunamadı.';
    }
    if (raw.includes('network') || raw.includes('failed to fetch') || status === 0) {
      return 'Bağlantı hatası. İnternetinizi kontrol edip tekrar deneyin.';
    }

    return (error?.error?.message as string) || fallback;
  }
}
