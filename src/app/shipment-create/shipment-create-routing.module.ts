import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ShipmentCreatePage } from './shipment-create.page';
import { ShipmentLocationsPage } from './shipment-locations.page';

const routes: Routes = [
  {
    path: '',
    component: ShipmentCreatePage
  },
  {
    path: 'locations',
    component: ShipmentLocationsPage
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ShipmentCreatePageRoutingModule {}
