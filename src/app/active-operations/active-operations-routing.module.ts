import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ActiveOperationsPage } from './active-operations.page';

const routes: Routes = [
  {
    path: '',
    component: ActiveOperationsPage
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ActiveOperationsPageRoutingModule {}
