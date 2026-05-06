import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { PoolJobDetailPage } from './pool-job-detail.page';

const routes: Routes = [{ path: '', component: PoolJobDetailPage }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class PoolJobDetailPageRoutingModule {}
