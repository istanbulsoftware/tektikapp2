import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';

import { ShipmentMapTrackPageRoutingModule } from './shipment-map-track-routing.module';
import { ShipmentMapTrackPage } from './shipment-map-track.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, ShipmentMapTrackPageRoutingModule],
  declarations: [ShipmentMapTrackPage]
})
export class ShipmentMapTrackPageModule {}
