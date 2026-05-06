import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Subject, firstValueFrom, Subscription } from 'rxjs';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import {
  PushNotificationSchema,
  PushNotifications,
  Token
} from '@capacitor/push-notifications';
import { environment } from 'src/environments/environment';
import {
  CarrierAvailabilityStatus,
  CarrierMode,
  CarrierPresenceResponse
} from '../models/auth.models';
import { AuthService } from './auth.service';
import { ModeService } from './mode.service';
import { AlertService } from './alert.service';
import { RealtimeDispatchService } from './realtime-dispatch.service';
import { NotificationDeeplinkService } from './notification-deeplink.service';

type CarrierPresencePayload = Partial<{
  availabilityStatus: CarrierAvailabilityStatus;
  activeCarrierMode: CarrierMode | null;
  liveLocation: { lat: number; lng: number } | null;
  pushToken: string | null;
  pushPlatform: 'android' | 'ios' | 'web' | null;
}>;

@Injectable({ providedIn: 'root' })
export class CarrierPresenceService {
  private readonly apiBaseUrl = environment.apiBaseUrl;
  private readonly presence$ = new BehaviorSubject<CarrierPresenceResponse | null>(null);
  private readonly pushMessage$ = new Subject<void>();
  private readonly isNative = Capacitor.isNativePlatform();
  private initialized = false;
  private pushRegistered = false;
  private modeSubscription?: Subscription;
  private locationTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly http: HttpClient,
    private readonly authService: AuthService,
    private readonly modeService: ModeService,
    private readonly alertService: AlertService,
    private readonly realtimeDispatchService: RealtimeDispatchService,
    private readonly notificationDeeplinkService: NotificationDeeplinkService
  ) {}

  get presenceChanges() {
    return this.presence$.asObservable();
  }

  get currentPresence(): CarrierPresenceResponse | null {
    return this.presence$.value;
  }

  get pushMessages() {
    return this.pushMessage$.asObservable();
  }

  async initialize(): Promise<void> {
    if (this.initialized || !this.authService.isAuthenticated()) {
      return;
    }

    this.initialized = true;
    await this.loadPresence();
    await this.updatePresence({ activeCarrierMode: this.modeService.currentMode });
    await this.registerForPushNotifications();
    await this.syncLiveLocation();
    if (this.currentPresence?.availabilityStatus === 'available') {
      this.startLocationSync();
    }

    this.modeSubscription = this.modeService.modeChanges.subscribe((mode) => {
      void this.updatePresence({ activeCarrierMode: mode });
      this.realtimeDispatchService.subscribeMode(mode);
    });
  }

  async loadPresence(): Promise<CarrierPresenceResponse | null> {
    if (!this.authService.isAuthenticated()) {
      this.presence$.next(null);
      return null;
    }

    const response = await firstValueFrom(
      this.http.get<CarrierPresenceResponse>(`${this.apiBaseUrl}/auth/carrier-presence`)
    );
    this.presence$.next(response);
    return response;
  }

  async setAvailabilityStatus(status: CarrierAvailabilityStatus): Promise<CarrierPresenceResponse> {
    const response = await this.updatePresence({ availabilityStatus: status });
    if (status === 'available') {
      await this.syncLiveLocation();
      this.startLocationSync();
    } else {
      this.stopLocationSync();
    }
    return response;
  }

  async syncLiveLocation(): Promise<void> {
    if (!this.authService.isAuthenticated()) {
      return;
    }

    const presence = this.currentPresence;
    if (presence?.availabilityStatus && presence.availabilityStatus !== 'available') {
      return;
    }

    try {
      if (!this.isNative && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        const coords = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 15000
          });
        });

        await this.updatePresence({
          liveLocation: {
            lat: coords.coords.latitude,
            lng: coords.coords.longitude
          }
        });
        return;
      }

      const permissions = await Geolocation.checkPermissions();
      const locationPermission =
        permissions.location === 'granted' || permissions.coarseLocation === 'granted'
          ? permissions
          : await Geolocation.requestPermissions();

      if (locationPermission.location !== 'granted' && locationPermission.coarseLocation !== 'granted') {
        return;
      }

      const coords = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 15000
      });

      await this.updatePresence({
        liveLocation: {
          lat: coords.coords.latitude,
          lng: coords.coords.longitude
        }
      });
    } catch {
      // Silent fail to avoid blocking the app on devices without permission.
    }
  }

  private async updatePresence(payload: CarrierPresencePayload): Promise<CarrierPresenceResponse> {
    const response = await firstValueFrom(
      this.http.patch<CarrierPresenceResponse>(`${this.apiBaseUrl}/auth/carrier-presence`, payload)
    );
    this.presence$.next(response);
    return response;
  }

  private async registerForPushNotifications(): Promise<void> {
    if (!this.isNative || this.pushRegistered) {
      return;
    }

    try {
      const permission = await PushNotifications.checkPermissions();
      const granted =
        permission.receive === 'granted'
          ? permission
          : await PushNotifications.requestPermissions();

      if (granted.receive !== 'granted') {
        return;
      }

      PushNotifications.addListener('registration', (token: Token) => {
        this.pushRegistered = true;
        void this.updatePresence({
          pushToken: token.value,
          pushPlatform: Capacitor.getPlatform() === 'ios' ? 'ios' : 'android'
        });
      });

      PushNotifications.addListener('registrationError', () => {
        this.pushRegistered = false;
      });

      PushNotifications.addListener('pushNotificationReceived', (notification: PushNotificationSchema) => {
        this.pushMessage$.next();
        const title = notification.title?.trim();
        const body = notification.body?.trim();
        if (title || body) {
          void this.alertService.success(body || 'Yeni bir taşıyıcı bildirimi aldiniz.', title || 'Yeni Teklif');
        }
      });

      PushNotifications.addListener('pushNotificationActionPerformed', (event) => {
        this.pushMessage$.next();
        void this.notificationDeeplinkService.handlePayload(event.notification.data);
      });

      await PushNotifications.register();
    } catch {
      this.pushRegistered = false;
    }
  }

  private startLocationSync(): void {
    if (this.locationTimer) {
      return;
    }

    this.locationTimer = setInterval(() => {
      void this.syncLiveLocation();
    }, 30000);
  }

  private stopLocationSync(): void {
    if (this.locationTimer) {
      clearInterval(this.locationTimer);
      this.locationTimer = null;
    }
  }
}

