import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from 'src/environments/environment';
import { AddressCreatePayload, AddressUpdatePayload, FavoriteRoute, FavoriteRouteTrackPayload, UserAddress } from '../models/address.models';
import { map } from 'rxjs/operators';

@Injectable({ providedIn: 'root' })
export class AddressBookService {
  private readonly apiBaseUrl = environment.apiBaseUrl;

  constructor(private readonly http: HttpClient) {}

  getAddresses() {
    return this.http.get<UserAddress[]>(`${this.apiBaseUrl}/auth/addresses`);
  }

  getSharedAddresses() {
    return this.getAddresses().pipe(
      map((items) =>
        [...items].sort((left, right) => {
          if (!!left.isFavorite !== !!right.isFavorite) {
            return left.isFavorite ? -1 : 1;
          }

          const leftLabel = left.label.toLocaleLowerCase('tr-TR');
          const rightLabel = right.label.toLocaleLowerCase('tr-TR');
          return leftLabel.localeCompare(rightLabel, 'tr');
        })
      )
    );
  }

  createAddress(payload: AddressCreatePayload) {
    return this.http.post<UserAddress>(`${this.apiBaseUrl}/auth/addresses`, payload);
  }

  updateAddress(addressId: string, payload: AddressUpdatePayload) {
    return this.http.patch<UserAddress>(`${this.apiBaseUrl}/auth/addresses/${addressId}`, payload);
  }

  deleteAddress(addressId: string) {
    return this.http.delete<void>(`${this.apiBaseUrl}/auth/addresses/${addressId}`);
  }

  getFavoriteRoutes() {
    return this.http.get<FavoriteRoute[]>(`${this.apiBaseUrl}/auth/favorite-routes`);
  }

  trackFavoriteRoute(payload: FavoriteRouteTrackPayload) {
    return this.http.post<void>(`${this.apiBaseUrl}/auth/favorite-routes/track`, payload);
  }

  deleteFavoriteRoute(routeId: string) {
    return this.http.delete<void>(`${this.apiBaseUrl}/auth/favorite-routes/${routeId}`);
  }
}
