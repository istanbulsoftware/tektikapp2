import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';

import { ShipmentCreatePageRoutingModule } from './shipment-create-routing.module';
import { ShipmentCreatePage } from './shipment-create.page';
import { AddressPickerModalComponent } from './address-picker-modal.component';
import { ShipmentLocationsPage } from './shipment-locations.page';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    ShipmentCreatePageRoutingModule
  ],
  declarations: [ShipmentCreatePage, AddressPickerModalComponent, ShipmentLocationsPage]
})
export class ShipmentCreatePageModule {}
