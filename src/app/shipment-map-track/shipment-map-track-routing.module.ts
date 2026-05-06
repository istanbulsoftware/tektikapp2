import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ShipmentMapTrackPage } from './shipment-map-track.page';

const routes: Routes = [{ path: '', component: ShipmentMapTrackPage }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ShipmentMapTrackPageRoutingModule {}
