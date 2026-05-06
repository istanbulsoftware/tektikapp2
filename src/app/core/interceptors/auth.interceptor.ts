import { Injectable } from '@angular/core';
import {
  HttpErrorResponse,
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest
} from '@angular/common/http';
import { Observable, from, throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { environment } from 'src/environments/environment';
import { AuthService } from '../services/auth.service';

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  constructor(private readonly authService: AuthService) {}

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const token = this.authService.getAccessToken();
    const isApiCall = req.url.startsWith(environment.apiBaseUrl);
    const isRefreshCall = req.url.includes('/auth/refresh');
    const isAuthEntryCall = req.url.includes('/auth/login') || req.url.includes('/auth/register');

    if (!isApiCall || isRefreshCall || isAuthEntryCall) {
      return next.handle(req);
    }

    const authReq = token ? req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`
      }
    }) : req;

    return next.handle(authReq).pipe(
      catchError((error: unknown) => {
        const httpError = error as HttpErrorResponse;
        if (httpError.status !== 401) {
          return throwError(() => error);
        }

        return from(this.authService.refreshAccessToken()).pipe(
          switchMap((newToken) => {
            if (!newToken) {
              this.authService.logout();
              return throwError(() => error);
            }

            const retryReq = req.clone({
              setHeaders: {
                Authorization: `Bearer ${newToken}`
              }
            });

            return next.handle(retryReq);
          }),
          catchError((refreshError) => {
            this.authService.logout();
            return throwError(() => refreshError);
          })
        );
      })
    );
  }
}
