import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { CarrierWorkbenchPageRoutingModule } from './carrier-workbench-routing.module';
import { CarrierWorkbenchPage } from './carrier-workbench.page';

@NgModule({
  imports: [CommonModule, FormsModule, IonicModule, CarrierWorkbenchPageRoutingModule],
  declarations: [CarrierWorkbenchPage]
})
export class CarrierWorkbenchPageModule {}
