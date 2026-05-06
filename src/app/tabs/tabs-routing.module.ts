import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { TabsPage } from './tabs.page';
import { AuthGuard } from '../core/guards/auth.guard';

const routes: Routes = [
  {
    path: '',
    component: TabsPage,
    children: [
      {
        path: 'tab1',
        redirectTo: '/mode-select',
        pathMatch: 'full'
      },
      {
        path: 'courier-create',
        canActivate: [AuthGuard],
        loadChildren: () => import('../shipment-create/shipment-create.module').then(m => m.ShipmentCreatePageModule)
      },
      {
        path: 'carrier-workbench',
        canActivate: [AuthGuard],
        loadChildren: () => import('../carrier-workbench/carrier-workbench.module').then(m => m.CarrierWorkbenchPageModule)
      },
      {
        path: 'carrier-jobs',
        canActivate: [AuthGuard],
        loadChildren: () => import('../carrier-jobs/carrier-jobs.module').then(m => m.CarrierJobsPageModule)
      },
      {
        path: 'courier-shipments',
        canActivate: [AuthGuard],
        loadChildren: () => import('../shipments/shipments.module').then(m => m.ShipmentsPageModule)
      },
      {
        path: 'taxi-call',
        canActivate: [AuthGuard],
        loadChildren: () => import('../taxi-call/taxi-call.module').then(m => m.TaxiCallPageModule)
      },
      {
        path: 'taxi-rides',
        canActivate: [AuthGuard],
        loadChildren: () => import('../taxi-rides/taxi-rides.module').then(m => m.TaxiRidesPageModule)
      },
      {
        path: 'tow-call',
        canActivate: [AuthGuard],
        loadChildren: () => import('../tow-call/tow-call.module').then(m => m.TowCallPageModule)
      },
      {
        path: 'tow-requests',
        canActivate: [AuthGuard],
        loadChildren: () => import('../tow-requests/tow-requests.module').then(m => m.TowRequestsPageModule)
      },
      {
        path: 'carrier-pool',
        canActivate: [AuthGuard],
        loadChildren: () => import('../notifications/notifications.module').then(m => m.NotificationsPageModule)
      },
      {
        path: 'courier-notifications',
        redirectTo: '/tabs/carrier-pool',
        pathMatch: 'full'
      },
      {
        path: 'customer-notifications',
        canActivate: [AuthGuard],
        loadChildren: () => import('../customer-notifications/customer-notifications.module').then(m => m.CustomerNotificationsPageModule)
      },
      {
        path: 'account',
        canActivate: [AuthGuard],
        loadChildren: () => import('../account/account.module').then(m => m.AccountPageModule)
      },
      {
        path: 'support',
        canActivate: [AuthGuard],
        loadChildren: () => import('../support-center/support-center.module').then(m => m.SupportCenterPageModule)
      },
      {
        path: 'support/:id',
        canActivate: [AuthGuard],
        loadChildren: () => import('../support-detail/support-detail.module').then(m => m.SupportDetailPageModule)
      },
      {
        path: 'chat',
        canActivate: [AuthGuard],
        loadChildren: () => import('../chat-center/chat-center.module').then(m => m.ChatCenterPageModule)
      },
      {
        path: 'chat/:conversationId',
        canActivate: [AuthGuard],
        loadChildren: () => import('../chat-thread/chat-thread.module').then(m => m.ChatThreadPageModule)
      },
      {
        path: 'chat-thread/:conversationId',
        canActivate: [AuthGuard],
        loadChildren: () => import('../chat-thread/chat-thread.module').then(m => m.ChatThreadPageModule)
      },
      {
        path: '',
        redirectTo: 'courier-create',
        pathMatch: 'full'
      }
    ]
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
})
export class TabsPageRoutingModule {}
