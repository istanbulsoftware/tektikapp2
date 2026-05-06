import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { ActiveOperationsPageRoutingModule } from './active-operations-routing.module';
import { ActiveOperationsPage } from './active-operations.page';

@NgModule({
  imports: [CommonModule, IonicModule, ActiveOperationsPageRoutingModule],
  declarations: [ActiveOperationsPage]
})
export class ActiveOperationsPageModule {}
