import { Injectable } from '@angular/core';
import Swal, { SweetAlertIcon, SweetAlertOptions } from 'sweetalert2';

@Injectable({ providedIn: 'root' })
export class AlertService {
  async success(message: string, title = 'Başarılı'): Promise<void> {
    await this.fire({ icon: 'success', title, text: message });
  }

  async error(message: string, title = 'Hata'): Promise<void> {
    await this.fire({ icon: 'error', title, text: message });
  }

  async warning(message: string, title = 'Uyari'): Promise<void> {
    await this.fire({ icon: 'warning', title, text: message });
  }

  async info(message: string, title = 'Bilgi'): Promise<void> {
    await this.fire({ icon: 'info', title, text: message });
  }

  async successToast(message: string, title = 'Başarılı'): Promise<void> {
    await this.fireToast({ icon: 'success', title, text: message });
  }

  async errorToast(message: string, title = 'Hata'): Promise<void> {
    await this.fireToast({ icon: 'error', title, text: message });
  }

  async warningToast(message: string, title = 'Uyarı'): Promise<void> {
    await this.fireToast({ icon: 'warning', title, text: message });
  }

  async confirm(options: {
    title: string;
    text: string;
    confirmText?: string;
    cancelText?: string;
    icon?: SweetAlertIcon;
  }): Promise<boolean> {
    const result = await Swal.fire({
      title: options.title,
      text: options.text,
      icon: options.icon ?? 'warning',
      heightAuto: false,
      showCancelButton: true,
      confirmButtonText: options.confirmText ?? 'Devam Et',
      cancelButtonText: options.cancelText ?? 'Vazgec',
      confirmButtonColor: '#39A7C0',
      cancelButtonColor: '#9fb0c8'
    });

    return !!result.isConfirmed;
  }

  private async fire(options: {
    icon: SweetAlertIcon;
    title: string;
    text: string;
  }): Promise<void> {
    const config: SweetAlertOptions = {
      ...options,
      heightAuto: false,
      confirmButtonText: 'Tamam',
      confirmButtonColor: '#39A7C0'
    };

    await Swal.fire(config);
  }

  private async fireToast(options: {
    icon: SweetAlertIcon;
    title: string;
    text: string;
  }): Promise<void> {
    await Swal.fire({
      ...options,
      toast: true,
      position: 'top-end',
      timer: 2600,
      timerProgressBar: true,
      showConfirmButton: false
    });
  }
}

