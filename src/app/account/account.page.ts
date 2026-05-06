import { Component } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { FavoriteRoute, UserAddress } from '../core/models/address.models';
import { AppMode } from '../core/models/app-mode.models';
import { CarrierApplicationSummary, CarrierMode, UserRole } from '../core/models/auth.models';
import { AddressBookService } from '../core/services/address-book.service';
import { AlertService } from '../core/services/alert.service';
import { AuthService } from '../core/services/auth.service';
import { ModeService } from '../core/services/mode.service';
import { Router } from '@angular/router';

type MenuItem = {
  title: string;
  subtitle: string;
  icon: string;
  route?: string;
};

@Component({
  selector: 'app-account',
  templateUrl: './account.page.html',
  styleUrls: ['./account.page.scss'],
  standalone: false,
})
export class AccountPage {
  private readonly avatarStorageKey = 'kurye_profile_avatar';
  fullName = '-';
  email = '-';
  accountRoleLabel = 'Bireysel Kullanıcı';
  accountRoleDescription = 'Gönderi, yolculuk ve destek işlemlerinizi yonetin.';
  avatarUrl = 'assets/logo.png';
  totalShipments = 0;
  activeShipments = 0;
  rating = 0;
  favoriteAddressCount = 0;
  frequentRouteCount = 0;
  isLoading = false;
  userRole: UserRole = 'normal';
  hasCarrierAccess = false;
  carrierModes: CarrierMode[] = [];
  currentMode: AppMode = 'courier';
  favoriteAddresses: UserAddress[] = [];
  favoriteRoutes: FavoriteRoute[] = [];
  latestCarrierApplication: CarrierApplicationSummary | null = null;

  constructor(
    private readonly router: Router,
    private readonly addressBookService: AddressBookService,
    private readonly authService: AuthService,
    private readonly modeService: ModeService,
    private readonly alertService: AlertService
  ) {}

  async ionViewWillEnter(): Promise<void> {
    this.currentMode = this.modeService.currentMode;
    this.loadLocalAvatar();
    await Promise.all([this.loadAccount(), this.loadAddressHighlights()]);
  }

