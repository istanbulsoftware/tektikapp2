import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { environment } from 'src/environments/environment';
import { AuthService } from './auth.service';
import { ModeService } from './mode.service';
import { AppMode } from '../models/app-mode.models';

type DispatchRealtimeEvent =
  | { type: 'offer'; payload: { offerId: string; mode: AppMode; operationType: string; operationId: string } }
  | { type: 'offer-update'; payload: { offerId: string; mode: AppMode; status: string } }
  | {
      type: 'operation-update';
      payload: {
        customerId: string;
        operationType: 'shipment' | 'taxi_ride' | 'tow_request';
        operationId: string;
        status: string;
        dispatchStatus?: 'searching' | 'unavailable' | 'assigned';
        assignedCarrierName?: string | null;
      };
    };

@Injectable({ providedIn: 'root' })
export class RealtimeDispatchService {
  private socket: Socket | null = null;
  private readonly events$ = new Subject<DispatchRealtimeEvent>();
  private activeMode: AppMode | null = null;
  private readonly connectionState$ = new BehaviorSubject<'connecting' | 'connected' | 'disconnected'>('disconnected');
  private readonly offerSound = new Audio('assets/new.mp3');
  private lastOfferSoundAt = 0;

  constructor(
    private readonly authService: AuthService,
    private readonly modeService: ModeService
  ) {
    this.offerSound.preload = 'auto';
  }

  get eventStream() {
    return this.events$.asObservable();
  }

  get connectionStateChanges() {
    return this.connectionState$.asObservable();
  }

  get isConnected(): boolean {
    return this.connectionState$.value === 'connected';
  }

  initialize(): void {
    if (this.socket || !this.authService.isAuthenticated()) {
      return;
    }

    const accessToken = this.authService.getAccessToken();
    if (!accessToken) {
      return;
    }

    const socketBaseUrl = environment.apiBaseUrl.replace(/\/api$/, '');
    this.connectionState$.next('connecting');
    this.socket = io(socketBaseUrl, {
      transports: ['websocket'],
      autoConnect: true,
      auth: {
        token: accessToken
      }
    });

    this.socket.on('connect', () => {
      this.subscribeMode(this.modeService.currentMode);
      this.connectionState$.next('connected');
    });

    this.socket.on('disconnect', () => {
      this.connectionState$.next('disconnected');
    });

    this.socket.on('dispatch:offer', (payload) => {
      console.info('[socket:test] dispatch:offer', payload);
      this.playNewOfferSound();
      this.events$.next({ type: 'offer', payload });
    });

    this.socket.on('dispatch:offer:update', (payload) => {
      console.info('[socket:test] dispatch:offer:update', payload);
      this.events$.next({ type: 'offer-update', payload });
    });

    this.socket.on('operation:update', (payload) => {
      this.events$.next({ type: 'operation-update', payload });
    });
  }

  subscribeMode(mode: AppMode): void {
    if (!this.socket) {
      this.activeMode = mode;
      return;
    }

    if (this.activeMode && this.activeMode !== mode) {
      this.socket.emit('dispatch:unsubscribe', this.activeMode);
    }

    this.activeMode = mode;
    this.socket.emit('dispatch:subscribe', mode);
  }

  disconnect(): void {
    if (!this.socket) {
      return;
    }

    this.socket.disconnect();
    this.socket = null;
    this.activeMode = null;
    this.connectionState$.next('disconnected');
  }

  private playNewOfferSound(): void {
    const now = Date.now();
    if (now - this.lastOfferSoundAt < 1500) {
      return;
    }
    this.lastOfferSoundAt = now;

    try {
      this.offerSound.currentTime = 0;
      void this.offerSound.play().catch(() => undefined);
    } catch {
      // no-op
    }
  }
}
