import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { CustomerNotificationsPage } from './customer-notifications.page';

const routes: Routes = [{ path: '', component: CustomerNotificationsPage }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class CustomerNotificationsPageRoutingModule {}
