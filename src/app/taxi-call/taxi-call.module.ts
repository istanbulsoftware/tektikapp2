import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { TaxiCallPageRoutingModule } from './taxi-call-routing.module';
import { TaxiCallPage } from './taxi-call.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, TaxiCallPageRoutingModule],
  declarations: [TaxiCallPage]
})
export class TaxiCallPageModule {}

