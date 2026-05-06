import { NgModule } from '@angular/core';
import { PreloadAllModules, RouterModule, Routes } from '@angular/router';
import { AuthGuard } from './core/guards/auth.guard';

const routes: Routes = [
  {
    path: 'welcome',
    loadChildren: () => import('./welcome/welcome.module').then(m => m.WelcomePageModule)
  },
  {
    path: 'shipment-create',
    canActivate: [AuthGuard],
    loadChildren: () => import('./shipment-create/shipment-create.module').then(m => m.ShipmentCreatePageModule)
  },
  {
    path: 'register-type',
    loadChildren: () => import('./register-type/register-type.module').then(m => m.RegisterTypePageModule)
  },
  {
    path: 'register',
    loadChildren: () => import('./register/register.module').then(m => m.RegisterPageModule)
  },
  {
    path: 'login',
    loadChildren: () => import('./login/login.module').then(m => m.LoginPageModule)
  },
  {
    path: 'payment',
    canActivate: [AuthGuard],
    loadChildren: () => import('./payment/payment.module').then(m => m.PaymentPageModule)
  },
  {
    path: 'carrier-application',
    canActivate: [AuthGuard],
    loadChildren: () => import('./carrier-application/carrier-application.module').then(m => m.CarrierApplicationPageModule)
  },
  {
    path: 'carrier-application-status',
    canActivate: [AuthGuard],
    loadChildren: () => import('./carrier-application-status/carrier-application-status.module').then(m => m.CarrierApplicationStatusPageModule)
  },
  {
    path: 'shipments',
    canActivate: [AuthGuard],
    loadChildren: () => import('./shipments/shipments.module').then(m => m.ShipmentsPageModule)
  },
  {
    path: 'account',
    canActivate: [AuthGuard],
    loadChildren: () => import('./account/account.module').then(m => m.AccountPageModule)
  },
  {
    path: 'contract-detail',
    canActivate: [AuthGuard],
    loadChildren: () => import('./contract-detail/contract-detail.module').then(m => m.ContractDetailPageModule)
  },
  {
    path: 'shipment-map-track',
    canActivate: [AuthGuard],
    loadChildren: () => import('./shipment-map-track/shipment-map-track.module').then(m => m.ShipmentMapTrackPageModule)
  },
  {
    path: 'shipment-detail',
    canActivate: [AuthGuard],
    loadChildren: () => import('./shipment-detail/shipment-detail.module').then(m => m.ShipmentDetailPageModule)
  },
  {
    path: 'pool-job-detail',
    canActivate: [AuthGuard],
    loadChildren: () => import('./pool-job-detail/pool-job-detail.module').then(m => m.PoolJobDetailPageModule)
  },
  {
    path: 'taxi-ride-detail',
    canActivate: [AuthGuard],
    loadChildren: () => import('./taxi-ride-detail/taxi-ride-detail.module').then(m => m.TaxiRideDetailPageModule)
  },
  {
    path: 'tow-request-detail',
    canActivate: [AuthGuard],
    loadChildren: () => import('./tow-request-detail/tow-request-detail.module').then(m => m.TowRequestDetailPageModule)
  },
  {
    path: 'operation-search',
    canActivate: [AuthGuard],
    loadChildren: () => import('./operation-search/operation-search.module').then(m => m.OperationSearchPageModule)
  },
  {
    path: 'active-operations',
    canActivate: [AuthGuard],
    loadChildren: () => import('./active-operations/active-operations.module').then(m => m.ActiveOperationsPageModule)
  },
  {
    path: 'mode-select',
    loadChildren: () => import('./mode-select/mode-select.module').then(m => m.ModeSelectPageModule)
  },
  {
    path: 'tabs',
    loadChildren: () => import('./tabs/tabs.module').then(m => m.TabsPageModule)
  },
  {
    path: '',
    redirectTo: '/mode-select',
    pathMatch: 'full'
  }
];
@NgModule({
  imports: [
    RouterModule.forRoot(routes, { preloadingStrategy: PreloadAllModules })
  ],
  exports: [RouterModule]
})
export class AppRoutingModule {}
