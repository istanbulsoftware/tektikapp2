import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { CustomerNotificationsPageRoutingModule } from './customer-notifications-routing.module';
import { CustomerNotificationsPage } from './customer-notifications.page';

@NgModule({
  imports: [CommonModule, IonicModule, CustomerNotificationsPageRoutingModule],
  declarations: [CustomerNotificationsPage]
})
export class CustomerNotificationsPageModule {}
