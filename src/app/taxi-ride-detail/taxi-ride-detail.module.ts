import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { TaxiRideDetailPageRoutingModule } from './taxi-ride-detail-routing.module';
import { TaxiRideDetailPage } from './taxi-ride-detail.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, TaxiRideDetailPageRoutingModule],
  declarations: [TaxiRideDetailPage]
})
export class TaxiRideDetailPageModule {}
