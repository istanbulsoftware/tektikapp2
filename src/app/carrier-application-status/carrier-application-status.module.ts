import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { CarrierApplicationStatusPageRoutingModule } from './carrier-application-status-routing.module';
import { CarrierApplicationStatusPage } from './carrier-application-status.page';

@NgModule({
  imports: [CommonModule, IonicModule, CarrierApplicationStatusPageRoutingModule],
  declarations: [CarrierApplicationStatusPage]
})
export class CarrierApplicationStatusPageModule {}
