import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AuthGuard } from '../core/guards/auth.guard';
import { CarrierApplicationPage } from './carrier-application.page';

const routes: Routes = [
  {
    path: ':type',
    canActivate: [AuthGuard],
    component: CarrierApplicationPage
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class CarrierApplicationPageRoutingModule {}
