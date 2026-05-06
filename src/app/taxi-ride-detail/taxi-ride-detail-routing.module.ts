import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { TaxiRideDetailPage } from './taxi-ride-detail.page';

const routes: Routes = [{ path: '', component: TaxiRideDetailPage }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class TaxiRideDetailPageRoutingModule {}
