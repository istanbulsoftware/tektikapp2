import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AuthGuard } from '../core/guards/auth.guard';
import { CarrierApplicationStatusPage } from './carrier-application-status.page';

const routes: Routes = [
  {
    path: '',
    canActivate: [AuthGuard],
    component: CarrierApplicationStatusPage
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class CarrierApplicationStatusPageRoutingModule {}
