import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { TaxiCallPage } from './taxi-call.page';

const routes: Routes = [{ path: '', component: TaxiCallPage }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class TaxiCallPageRoutingModule {}

