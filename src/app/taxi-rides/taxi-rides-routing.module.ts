import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { TaxiRidesPage } from './taxi-rides.page';

const routes: Routes = [{ path: '', component: TaxiRidesPage }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class TaxiRidesPageRoutingModule {}

