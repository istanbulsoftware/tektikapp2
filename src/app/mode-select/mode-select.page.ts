import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AppMode } from '../core/models/app-mode.models';
import { ActiveOperationsService } from '../core/services/active-operations.service';
import { AuthService } from '../core/services/auth.service';
import { ModeService } from '../core/services/mode.service';
import { GoogleMapsLoaderService } from '../shared/google-maps-loader.service';
import { environment } from 'src/environments/environment';

@Component({
  selector: 'app-mode-select',
  templateUrl: './mode-select.page.html',
  styleUrls: ['./mode-select.page.scss'],
  standalone: false,
})
export class ModeSelectPage implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('mapRef') mapRef?: ElementRef<HTMLDivElement>;

  selectedMode: AppMode;
  currentSlideIndex = 0;
  brandLogoUrl = '';
  private slideTimer: ReturnType<typeof setInterval> | null = null;
  private brandLogoAttempted = false;
  private isViewReady = false;
  private mapInstance: any;
  private currentLocationMarker: any;

  promoSlides: Array<{
    title: string;
    description: string;
    badge: string;
    img: string;
  }> = [
    {
      title: 'Tek panelden hızlı işlem',
      description: 'Kurye, taksi ve yol yardim akislarina tek ekrandan hızlı sekilde gecin.',
      badge: 'Hızlı Gecis',
      img: 'courier.png',
    },
    {
      title: 'Canli konum ve akilli yönlendirme',
      description: 'Harita destekli secimler ile taleplerinizi daha hızlı ve daha dogru olusturun.',
      badge: 'Harita Destegi',
      img: 'taxi.png',
    },
    {
      title: 'Ihtiyaca gore dogru mod',
      description: 'Farkli operasyon tipleri için uygun akis ekranina aninda devam edin.',
      badge: 'Esnek Kullanim',
      img: 'tow.png',
    },
  ];

  modeCards: Array<{
    mode: AppMode;
    title: string;
    subtitle: string;
    badge: string;
    img: string;
  }> = [
    {
      mode: 'courier',
      title: 'Kurye Modu',
      subtitle: 'Gönderi olustur, adresleri yonet ve tum süreci takip et.',
      badge: 'Kurye',
      img: 'courier.png',
    },
    {
      mode: 'taxi',
      title: 'Taksi Modu',
      subtitle: 'Yolculuk planla, surucuyu izle ve anlık bildirim al.',
      badge: 'Taksi',
      img: 'taxi.png',
    },
    {
      mode: 'tow',
      title: 'Yol Yardim Modu',
      subtitle: 'Araç yol yardim taleplerini ac, uygun ekiplerle hızlı esles.',
      badge: 'Yol Yardim',
      img: 'tow.png',
    },
  ];

  constructor(
    private readonly route: ActivatedRoute,
    private readonly activeOperationsService: ActiveOperationsService,
    private readonly authService: AuthService,
    private readonly modeService: ModeService,
    private readonly router: Router,
    private readonly mapsLoader: GoogleMapsLoaderService,
    private readonly http: HttpClient
  ) {
    this.selectedMode = this.modeService.currentMode;
  }

  ngOnInit(): void {
    this.startSlider();
  }

  async ngAfterViewInit(): Promise<void> {
    this.isViewReady = true;
    await this.tryLoadBrandLogo();
    await this.initializeBackgroundMap();
  }

  async ionViewWillEnter(): Promise<void> {
    await this.authService.loadMe();
    if (this.authService.isCarrierAccountUser()) {
      this.modeService.setMode(this.authService.getPrimaryCarrierMode() ?? 'courier');
      await this.router.navigateByUrl('/tabs/carrier-workbench', { replaceUrl: true });
      return;
    }
  }

  ngOnDestroy(): void {
    this.stopSlider();
  }

  async selectMode(mode: AppMode): Promise<void> {
    this.selectedMode = mode;
    this.modeService.setMode(mode);
    await this.authService.loadMe();
    const isCarrier = this.authService.shouldUseCarrierExperience(mode);
    await this.router.navigateByUrl(this.modeService.getPrimaryTabRoute(mode, { isCarrier }));
  }

  goToSlide(index: number): void {
    this.currentSlideIndex = index;
    this.restartSlider();
  }

  private startSlider(): void {
    this.stopSlider();
    this.slideTimer = setInterval(() => {
      this.currentSlideIndex = (this.currentSlideIndex + 1) % this.promoSlides.length;
    }, 3500);
  }

  private restartSlider(): void {
    this.startSlider();
  }

  private stopSlider(): void {
    if (this.slideTimer) {
      clearInterval(this.slideTimer);
      this.slideTimer = null;
    }
  }

  private async tryLoadBrandLogo(): Promise<void> {
    if (this.brandLogoAttempted) {
      return;
    }
    this.brandLogoAttempted = true;

    const endpoints = [`${environment.apiBaseUrl}/website-settings/public`];

    for (const url of endpoints) {
      try {
        const data = await firstValueFrom(this.http.get<any>(url));
        const logoCandidate =
          data?.logoUrl ||
          data?.logo ||
          data?.branding?.logoUrl ||
          data?.assets?.logoUrl ||
          '';
        if (logoCandidate && typeof logoCandidate === 'string') {
          this.brandLogoUrl = this.resolveAssetUrl(logoCandidate);
          return;
        }
      } catch {
        // try next endpoint
      }
    }
  }

  private resolveAssetUrl(path: string): string {
    if (!path) {
      return '';
    }
    if (/^https?:\/\//i.test(path)) {
      return path;
    }
    const normalizedBase = environment.apiBaseUrl.replace(/\/api\/?$/, '');
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${normalizedBase}${normalizedPath}`;
  }

  private async initializeBackgroundMap(): Promise<void> {
    if (!this.isViewReady || !this.mapRef?.nativeElement || !environment.googleMapsApiKey) {
      return;
    }

    try {
      await this.mapsLoader.load(environment.googleMapsApiKey);
      const maps = window.google.maps;
      const center = await this.getCurrentPosition() ?? { lat: 41.0082, lng: 28.9784 };

      if (!this.mapInstance) {
        this.mapInstance = new maps.Map(this.mapRef.nativeElement, {
          center,
          zoom: 12,
          disableDefaultUI: true,
          zoomControl: false,
          gestureHandling: 'none',
          draggable: false,
          clickableIcons: false,
          styles: [
            { featureType: 'poi', stylers: [{ visibility: 'off' }] },
            { featureType: 'transit', stylers: [{ visibility: 'off' }] },
            { featureType: 'road', elementType: 'geometry', stylers: [{ saturation: -28 }, { lightness: 10 }] },
            { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#b9dfff' }] }
          ]
        });
      } else {
        this.mapInstance.setCenter(center);
      }

      if (!this.currentLocationMarker) {
        this.currentLocationMarker = new maps.Marker({
          position: center,
          map: this.mapInstance,
          title: 'Konumunuz',
          icon: {
            url:
              'data:image/svg+xml;charset=UTF-8,' +
              encodeURIComponent(`
                <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
                  <defs>
                    <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%">
                      <feDropShadow dx="0" dy="6" stdDeviation="5" flood-color="rgba(18, 34, 70, 0.35)"/>
                    </filter>
                  </defs>
                  <g filter="url(#shadow)">
                    <path d="M32 6c-9.94 0-18 8.06-18 18 0 12.93 14.93 28.43 17.16 30.67a1.2 1.2 0 0 0 1.68 0C35.07 52.43 50 36.93 50 24 50 14.06 41.94 6 32 6Z" fill="#ffffff"/>
                    <path d="M32 10c-7.73 0-14 6.27-14 14 0 9.43 9.82 21.26 14 25.76 4.18-4.5 14-16.33 14-25.76 0-7.73-6.27-14-14-14Z" fill="#59a7ff"/>
                    <circle cx="32" cy="24" r="6.5" fill="#ffffff"/>
                  </g>
                </svg>
              `),
            scaledSize: new maps.Size(56, 56),
            anchor: new maps.Point(28, 50),
          },
          zIndex: 10,
        });
      } else {
        this.currentLocationMarker.setPosition(center);
        this.currentLocationMarker.setMap(this.mapInstance);
      }
    } catch {
      // no-op
    }
  }

  private getCurrentPosition(): Promise<{ lat: number; lng: number } | null> {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve(null);
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (position) => {
          resolve({
            lat: position.coords.latitude,
            lng: position.coords.longitude
          });
        },
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 15000 }
      );
    });
  }
}

