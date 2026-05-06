import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { TaxiRidesPageRoutingModule } from './taxi-rides-routing.module';
import { TaxiRidesPage } from './taxi-rides.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, TaxiRidesPageRoutingModule],
  declarations: [TaxiRidesPage]
})
export class TaxiRidesPageModule {}

