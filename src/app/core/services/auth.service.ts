import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { environment } from 'src/environments/environment';
import { AuthResponse, AuthUser, CarrierMode, CarrierProfile, LoginPayload, MeResponse, RefreshResponse, RegisterPayload, UpdateProfilePayload, UserRole } from '../models/auth.models';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly apiBaseUrl = environment.apiBaseUrl;
  private readonly accessTokenKey = 'kurye_access_token';
  private readonly refreshTokenKey = 'kurye_refresh_token';
  private readonly selectedRoleKey = 'kurye_selected_role';
  private readonly authState$ = new BehaviorSubject<boolean>(false);
  private readonly meState$ = new BehaviorSubject<MeResponse | null>(null);
  private refreshInFlight: Promise<string | null> | null = null;

  constructor(
    private readonly http: HttpClient,
    private readonly router: Router
  ) {}

  register(payload: RegisterPayload) {
    return this.http.post<AuthResponse>(`${this.apiBaseUrl}/auth/register`, payload);
  }

  login(payload: LoginPayload) {
    return this.http.post<AuthResponse>(`${this.apiBaseUrl}/auth/login`, payload);
  }

  getMe() {
    return this.http.get<MeResponse>(`${this.apiBaseUrl}/auth/me`);
  }

  get meChanges() {
    return this.meState$.asObservable();
  }

  get currentMe(): MeResponse | null {
    return this.meState$.value;
  }

  updateProfile(payload: UpdateProfilePayload) {
    return this.http.patch<AuthUser>(`${this.apiBaseUrl}/auth/profile`, payload);
  }

  persistSession(response: AuthResponse): void {
    localStorage.setItem(this.accessTokenKey, response.tokens.accessToken);
    localStorage.setItem(this.refreshTokenKey, response.tokens.refreshToken);
    this.authState$.next(true);
  }

  clearSession(): void {
    localStorage.removeItem(this.accessTokenKey);
    localStorage.removeItem(this.refreshTokenKey);
    this.authState$.next(false);
    this.meState$.next(null);
  }

  getAccessToken(): string | null {
    return localStorage.getItem(this.accessTokenKey);
  }

  getRefreshToken(): string | null {
    return localStorage.getItem(this.refreshTokenKey);
  }

  setAccessToken(token: string): void {
    localStorage.setItem(this.accessTokenKey, token);
    this.authState$.next(true);
  }

  isAuthenticated(): boolean {
    return !!this.getAccessToken();
  }

  getAuthState() {
    return this.authState$.asObservable();
  }

  async initializeAuth(): Promise<boolean> {
    const accessToken = this.getAccessToken();
    if (accessToken && !this.isTokenExpired(accessToken)) {
      this.authState$.next(true);
      void this.loadMe();
      return true;
    }

    const refreshed = await this.refreshAccessToken();
    return !!refreshed;
  }

  async refreshAccessToken(): Promise<string | null> {
    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    const run = async (): Promise<string | null> => {
      const refreshToken = this.getRefreshToken();
      if (!refreshToken) {
        this.clearSession();
        return null;
      }

      try {
        const response = await firstValueFrom(
          this.http.post<RefreshResponse>(`${this.apiBaseUrl}/auth/refresh`, { refreshToken })
        );
        this.setAccessToken(response.accessToken);
        return response.accessToken;
      } catch {
        this.clearSession();
        return null;
      }
    };

    this.refreshInFlight = run();
    const token = await this.refreshInFlight;
    this.refreshInFlight = null;
    return token;
  }

  logout(redirect = true): void {
    this.clearSession();
    if (redirect) {
      this.router.navigateByUrl('/login');
    }
  }

  setSelectedRole(role: UserRole): void {
    localStorage.setItem(this.selectedRoleKey, role);
  }

  getSelectedRole(): UserRole {
    const stored = localStorage.getItem(this.selectedRoleKey) as UserRole | null;
    if (!stored) {
      return 'normal';
    }
    return stored;
  }

  mapRegisterTypeToRole(registerTypeId: string): UserRole {
    if (registerTypeId === 'courier') {
      return 'car-courier';
    }
    if (registerTypeId === 'carrier') {
      return 'motor-courier';
    }
    if (registerTypeId === 'business') {
      return 'business';
    }
    if (registerTypeId === 'restaurant') {
      return 'restaurant';
    }
    return 'normal';
  }

  async loadMe(force = false): Promise<MeResponse | null> {
    if (!this.isAuthenticated()) {
      this.meState$.next(null);
      return null;
    }

    if (!force && this.meState$.value) {
      return this.meState$.value;
    }

    try {
      const response = await firstValueFrom(this.getMe());
      this.meState$.next(response);
      return response;
    } catch {
      return this.meState$.value;
    }
  }

  supportsCarrierMode(mode: CarrierMode): boolean {
    return this.getCarrierProfilesForMode(mode).length > 0;
  }

  isCarrierAccountUser(): boolean {
    const user = this.currentMe?.user;
    if (!user) {
      return false;
    }

    return user.role === 'motor-courier' || user.role === 'car-courier' || !!user.hasCarrierAccess;
  }

  isSingleCarrierUser(): boolean {
    return (this.currentMe?.user.hasCarrierAccess ?? false) && this.getApprovedCarrierModes().length === 1;
  }

  getPrimaryCarrierMode(): CarrierMode | null {
    return this.getApprovedCarrierModes()[0] ?? null;
  }

  getPrimaryCarrierProfile(): CarrierProfile | null {
    const primaryMode = this.getPrimaryCarrierMode();
    if (!primaryMode) {
      return null;
    }
    return this.getCarrierProfilesForMode(primaryMode)[0] ?? null;
  }

  getCarrierProfilesForMode(mode: CarrierMode): CarrierProfile[] {
    return (this.currentMe?.user.carrierProfiles ?? []).filter((profile) => profile.mode === mode);
  }

  shouldUseCarrierExperience(mode: CarrierMode): boolean {
    return this.isSingleCarrierUser() && this.getPrimaryCarrierProfile()?.mode === mode;
  }

  getCarrierRoleLabel(mode?: CarrierMode | null): string {
    const targetMode = mode ?? this.getPrimaryCarrierMode();
    if (!targetMode) {
      return '';
    }

    const exactProfile = this.getCarrierProfilesForMode(targetMode)[0];
    if (exactProfile?.roleLabel) {
      return exactProfile.roleLabel;
    }

    if (targetMode === 'taxi') return 'Taksici';
    if (targetMode === 'tow') return 'Cekici';
    return 'Kurye';
  }

  private getApprovedCarrierModes(): CarrierMode[] {
    const profiles = this.currentMe?.user.carrierProfiles ?? [];
    return Array.from(new Set(profiles.map((profile) => profile.mode)));
  }

  private isTokenExpired(token: string): boolean {
    try {
      const payloadBase64 = token.split('.')[1];
      if (!payloadBase64) {
        return true;
      }
      const payloadJson = atob(payloadBase64.replace(/-/g, '+').replace(/_/g, '/'));
      const payload = JSON.parse(payloadJson) as { exp?: number };
      if (!payload.exp) {
        return true;
      }
      const now = Math.floor(Date.now() / 1000);
      return payload.exp <= now;
    } catch {
      return true;
    }
  }
}
