import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../core/services/auth.service';

type UserType = {
  id: string;
  label: string;
  description: string;
  icon: string;
};

type SelectionKind = 'account' | 'carrier';

@Component({
  selector: 'app-register-type',
  templateUrl: './register-type.page.html',
  styleUrls: ['./register-type.page.scss'],
  standalone: false,
})
export class RegisterTypePage {
  userTypes: UserType[] = [
    {
      id: 'normal',
      label: 'Bireysel göndermek istiyorum',
      description: 'Bireysel ve günlük gönderiler için pratik kullanım.',
      icon: 'person-outline'
    },
    {
      id: 'business',
      label: 'Kurumsal göndermek istiyorum',
      description: 'Şirketler için toplu ve düzenli gönderi yönetimi.',
      icon: 'briefcase-outline'
    },
    {
      id: 'restaurant',
      label: 'Restoran olarak kullanmak istiyorum',
      description: 'Restoran siparişlerini hızlıca ulaştırmak için.',
      icon: 'restaurant-outline'
    },
  ];

  carrierTypes: UserType[] = [
    {
      id: 'moto-courier',
      label: 'Moto kurye olmak istiyorum',
      description: 'Motorlu dağıtım için taşıyıcı başvurusu yapın.',
      icon: 'bicycle-outline'
    },
    {
      id: 'car-courier',
      label: 'Arabalı kurye olmak istiyorum',
      description: 'Arabalı dağıtım için başvuru sürecini başlatın.',
      icon: 'car-outline'
    },
    {
      id: 'taxi',
      label: 'Taksici olmak istiyorum',
      description: 'Taksi sürücüsü olarak sisteme katılmak için başvurun.',
      icon: 'car-sport-outline'
    },
    {
      id: 'tow',
      label: 'Çekici olmak istiyorum',
      description: 'Yol yardım ve çekici operasyonları için başvuru yapın.',
      icon: 'construct-outline'
    },
  ];

  selectedAccountTypeId = 'normal';
  selectedCarrierTypeId = '';

  constructor(
    private readonly router: Router,
    private readonly authService: AuthService
  ) {}

  selectUserType(kind: SelectionKind, id: string): void {
    if (kind === 'account') {
      this.selectedAccountTypeId = id;
      this.selectedCarrierTypeId = '';
      return;
    }

    this.selectedCarrierTypeId = id;
    this.selectedAccountTypeId = '';
  }

  get canContinueToShipment(): boolean {
    return !!this.selectedAccountTypeId || !!this.selectedCarrierTypeId;
  }

  continue(): void {
    const selectionId = this.selectedCarrierTypeId || this.selectedAccountTypeId;
    const role = this.authService.mapRegisterTypeToRole(selectionId);
    this.authService.setSelectedRole(role);

    if (this.selectedCarrierTypeId) {
      this.router.navigate(['/register'], {
        queryParams: { carrierApplyType: this.selectedCarrierTypeId }
      });
      return;
    }

    this.router.navigateByUrl('/register');
  }
}
