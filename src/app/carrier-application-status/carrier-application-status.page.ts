import { Component } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CarrierApplicationSummary } from '../core/models/auth.models';
import { AuthService } from '../core/services/auth.service';

@Component({
  selector: 'app-carrier-application-status',
  templateUrl: './carrier-application-status.page.html',
  styleUrls: ['./carrier-application-status.page.scss'],
  standalone: false
})
export class CarrierApplicationStatusPage {
  latestCarrierApplication: CarrierApplicationSummary | null = null;
  requestedType = 'courier';

  constructor(
    private readonly route: ActivatedRoute,
    private readonly authService: AuthService
  ) {}

  async ionViewWillEnter(): Promise<void> {
    this.requestedType = this.route.snapshot.queryParamMap.get('type') ?? 'courier';
    const me = await this.authService.loadMe(true);
    this.latestCarrierApplication = me?.user.latestCarrierApplication ?? null;
  }

  get title(): string {
    if (this.latestCarrierApplication?.status === 'rejected') {
      return 'Basvurunuz Sonuclandi';
    }
    return 'Basvurunuz Alindi';
  }

  get body(): string {
    if (this.latestCarrierApplication?.status === 'rejected') {
      return 'Basvurunuz incelendi ancak su an için onaylanmadi. Inceleme notunu kontrol edip yeniden basvurabilirsiniz.';
    }
    return 'Taşıyıcı basvurunuz basariyla alindi. Evraklariniz admin tarafinda inceleniyor. Onay sonrasinda dogrudan taşıyıcı ekranlarina gececeksiniz.';
  }
}

