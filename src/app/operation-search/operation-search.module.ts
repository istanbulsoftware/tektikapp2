import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';

import { OperationSearchPageRoutingModule } from './operation-search-routing.module';
import { OperationSearchPage } from './operation-search.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, OperationSearchPageRoutingModule],
  declarations: [OperationSearchPage]
})
export class OperationSearchPageModule {}
