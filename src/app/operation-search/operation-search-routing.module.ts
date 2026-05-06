import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { OperationSearchPage } from './operation-search.page';

const routes: Routes = [
  {
    path: '',
    component: OperationSearchPage
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class OperationSearchPageRoutingModule {}
