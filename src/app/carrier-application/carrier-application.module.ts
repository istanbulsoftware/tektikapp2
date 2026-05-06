import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { CarrierApplicationPageRoutingModule } from './carrier-application-routing.module';
import { CarrierApplicationPage } from './carrier-application.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, CarrierApplicationPageRoutingModule],
  declarations: [CarrierApplicationPage]
})
export class CarrierApplicationPageModule {}
