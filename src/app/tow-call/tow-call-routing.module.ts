import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { TowCallPage } from './tow-call.page';

const routes: Routes = [{ path: '', component: TowCallPage }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class TowCallPageRoutingModule {}