  async onAvatarSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }

    if (!file.type.startsWith('image/')) {
      await this.alertService.warning('Lutfen gecerli bir gorsel dosyasi secin.');
      input.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      await this.alertService.warning('Maksimum dosya boyutu 5 MB olabilir.');
      input.value = '';
      return;
    }

    try {
      const base64 = await this.readFileAsDataUrl(file);
      this.avatarUrl = base64;
      localStorage.setItem(this.avatarStorageKey, base64);
      await this.alertService.success('Profil fotografi guncellendi.');
    } catch {
      await this.alertService.error('Fotograf secimi sirasinda hata olustu.');
    } finally {
      input.value = '';
    }
  }

  private readonly baseProfileItems: MenuItem[] = [
    { title: 'Kisisel Bilgiler', subtitle: 'Ad, e-posta, telefon ve dogrulama ayarlari', icon: 'person-circle-outline', route: '/tabs/account/profile-edit' },
    { title: 'Adres Defteri', subtitle: 'Kayitli alis/teslimat adreslerini yonet', icon: 'location-outline', route: '/account/addresses' },
    { title: 'Tamamlanan Gorevlerim', subtitle: 'Bitirdiginiz tum tasima gorevlerini listeleyin', icon: 'checkmark-done-outline', route: '/account/completed-jobs' },
    { title: 'Yaptigim Yorumlar', subtitle: 'Verdiginiz puan ve yorum gecmisini inceleyin', icon: 'create-outline', route: '/account/reviews?tab=given' },
    { title: 'Aldigim Yorumlar', subtitle: 'Sizin icin birakilan degerlendirmeleri gorun', icon: 'star-outline', route: '/account/reviews?tab=received' },
    { title: 'Ödeme Yontemleri', subtitle: 'Kartlar ve fatura tercihlerini guncelle', icon: 'card-outline', route: '/payment' },
  ];

  private readonly customerCampaignItems: MenuItem[] = [
    { title: 'Ödeme Yontemleri', subtitle: 'Kartlar ve ödeme tercihlerini hızlıca guncelle', icon: 'card-outline', route: '/payment' },
  ];

  contractItems: MenuItem[] = [
    { title: 'Kullanıcı Sözleşmesi', subtitle: 'Guncel kosullar ve uyumluluk metinleri', icon: 'document-text-outline', route: '/contract-detail' },
    { title: 'Gizlilik Politikasi', subtitle: 'Veri guvenligi ve saklama detaylari', icon: 'shield-checkmark-outline', route: '/contract-detail' },
    { title: 'Izin ve Onaylar', subtitle: 'Bildirim ve KVKK izin tercihleri', icon: 'checkmark-done-outline', route: '/contract-detail' },
  ];

  private readonly commonSupportItems: MenuItem[] = [
    { title: 'Canli Destek', subtitle: 'Operasyon ekibine aninda baglanin', icon: 'chatbubbles-outline', route: '/tabs/support' },
    { title: 'Talep Kayitlari', subtitle: 'Acilan destek kayitlarini inceleyin', icon: 'reader-outline', route: '/tabs/support' },
  ];

  private readonly customerTrainingItems: MenuItem[] = [];

  private readonly commonAppItems: MenuItem[] = [
    { title: 'Bildirim Ayarlari', subtitle: 'Anlık, sessiz ve kritik bildirim secimleri', icon: 'notifications-outline', route: '/tabs/account/settings' },
  ];

  get isCarrierContext(): boolean {
    return this.hasCarrierAccess && this.authService.supportsCarrierMode(this.currentMode as CarrierMode);
  }

  get profileItems(): MenuItem[] {
    if (!this.isCarrierContext) {
      return this.baseProfileItems;
    }

    return [
      this.baseProfileItems[0],
      { title: 'Operasyon Durumu', subtitle: 'Müsaitlik, canli konum ve aktif mod ayarlari', icon: 'pulse-outline', route: '/tabs/account/settings' },
      { title: 'Adres Defteri', subtitle: 'Sik kullandigin adresleri ve rotalari yonet', icon: 'location-outline', route: '/account/addresses' },
      { title: 'Tamamlanan Gorevlerim', subtitle: 'Bitirdiginiz tum tasima gorevlerini listeleyin', icon: 'checkmark-done-outline', route: '/account/completed-jobs' },
      { title: 'Yaptigim Yorumlar', subtitle: 'Verdiginiz puan ve yorum gecmisini inceleyin', icon: 'create-outline', route: '/account/reviews?tab=given' },
      { title: 'Aldigim Yorumlar', subtitle: 'Sizin icin birakilan degerlendirmeleri gorun', icon: 'star-outline', route: '/account/reviews?tab=received' }
    ];
  }

  get campaignItems(): MenuItem[] {
    if (!this.isCarrierContext) {
      return this.customerCampaignItems;
    }

    return [
      { title: 'Gunluk Hedefler', subtitle: 'Tamamlanan is ve aktif teklif performansini izle', icon: 'flash-outline' },
      { title: 'Kazanc Ozetleri', subtitle: 'Gunluk kazanc ve tamamlanan görev sayilarini takip et', icon: 'wallet-outline' }
    ];
  }

  get supportItems(): MenuItem[] {
    if (!this.isCarrierContext) {
      return this.commonSupportItems;
    }

    return [
      { title: 'Operasyon Destegi', subtitle: 'Aktif kurye, taksi veya cekici görevi için hızlı destek', icon: 'headset-outline', route: '/tabs/support' },
      { title: 'Görev Kayitlari', subtitle: 'Eslesen isler ve destek taleplerini incele', icon: 'reader-outline', route: '/tabs/support' },
    ];
  }

  get trainingItems(): MenuItem[] {
    if (!this.isCarrierContext) {
      return this.customerTrainingItems;
    }

    return [];
  }

  get appItems(): MenuItem[] {
    if (!this.isCarrierContext) {
      return this.commonAppItems;
    }

    return [
      { title: 'Bildirim Ayarlari', subtitle: 'Teklif, görev ve kritik saha bildirimlerini yonet', icon: 'notifications-outline', route: '/tabs/account/settings' },
      { title: 'Canli Konum Ayarlari', subtitle: 'Konum izni ve arka plan guncelleme tercihleri', icon: 'navigate-outline', route: '/tabs/account/settings' },
    ];
  }

  get statCards(): Array<{ value: string; label: string; accent?: boolean }> {
    if (!this.isCarrierContext) {
      return [
        { value: String(this.totalShipments), label: 'Toplam Gönderi' },
        { value: String(this.activeShipments), label: 'Aktif İşlem' },
        { value: this.rating.toFixed(1), label: 'Puan' },
        { value: String(this.favoriteAddressCount), label: 'Favori Adres' },
        { value: String(this.frequentRouteCount), label: 'Sik Rota', accent: true }
      ];
    }

    return [
      { value: this.authService.getCarrierRoleLabel(this.currentMode) || (this.currentMode === 'courier' ? 'Kurye' : this.currentMode === 'taxi' ? 'Taksi' : 'Cekici'), label: 'Aktif Rol' },
      { value: this.rating.toFixed(1), label: 'Puan' },
      { value: String(this.favoriteAddressCount), label: 'Favori Adres' },
      { value: String(this.frequentRouteCount), label: 'Sik Rota' },
      { value: this.carrierModes.length ? `${this.carrierModes.length}` : '0', label: 'Onayli Mod', accent: true }
    ];
  }

  private async loadAccount(): Promise<void> {
    this.isLoading = true;
    try {
      const response = await this.authService.loadMe(true);
      if (!response) {
        throw new Error('no_me');
      }
      this.userRole = response.user.role;
      this.fullName = response.user.fullName;
      this.email = response.user.email;
      this.totalShipments = response.stats.totalShipments;
      this.activeShipments = response.stats.activeShipments;
      this.rating = response.stats.rating;
      this.favoriteAddressCount = response.user.favoriteAddressCount ?? 0;
      this.frequentRouteCount = response.user.frequentRouteCount ?? 0;
      this.hasCarrierAccess = response.user.hasCarrierAccess ?? false;
      this.carrierModes = response.user.carrierModes ?? [];
      this.latestCarrierApplication = response.user.latestCarrierApplication ?? null;
      this.applyRoleTexts();
    } catch (error: any) {
      const message = error?.error?.message || 'Hesap bilgileri alinamadi.';
      await this.alertService.error(message);
    } finally {
      this.isLoading = false;
    }
  }

  private loadLocalAvatar(): void {
    const saved = localStorage.getItem(this.avatarStorageKey);
    if (saved) {
      this.avatarUrl = saved;
    }
  }

  private readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('file_read_error'));
      reader.readAsDataURL(file);
    });
  }

  private async loadAddressHighlights(): Promise<void> {
    try {
      const [addresses, routes] = await Promise.all([
        firstValueFrom(this.addressBookService.getAddresses()),
        firstValueFrom(this.addressBookService.getFavoriteRoutes())
      ]);
      this.favoriteAddresses = addresses.filter((item) => item.isFavorite).slice(0, 3);
      this.favoriteRoutes = routes.slice(0, 4);
    } catch {
      this.favoriteAddresses = [];
      this.favoriteRoutes = [];
    }
  }

  async useFavoriteRoute(route: FavoriteRoute): Promise<void> {
    const path = route.mode === 'courier' ? '/shipment-create' : route.mode === 'taxi' ? '/taxi-call' : '/tow-call';
    await this.router.navigate([path], {
      queryParams: {
        favoriteRouteId: route._id
      }
    });
  }

  async deleteFavoriteRoute(route: FavoriteRoute, event: Event): Promise<void> {
    event.stopPropagation();
    try {
      await firstValueFrom(this.addressBookService.deleteFavoriteRoute(route._id));
      this.favoriteRoutes = this.favoriteRoutes.filter((item) => item._id !== route._id);
      this.frequentRouteCount = Math.max(0, this.frequentRouteCount - 1);
      await this.alertService.success('Sik kullanilan rota kaldirildi.');
    } catch (error: any) {
      const message = error?.error?.message || 'Rota kaldirilamadi.';
      await this.alertService.error(message);
    }
  }

  async logout(): Promise<void> {
    const confirmed = await this.alertService.confirm({
      title: 'Cikis yapilsin mi?',
      text: 'Mevcut oturumunuz kapatilacak ve yeniden giris yapmaniz gerekecek.',
      confirmText: 'Cikis Yap',
      cancelText: 'Vazgec'
    });

    if (!confirmed) {
      return;
    }

    this.authService.logout(true);
  }

  async requestAccountDeletion(): Promise<void> {
    const confirmed = await this.alertService.confirm({
      title: 'Hesabimi sil',
      text: 'Bu surumde hesap silme talebi dogrudan uygulanmiyor. Once onemli bilgileriniz silinmez; sizi guvenli cikisa yönlendirecegiz.',
      confirmText: 'Anladim',
      cancelText: 'Vazgec'
    });

    if (!confirmed) {
      return;
    }

    await this.alertService.info(
      'Hesap silme talebiniz için destek ekibiyle iletisime gecebilirsiniz. Guvenlik için simdi oturumunuz kapatilacak.',
      'Bilgilendirme'
    );
    this.authService.logout(true);
  }

  get showCarrierApplicationPanel(): boolean {
    return !this.hasCarrierAccess;
  }

  get showCarrierApplicationStatus(): boolean {
    return this.latestCarrierApplication?.status === 'pending';
  }

  get carrierApplyCards(): Array<{ title: string; subtitle: string; route: string }> {
    return [
      {
        title: 'Moto Kurye Basvurusu',
        subtitle: 'Motorlu dagitim için gerekli bilgileri ve evraklari gönderin.',
        route: '/carrier-application/moto-courier'
      },
      {
        title: 'Arabali Kurye Basvurusu',
        subtitle: 'Arabali dagitim sürecine uygulama içinden baslayin.',
        route: '/carrier-application/car-courier'
      },
      {
        title: 'Taksici Basvurusu',
        subtitle: 'Taksi surucusu olarak basvuru ve evrak sürecini tamamlayin.',
        route: '/carrier-application/taxi'
      },
      {
        title: 'Cekici Basvurusu',
        subtitle: 'Yol yardim ve cekici operasyonu için kaydinizi gönderin.',
        route: '/carrier-application/tow'
      }
    ];
  }

  private applyRoleTexts(): void {
    if (!this.isCarrierContext) {
      this.accountRoleLabel = 'Musteri Hesabi';
      this.accountRoleDescription = 'Kurye, taksi ve cekici taleplerinizi yonetin; adreslerinizi ve destek kayitlarinizi buradan takip edin.';
      return;
    }

    if (this.currentMode === 'courier') {
      this.accountRoleLabel = `${this.authService.getCarrierRoleLabel(this.currentMode) || 'Kurye'} Hesabi`;
      this.accountRoleDescription = 'Teklifleri kabul edin, aktif kurye görevlerinizi ilerletin ve saha ayarlarinizi yonetin.';
      return;
    }

    if (this.currentMode === 'taxi') {
      this.accountRoleLabel = `${this.authService.getCarrierRoleLabel(this.currentMode) || 'Taksi Surucu'} Hesabi`;
      this.accountRoleDescription = 'Yolculuk tekliflerini yonetin, aktif çağrılari takip edin ve surucu ayarlarinizi buradan duzenleyin.';
      return;
    }

    this.accountRoleLabel = `${this.authService.getCarrierRoleLabel(this.currentMode) || 'Cekici'} Operasyon Hesabi`;
    this.accountRoleDescription = 'Yol yardim çağrılarini kabul edin, ekip durumunu yonetin ve aktif görevleri izleyin.';
  }
}

