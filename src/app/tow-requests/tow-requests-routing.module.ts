import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { TowRequestsPage } from './tow-requests.page';

const routes: Routes = [{ path: '', component: TowRequestsPage }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class TowRequestsPageRoutingModule {}

